// Admin sign-in: email + password (scrypt), sessions in the database behind an HttpOnly cookie.
// The first owner is created from the ADMIN_EMAIL / ADMIN_PASSWORD environment variables on the first sign-in,
// while no admin exists yet. After that, owners add people in Settings and everyone can change their own password.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { one, q, audit } from "./db.ts";
import { HttpError, cookie } from "./http.ts";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const COOKIE = "aq_admin";
const SESSION_DAYS = 7;
const N = 16384, R = 8, P = 1, LEN = 32;

export type Role = "owner" | "admin" | "viewer";
export interface Admin { id: string; email: string; name: string; role: Role }

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, LEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scrypt(pw, Buffer.from(salt, "base64url"), want.length, { N: +n, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
  return got.length === want.length && timingSafeEqual(got, want);
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 12) return "Use at least 12 characters";
  if (pw.length > 200) return "Password is too long";
  return null;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const clientId = (req: Request, ip?: string) => sha(`${ip || req.headers.get("x-nf-client-connection-ip") || "?"}`).slice(0, 24);

export function sessionCookie(token: string, maxAge: number, secure: boolean) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

/** Signs in, or throws 401/429. Returns the Set-Cookie header value. */
export async function login(req: Request, emailIn: string, password: string, ip?: string): Promise<{ admin: Admin; setCookie: string }> {
  const email = emailIn.trim().toLowerCase();
  const client = clientId(req, ip);
  const recent = await one<{ by_email: number; by_client: number }>(
    `SELECT COUNT(*) FILTER (WHERE email = $1)::int AS by_email, COUNT(*) FILTER (WHERE client = $2)::int AS by_client
       FROM admin_login_attempts WHERE NOT ok AND created_at > NOW() - INTERVAL '15 minutes'`, [email, client]);
  if (recent && (recent.by_email >= 8 || recent.by_client >= 20)) {
    throw new HttpError(429, "Too many attempts. Wait 15 minutes and try again.");
  }

  let user = await one<Admin & { password_hash: string; disabled: boolean }>(
    "SELECT id, email, name, role, password_hash, disabled FROM admin_users WHERE email = $1", [email]);

  // Bootstrap: no admin yet and the credentials match the environment variables -> create the owner.
  if (!user) {
    const envEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase(), envPw = process.env.ADMIN_PASSWORD || "";
    const count = await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM admin_users");
    if (count?.n === 0 && envEmail && envPw && email === envEmail && safeEqual(password, envPw)) {
      user = await one(`INSERT INTO admin_users (email, name, password_hash, role) VALUES ($1, $2, $3, 'owner')
                         RETURNING id, email, name, role, password_hash, disabled`,
        [email, process.env.ADMIN_NAME || email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), await hashPassword(password)]);
      await audit(user!.id, "owner.created", email);
    }
  }

  const ok = !!user && !user.disabled && await verifyPassword(password, user.password_hash);
  await q("INSERT INTO admin_login_attempts (email, client, ok) VALUES ($1, $2, $3)", [email, client, ok]);
  if (!ok || !user) throw new HttpError(401, "That email and password don't match.");

  const token = randomBytes(32).toString("base64url");
  await q("INSERT INTO admin_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + $3::interval)",
    [sha(token), user.id, `${SESSION_DAYS} days`]);
  await q("UPDATE admin_users SET last_login_at = NOW() WHERE id = $1", [user.id]);
  // housekeeping, cheap: old attempts and expired sessions
  await q("DELETE FROM admin_login_attempts WHERE created_at < NOW() - INTERVAL '2 days'");
  await q("DELETE FROM admin_sessions WHERE expires_at < NOW()");
  const secure = new URL(req.url).protocol === "https:";
  return { admin: { id: user.id, email: user.email, name: user.name, role: user.role }, setCookie: sessionCookie(token, SESSION_DAYS * 86400, secure) };
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(sha(a)), y = Buffer.from(sha(b));
  return timingSafeEqual(x, y);
}

export async function currentAdmin(req: Request): Promise<Admin | null> {
  const token = cookie(req, COOKIE);
  if (!token || token.length > 100) return null;
  return one<Admin>(
    `SELECT u.id, u.email, u.name, u.role FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > NOW() AND NOT u.disabled`, [sha(token)]);
}

export async function logout(req: Request): Promise<string> {
  const token = cookie(req, COOKIE);
  if (token) await q("DELETE FROM admin_sessions WHERE token_hash = $1", [sha(token)]);
  return sessionCookie("", 0, new URL(req.url).protocol === "https:");
}

export async function endOtherSessions(userId: string, req: Request) {
  const token = cookie(req, COOKIE) || "";
  await q("DELETE FROM admin_sessions WHERE user_id = $1 AND token_hash <> $2", [userId, sha(token)]);
}

export function requireRole(admin: Admin, ...roles: Role[]) {
  if (!roles.includes(admin.role)) throw new HttpError(403, "You don't have permission to do that.");
}

export async function bootstrapNeeded(): Promise<boolean> {
  const count = await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM admin_users");
  return count?.n === 0;
}
