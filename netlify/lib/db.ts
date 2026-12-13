// Shared database access for the partner portal functions (Netlify Database = Postgres).
// One connection per function instance; parameterised queries only ($1, $2 ...), never string-built values.
import { getDatabase, type DatabaseConnection } from "@netlify/database";

let conn: DatabaseConnection | null = null;
const db = () => (conn ??= getDatabase());

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await db().sql.unsafe(text, params as never[])) as unknown as T[];
}

export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

/** Small key/value store (app_state): Shopify token cache, sync cursor, settings. */
export async function getState<T>(key: string): Promise<T | null> {
  const row = await one<{ value: T }>(
    "SELECT value FROM app_state WHERE key = $1 AND (expires_at IS NULL OR expires_at > NOW())", [key]);
  return row ? row.value : null;
}

export async function setState(key: string, value: unknown, expiresAt: Date | null = null) {
  await q(`INSERT INTO app_state (key, value, expires_at, updated_at) VALUES ($1, $2::jsonb, $3, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at, updated_at = NOW()`,
    [key, JSON.stringify(value), expiresAt]);
}

export async function audit(userId: string | null, action: string, subject: string | null, detail: unknown = null) {
  await q("INSERT INTO admin_audit (user_id, action, subject, detail) VALUES ($1, $2, $3, $4::jsonb)",
    [userId, action, subject, detail === null ? null : JSON.stringify(detail)]);
}
