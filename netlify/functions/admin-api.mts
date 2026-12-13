// /api/admin/*: the partner portal's API (aquoralspray.ca/admin). Every route except sign-in needs a session.
// Roles: viewer (read only), admin (manage partners, codes, links), owner (also people and settings).
import type { Config, Context } from "@netlify/functions";
import { q, one, audit, getState } from "../lib/db.ts";
import {
  HttpError, json, body, str, optStr, reqStr, num, date, oneOf, EMAIL, SLUG, CODE, slugify, codeFrom, csv,
} from "../lib/http.ts";
import {
  login, logout, currentAdmin, requireRole, hashPassword, verifyPassword, passwordProblem, endOtherSessions,
  bootstrapNeeded, type Admin,
} from "../lib/auth.ts";
import { pushCode, fullSync, shopifyStatus, describe, gql } from "../lib/shopify.ts";
import { LINK_SQL, resolveLink, codeProblem, pairOption, shopConfig, offerCookie, type LinkRow } from "../lib/resolve.ts";
import { getSettings, saveSettings, DEFAULTS, type Settings } from "../lib/settings.ts";
import shop from "../../site/shop.json" with { type: "json" };

const KINDS = ["pharmacy", "clinic", "dental", "distributor", "retailer", "other"] as const;
const PROVINCES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];

type Handler = (ctx: { req: Request; admin: Admin; params: string[]; url: URL; context: Context }) => Promise<Response>;
const routes: [string, RegExp, Handler, ...string[]][] = [];
const route = (method: string, path: string, h: Handler, ...roles: string[]) =>
  routes.push([method, new RegExp(`^${path.replace(/:id/g, "([0-9a-f-]{36})")}$`), h, ...roles]);

/* ------------------------------------------------------------------ */
/* Shared reads                                                         */
/* ------------------------------------------------------------------ */

function sinceOf(url: URL) {
  const days = Math.max(0, Math.min(3650, Number(url.searchParams.get("days") ?? 30) || 0));
  return { days, since: days ? new Date(Date.now() - days * 86_400_000) : new Date(0) };
}

const ORDER_OK = "NOT o.test AND NOT o.cancelled";

async function partnerStats(since: Date, partnerId: string | null = null) {
  return q<Record<string, unknown>>(`
    SELECT p.id, p.name, p.kind, p.city, p.province, p.status, p.commission_rate, p.contact_name, p.email, p.created_at,
      COALESCE(h.scans, 0)::int AS scans, COALESCE(h.visitors, 0)::int AS visitors,
      COALESCE(o.orders, 0)::int AS orders, COALESCE(o.revenue, 0)::float AS revenue, COALESCE(o.net, 0)::float AS net,
      COALESCE(o.discount, 0)::float AS discount, COALESCE(o.units, 0)::int AS units,
      (SELECT json_agg(json_build_object('code', d.code, 'kind', d.kind, 'value', d.value, 'active', d.active, 'sync_state', d.sync_state) ORDER BY d.created_at)
         FROM discount_codes d WHERE d.partner_id = p.id) AS codes,
      (SELECT COUNT(*)::int FROM links l WHERE l.partner_id = p.id) AS link_count
    FROM partners p
    LEFT JOIN (SELECT l.partner_id, COUNT(*) AS scans, COUNT(DISTINCT h.visitor) AS visitors
                 FROM link_hits h JOIN links l ON l.id = h.link_id WHERE h.created_at >= $1 GROUP BY l.partner_id) h ON h.partner_id = p.id
    LEFT JOIN (SELECT o.partner_id, COUNT(*) AS orders, SUM(o.total) AS revenue, SUM(o.subtotal) AS net, SUM(o.discount) AS discount, SUM(o.units) AS units
                 FROM partner_orders o WHERE ${ORDER_OK} AND o.ordered_at >= $1 GROUP BY o.partner_id) o ON o.partner_id = p.id
    WHERE ($2::uuid IS NULL OR p.id = $2::uuid)
    ORDER BY (p.status = 'archived'), COALESCE(o.revenue, 0) DESC, COALESCE(h.scans, 0) DESC, p.name`, [since, partnerId]);
}

async function series(since: Date, days: number, partnerId: string | null = null, linkId: string | null = null) {
  const span = days || 90;
  const start = days ? since : new Date(Date.now() - span * 86_400_000);
  return q(`
    WITH d AS (SELECT generate_series(date_trunc('day', $1::timestamptz AT TIME ZONE 'America/Toronto'),
                                      date_trunc('day', NOW() AT TIME ZONE 'America/Toronto'), '1 day') AS day)
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
      (SELECT COUNT(*) FROM link_hits h JOIN links l ON l.id = h.link_id
        WHERE date_trunc('day', h.created_at AT TIME ZONE 'America/Toronto') = d.day
          AND ($2::uuid IS NULL OR l.partner_id = $2::uuid) AND ($3::uuid IS NULL OR l.id = $3::uuid))::int AS scans,
      (SELECT COUNT(*) FROM partner_orders o WHERE ${ORDER_OK} AND date_trunc('day', o.ordered_at AT TIME ZONE 'America/Toronto') = d.day
          AND ($2::uuid IS NULL OR o.partner_id = $2::uuid) AND $3::uuid IS NULL)::int AS orders,
      (SELECT COALESCE(SUM(o.total), 0) FROM partner_orders o WHERE ${ORDER_OK} AND date_trunc('day', o.ordered_at AT TIME ZONE 'America/Toronto') = d.day
          AND ($2::uuid IS NULL OR o.partner_id = $2::uuid) AND $3::uuid IS NULL)::float AS revenue
    FROM d ORDER BY d.day`, [start, partnerId, linkId]);
}

async function totals(from: Date, to: Date) {
  return one<Record<string, number>>(`
    SELECT
      (SELECT COUNT(*) FROM link_hits WHERE created_at >= $1 AND created_at < $2)::int AS scans,
      (SELECT COUNT(DISTINCT visitor) FROM link_hits WHERE created_at >= $1 AND created_at < $2)::int AS visitors,
      (SELECT COUNT(*) FROM link_hits WHERE via = 'qr' AND created_at >= $1 AND created_at < $2)::int AS qr_scans,
      (SELECT COUNT(*) FROM partner_orders o WHERE ${ORDER_OK} AND ordered_at >= $1 AND ordered_at < $2)::int AS orders,
      (SELECT COALESCE(SUM(total), 0) FROM partner_orders o WHERE ${ORDER_OK} AND ordered_at >= $1 AND ordered_at < $2)::float AS revenue,
      (SELECT COALESCE(SUM(subtotal), 0) FROM partner_orders o WHERE ${ORDER_OK} AND ordered_at >= $1 AND ordered_at < $2)::float AS net,
      (SELECT COALESCE(SUM(discount), 0) FROM partner_orders o WHERE ${ORDER_OK} AND ordered_at >= $1 AND ordered_at < $2)::float AS discount,
      (SELECT COALESCE(SUM(o.subtotal * p.commission_rate / 100), 0) FROM partner_orders o JOIN partners p ON p.id = o.partner_id
        WHERE ${ORDER_OK} AND o.ordered_at >= $1 AND o.ordered_at < $2)::float AS commission`, [from, to]);
}

function linkUrl(settings: Settings, slug: string) {
  return `${settings.siteUrl.replace(/\/$/, "")}/p/${slug}`;
}

async function linksFor(where: string, params: unknown[], since: Date) {
  return q(`
    SELECT l.*, p.name AS partner_name, d.code, d.kind AS code_kind, d.value AS code_value, d.active AS code_active,
      d.sync_state AS code_sync_state,
      (SELECT COUNT(*) FROM link_hits h WHERE h.link_id = l.id AND h.created_at >= $1)::int AS scans,
      (SELECT COUNT(*) FROM link_hits h WHERE h.link_id = l.id AND h.via = 'qr' AND h.created_at >= $1)::int AS qr_scans,
      (SELECT COUNT(DISTINCT h.visitor) FROM link_hits h WHERE h.link_id = l.id AND h.created_at >= $1)::int AS visitors,
      (SELECT MAX(h.created_at) FROM link_hits h WHERE h.link_id = l.id) AS last_hit
    FROM links l LEFT JOIN partners p ON p.id = l.partner_id LEFT JOIN discount_codes d ON d.id = l.code_id
    ${where} ORDER BY l.created_at DESC`, [since, ...params]);
}

/* ------------------------------------------------------------------ */
/* Validation of the writable records                                   */
/* ------------------------------------------------------------------ */

function partnerFields(b: Record<string, unknown>) {
  const email = optStr(b.email, 254)?.toLowerCase() ?? null;
  if (email && !EMAIL.test(email)) throw new HttpError(400, "Email doesn't look right", "email");
  const province = optStr(b.province, 2)?.toUpperCase() ?? null;
  if (province && !PROVINCES.includes(province)) throw new HttpError(400, "Choose a province", "province");
  return {
    name: reqStr(b, "name", "Partner name", 120),
    kind: oneOf(b.kind, KINDS, "other"),
    contact_name: optStr(b.contact_name, 120),
    email,
    phone: optStr(b.phone, 40),
    city: optStr(b.city, 80),
    province,
    notes: optStr(b.notes, 2000),
    commission_rate: num(b.commission_rate, "Commission", "commission_rate", { min: 0, max: 100, optional: true }),
  };
}

async function codeFields(b: Record<string, unknown>, s: Settings) {
  const kind = oneOf(b.kind, ["percent", "amount"] as const, s.discountKind);
  const value = num(b.value ?? s.discountValue, "Discount", "value", { min: 0.01, max: kind === "percent" ? 100 : 1000 })!;
  const starts = date(b.starts_at, "Start date", "starts_at") ?? new Date();
  const ends = date(b.ends_at, "End date", "ends_at");
  if (ends && ends <= starts) throw new HttpError(400, "The end date must be after the start date", "ends_at");
  return {
    kind, value,
    once_per_customer: typeof b.once_per_customer === "boolean" ? b.once_per_customer : s.oncePerCustomer,
    usage_limit: num(b.usage_limit, "Usage limit", "usage_limit", { min: 1, max: 1_000_000, optional: true }),
    starts_at: starts, ends_at: ends,
  };
}

async function uniqueCode(wanted: string, exceptId: string | null = null): Promise<string> {
  const code = wanted.toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!CODE.test(code)) throw new HttpError(400, "Codes are 3 to 30 letters, numbers, - or _", "code");
  if (code === "SURVEY") throw new HttpError(409, "SURVEY is the assessment code. Choose another.", "code");
  const used = await one<{ name: string | null }>(`SELECT p.name FROM discount_codes d LEFT JOIN partners p ON p.id = d.partner_id
    WHERE UPPER(d.code) = $1 AND ($2::uuid IS NULL OR d.id <> $2::uuid)`, [code, exceptId]);
  if (used) throw new HttpError(409, used.name ? `${code} already belongs to ${used.name}. Press Generate for a free one.` : `${code} is already used. Press Generate for a free one.`, "code");
  if (await takenInShopify(code)) throw new HttpError(409, `Shopify already has a discount called ${code}. Press Generate for a free one.`, "code");
  return code;
}

async function freeSlug(base: string): Promise<string> {
  const root = slugify(base) || "offer";
  for (let i = 0; i < 50; i++) {
    const s = i ? `${root}-${i + 1}` : root;
    if (!(await one("SELECT 1 FROM links WHERE LOWER(slug) = $1", [s]))) return s;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/** True when Shopify already has a discount with this code (one we didn't make). Unknown (not connected, error) = false. */
async function takenInShopify(code: string): Promise<boolean> {
  if (!shopifyStatus().configured) return false;
  try {
    const r = await gql<{ codeDiscountNodeByCode: { id: string } | null }>("query($c: String!) { codeDiscountNodeByCode(code: $c) { id } }", { c: code });
    if (!r.codeDiscountNodeByCode) return false;
    return !(await one("SELECT 1 FROM discount_codes WHERE shopify_id = $1", [r.codeDiscountNodeByCode.id]));
  } catch { return false; }
}

const RESERVED_CODES = ["SURVEY"];

/** A code built from the name and value that no code here or in Shopify uses: PHARMAPLUS15, then PHARMAPLUS15-2... */
async function freeCode(name: string, value: number): Promise<string> {
  const root = codeFrom(name, value);
  // Short name first (CLINIQUE10), then the fuller name (CLINIQUELAVAL10), then numbered (CLINIQUE10-2).
  const full = codeFrom(name, value, 16);
  const tries = [root, ...(full !== root ? [full] : []), ...Array.from({ length: 48 }, (_, i) => `${root}-${i + 2}`)];
  for (const c of tries) {
    if (RESERVED_CODES.includes(c) || await one("SELECT 1 FROM discount_codes WHERE UPPER(code) = $1", [c])) continue;
    if (await takenInShopify(c)) continue;
    return c;
  }
  return `${root}-${Date.now().toString(36).toUpperCase()}`;
}

async function checkSlug(wanted: string, exceptId: string | null = null): Promise<string> {
  const slug = wanted.toLowerCase();
  if (!SLUG.test(slug)) throw new HttpError(400, "Use lower-case letters, numbers and dashes (up to 48)", "slug");
  if (["admin", "api", "assets", "fr"].includes(slug)) throw new HttpError(400, "That link name is reserved", "slug");
  if (await one("SELECT 1 FROM links WHERE LOWER(slug) = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)", [slug, exceptId])) {
    throw new HttpError(409, `/p/${slug} is already taken. Press Generate for a free one.`, "slug");
  }
  return slug;
}

async function insertCode(fields: Awaited<ReturnType<typeof codeFields>>, code: string, partnerId: string | null) {
  return (await one<{ id: string }>(`
    INSERT INTO discount_codes (code, partner_id, kind, value, once_per_customer, usage_limit, starts_at, ends_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [code, partnerId, fields.kind, fields.value, fields.once_per_customer, fields.usage_limit, fields.starts_at, fields.ends_at]))!.id;
}

function linkFields(b: Record<string, unknown>, s: Settings) {
  return {
    destination: oneOf(b.destination, ["order", "checkout", "home"] as const, s.destination),
    lang: oneOf(b.lang, ["auto", "en", "fr"] as const, "auto"),
    quantity: num(b.quantity ?? 1, "Quantity", "quantity", { min: 1, max: 10 })!,
    utm_source: optStr(b.utm_source, 60),
    utm_medium: optStr(b.utm_medium, 60),
    utm_campaign: optStr(b.utm_campaign, 60),
  };
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

route("GET", "auth/me", async ({ admin }) => json({ admin }));

route("GET", "bootstrap", async () => {
  const s = await getSettings();
  return json({
    shopify: shopifyStatus(),
    lastSync: await getState("last_sync"),
    settings: s,
    shop: { open: shop.open, domain: shop.domain, variant: shop.options?.pair?.variant, price: shop.options?.pair?.price },
    kinds: KINDS, provinces: PROVINCES,
  });
});

route("GET", "overview", async ({ url }) => {
  const { days, since } = sinceOf(url);
  const now = new Date();
  const prevFrom = days ? new Date(since.getTime() - days * 86_400_000) : new Date(0);
  const [cur, prev, s, partners, recent, activity, counts] = await Promise.all([
    totals(since, now),
    days ? totals(prevFrom, since) : Promise.resolve(null),
    series(since, days),
    partnerStats(since),
    q(`SELECT o.shopify_id, o.name, o.code, o.total::float, o.subtotal::float, o.discount::float, o.ordered_at, o.province,
              o.financial_status, p.name AS partner_name, p.id AS partner_id
         FROM partner_orders o LEFT JOIN partners p ON p.id = o.partner_id WHERE ${ORDER_OK} ORDER BY o.ordered_at DESC LIMIT 6`),
    q(`SELECT a.action, a.subject, a.created_at, u.name AS user_name, u.email AS user_email
         FROM admin_audit a LEFT JOIN admin_users u ON u.id = a.user_id WHERE a.action <> 'user.signin' ORDER BY a.created_at DESC LIMIT 8`),
    one(`SELECT (SELECT COUNT(*) FROM partners WHERE status = 'active')::int AS partners,
                (SELECT COUNT(*) FROM links WHERE active)::int AS links,
                (SELECT COUNT(*) FROM discount_codes WHERE active)::int AS codes,
                (SELECT COUNT(*) FROM discount_codes WHERE sync_state <> 'synced')::int AS unsynced`),
  ]);
  return json({ days, totals: cur, previous: prev, series: s, partners: partners.filter((p) => p.status !== "archived").slice(0, 6), recent, activity, counts });
});

route("GET", "partners", async ({ url }) => {
  const { since, days } = sinceOf(url);
  return json({ days, partners: await partnerStats(since) });
});

route("GET", "partners/:id", async ({ params, url }) => {
  const { since, days } = sinceOf(url);
  const id = params[0];
  const [stats] = await partnerStats(since, id);
  if (!stats) throw new HttpError(404, "Partner not found");
  const partner = await one("SELECT * FROM partners WHERE id = $1", [id]);
  const [codes, links, orders, s] = await Promise.all([
    q(`SELECT d.*, (SELECT COUNT(*) FROM partner_orders o WHERE o.code_id = d.id AND ${ORDER_OK})::int AS orders
         FROM discount_codes d WHERE d.partner_id = $1 ORDER BY d.created_at`, [id]),
    linksFor("WHERE l.partner_id = $2", [id], since),
    q(`SELECT o.shopify_id, o.name, o.code, o.total::float, o.subtotal::float, o.discount::float, o.refunded::float, o.units,
              o.ordered_at, o.province, o.financial_status, o.cancelled, o.test
         FROM partner_orders o WHERE o.partner_id = $1 AND o.ordered_at >= $2 ORDER BY o.ordered_at DESC LIMIT 10`, [id, since]),
    series(since, days, id),
  ]);
  return json({ days, partner: { ...partner, ...stats }, codes, links, orders, series: s });
});

route("POST", "partners", async ({ req, admin }) => {
  const b = await body(req);
  const s = await getSettings();
  const f = partnerFields(b);
  // Optional first code and link, created in the same step (the usual case).
  const codeIn = (b.code && typeof b.code === "object" ? b.code : null) as Record<string, unknown> | null;
  let codeName: string | null = null, cf: Awaited<ReturnType<typeof codeFields>> | null = null;
  if (codeIn) {
    cf = await codeFields(codeIn, s);
    codeName = str(codeIn.code, 30) ? await uniqueCode(str(codeIn.code, 30)) : await freeCode(f.name, cf.value);
  }
  const linkIn = (b.link && typeof b.link === "object" ? b.link : null) as Record<string, unknown> | null;
  const slug = linkIn ? (str(linkIn.slug, 48) ? await checkSlug(str(linkIn.slug, 48)) : await freeSlug(f.name)) : null;

  const p = (await one<{ id: string }>(`
    INSERT INTO partners (name, kind, contact_name, email, phone, city, province, notes, commission_rate, created_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [f.name, f.kind, f.contact_name, f.email, f.phone, f.city, f.province, f.notes, f.commission_rate ?? s.commissionRate, admin.id]))!;
  let codeId: string | null = null, sync: { ok: boolean; error?: string } | null = null;
  if (cf && codeName) {
    codeId = await insertCode(cf, codeName, p.id);
    sync = await pushCode(codeId);
  }
  if (slug && linkIn) {
    const lf = linkFields(linkIn, s);
    await q(`INSERT INTO links (slug, label, partner_id, code_id, destination, lang, quantity, utm_source, utm_medium, utm_campaign)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [slug, str(linkIn.label, 120) || "Main QR and link", p.id, codeId, lf.destination, lf.lang, lf.quantity,
        lf.utm_source || "partner", lf.utm_medium, lf.utm_campaign || slug]);
  }
  await audit(admin.id, "partner.created", f.name, { code: codeName, slug });
  return json({ id: p.id, code: codeName, slug, sync }, 201);
}, "owner", "admin");

route("PATCH", "partners/:id", async ({ req, admin, params }) => {
  const b = await body(req);
  const cur = await one<Record<string, unknown>>("SELECT * FROM partners WHERE id = $1", [params[0]]);
  if (!cur) throw new HttpError(404, "Partner not found");
  const f = partnerFields({ ...cur, ...b });
  const status = oneOf(b.status ?? cur.status, ["active", "paused", "archived"] as const, "active");
  await q(`UPDATE partners SET name=$2, kind=$3, contact_name=$4, email=$5, phone=$6, city=$7, province=$8, notes=$9,
             commission_rate=$10, status=$11, updated_at=NOW() WHERE id=$1`,
    [params[0], f.name, f.kind, f.contact_name, f.email, f.phone, f.city, f.province, f.notes, f.commission_rate, status]);
  // Pausing or archiving a partner pauses their codes and links; making them active again does not auto-resume codes.
  if (status !== "active" && cur.status === "active") {
    const codes = await q<{ id: string }>("UPDATE discount_codes SET active = FALSE, updated_at = NOW() WHERE partner_id = $1 AND active RETURNING id", [params[0]]);
    await q("UPDATE links SET active = FALSE, updated_at = NOW() WHERE partner_id = $1", [params[0]]);
    for (const c of codes) await pushCode(c.id);
  }
  if (status === "active" && cur.status !== "active") {
    await q("UPDATE links SET active = TRUE, updated_at = NOW() WHERE partner_id = $1", [params[0]]);
  }
  await audit(admin.id, status !== cur.status ? `partner.${status}` : "partner.updated", f.name);
  return json({ ok: true });
}, "owner", "admin");

route("GET", "codes", async () => json({
  codes: await q(`SELECT d.*, p.name AS partner_name,
      (SELECT COUNT(*) FROM partner_orders o WHERE o.code_id = d.id AND ${ORDER_OK})::int AS orders,
      (SELECT COALESCE(SUM(o.total),0) FROM partner_orders o WHERE o.code_id = d.id AND ${ORDER_OK})::float AS revenue
    FROM discount_codes d LEFT JOIN partners p ON p.id = d.partner_id ORDER BY d.created_at DESC`),
}));

// Auto-fill for codes and short links. Name falls back to the partner's name, then "Aquoral".
route("GET", "suggest", async ({ url }) => {
  let name = str(url.searchParams.get("name"), 120);
  const partnerId = url.searchParams.get("partner_id");
  if (!name && partnerId && /^[0-9a-f-]{36}$/.test(partnerId)) name = (await one<{ name: string }>("SELECT name FROM partners WHERE id = $1", [partnerId]))?.name || "";
  name = name || "Aquoral";
  const value = Number(url.searchParams.get("value")) || (await getSettings()).discountValue;
  const want = url.searchParams.get("want");
  return json({
    slug: want === "code" ? null : await freeSlug(name),
    code: want === "slug" ? null : await freeCode(name, value),
  });
});

// Live check while someone types their own code or short link.
route("GET", "check", async ({ url }) => {
  const code = url.searchParams.get("code"), slug = url.searchParams.get("slug"), except = url.searchParams.get("except");
  try {
    if (code !== null) {
      const c = await uniqueCode(code, except && /^[0-9a-f-]{36}$/.test(except) ? except : null);
      return json({ ok: true, message: `${c} is available` });
    }
    if (slug !== null) { const sl = await checkSlug(slug, except && /^[0-9a-f-]{36}$/.test(except) ? except : null); return json({ ok: true, message: `/p/${sl} is available` }); }
  } catch (e) { if (e instanceof HttpError) return json({ ok: false, message: e.message }); throw e; }
  return json({ ok: false, message: "Nothing to check" });
});

route("POST", "codes", async ({ req, admin }) => {
  const b = await body(req);
  const s = await getSettings();
  const partnerId = optStr(b.partner_id, 36);
  let partnerName = "campaign";
  if (partnerId) {
    const p = await one<{ name: string }>("SELECT name FROM partners WHERE id = $1", [partnerId]);
    if (!p) throw new HttpError(400, "Partner not found", "partner_id");
    partnerName = p.name;
  }
  const f = await codeFields(b, s);
  const code = str(b.code, 30) ? await uniqueCode(str(b.code, 30)) : await freeCode(partnerName, f.value);
  const id = await insertCode(f, code, partnerId);
  const sync = await pushCode(id);
  await audit(admin.id, "code.created", code, { partner: partnerId ? partnerName : null, offer: describe(f) });
  return json({ id, code, sync }, 201);
}, "owner", "admin");

route("PATCH", "codes/:id", async ({ req, admin, params }) => {
  const b = await body(req);
  const cur = await one<Record<string, unknown>>("SELECT * FROM discount_codes WHERE id = $1", [params[0]]);
  if (!cur) throw new HttpError(404, "Code not found");
  const f = await codeFields({ ...cur, ...b }, await getSettings());
  const wanted = str(b.code, 30);
  if (wanted && wanted.toUpperCase() !== String(cur.code).toUpperCase()) {
    // A new code text is a new Shopify discount. Its links (and so every printed QR) move to it; the old code
    // ends unless keep_old is set. Past orders stay with the partner because they are stored per order.
    const code = await uniqueCode(wanted);
    const id = await insertCode(f, code, (cur.partner_id as string) ?? null);
    await q("UPDATE links SET code_id = $2, updated_at = NOW() WHERE code_id = $1", [params[0], id]);
    const sync = await pushCode(id);
    if (b.keep_old !== true && cur.active) {
      await q("UPDATE discount_codes SET active = false, sync_state = 'pending', updated_at = NOW() WHERE id = $1", [params[0]]);
      await pushCode(params[0]);
    }
    await audit(admin.id, "code.replaced", code, { old: cur.code, offer: describe(f) });
    return json({ ok: true, id, code, sync });
  }
  const active = typeof b.active === "boolean" ? b.active : (cur.active as boolean);
  await q(`UPDATE discount_codes SET kind=$2, value=$3, once_per_customer=$4, usage_limit=$5, starts_at=$6, ends_at=$7, active=$8,
             sync_state='pending', updated_at=NOW() WHERE id=$1`,
    [params[0], f.kind, f.value, f.once_per_customer, f.usage_limit, f.starts_at, f.ends_at, active]);
  const sync = await pushCode(params[0]);
  await audit(admin.id, active !== cur.active ? (active ? "code.resumed" : "code.paused") : "code.updated", cur.code as string);
  return json({ ok: true, sync });
}, "owner", "admin");

route("POST", "codes/:id/sync", async ({ params }) => json({ sync: await pushCode(params[0]) }), "owner", "admin");

route("GET", "links", async ({ url }) => {
  const { since, days } = sinceOf(url);
  return json({ days, links: await linksFor("", [], since) });
});

/* Checkout simulator: what a buyer gets from a link, with every check that could stop the discount. Counts nothing. */
type Check = { id: string; status: "ok" | "warn" | "fail" | "info"; title: string; detail: string };

async function storefrontState(domain: string): Promise<"open" | "password" | "unreachable"> {
  const pair = pairOption();
  let next = `https://${domain}/cart/${pair.variant}:1`;
  try {
    for (let i = 0; i < 4; i++) {
      const r = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(5000), headers: { "User-Agent": "AquoralPartnerPortal/1.0 (checkout test)" } });
      const loc = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && loc) {
        const u = new URL(loc, next);
        if (/^\/password\/?$/.test(u.pathname)) return "password";
        if (/\/checkouts?\//.test(u.pathname)) return "open";
        next = u.toString(); continue;
      }
      return r.ok ? "open" : "unreachable";
    }
    return "open";
  } catch { return "unreachable"; }
}

route("GET", "links/:id/simulate", async ({ params, url }) => {
  const link = await one<LinkRow & { label: string; partner_id: string | null }>(
    LINK_SQL.replace("SELECT l.id,", "SELECT l.label, l.partner_id, l.id,") + " WHERE l.id = $1", [params[0]]);
  if (!link) throw new HttpError(404, "Link not found");
  const lang = url.searchParams.get("lang") === "fr" ? "fr" : "en";
  const via = url.searchParams.get("via") === "link" ? "link" : "qr";
  const shopCfg = shopConfig(), pair = pairOption(), sh = shopifyStatus();
  const r = resolveLink(link, lang, via);
  const checks: Check[] = [];
  const add = (id: string, status: Check["status"], title: string, detail: string) => checks.push({ id, status, title, detail });

  if (!link.active) add("link", "fail", "Link is turned off", "Buyers land on the plain order page with no discount.");
  else if (link.partner_status === "archived") add("link", "fail", "Partner is archived", "Buyers land on the plain order page with no discount.");
  else if (link.partner_status === "paused") add("link", "warn", "Partner is paused", "The link still opens, but the partner's codes are paused.");
  else add("link", "ok", "Link is on", `aquoralspray.ca/p/${link.slug} opens ${r.kind === "checkout" ? "Shopify checkout" : "the order page"}.`);

  const problem = codeProblem(link);
  if (problem) add("code", link.code ? "fail" : "warn", problem, link.code ? `${link.code} is not applied, so the buyer pays full price.` : "Buyers pay full price.");
  else add("code", "ok", `${link.code} is applied`, `${describe({ kind: link.kind!, value: link.value! })}${link.partner_name ? `, from ${link.partner_name}` : ""}.`);

  let codeInShopify: string | null = null;
  if (!sh.configured) add("shopify", "warn", "Shopify isn't connected", "The code exists here but not in Shopify yet, so checkout would reject it.");
  else if (link.code) {
    try {
      const d = await gql<{ codeDiscountNodeByCode: { codeDiscount: { status?: string; asyncUsageCount?: number } } | null }>(
        "query($c: String!) { codeDiscountNodeByCode(code: $c) { codeDiscount { ... on DiscountCodeBasic { status asyncUsageCount } } } }", { c: link.code });
      codeInShopify = d.codeDiscountNodeByCode?.codeDiscount?.status ?? "MISSING";
      if (codeInShopify === "ACTIVE") add("shopify", "ok", "Shopify has the code", `Active in Shopify, used ${d.codeDiscountNodeByCode?.codeDiscount?.asyncUsageCount ?? 0} times.`);
      else if (codeInShopify === "MISSING") add("shopify", "fail", "Shopify doesn't have this code", "Open the code and save it again, or press Sync now.");
      else add("shopify", problem ? "info" : "fail", `Shopify says the code is ${codeInShopify.toLowerCase()}`, "Checkout won't apply it until it's active.");
    } catch (e) { add("shopify", "warn", "Couldn't reach Shopify", (e as Error).message.slice(0, 200)); }
  }

  if (!shopCfg.open) add("site", "warn", "Online checkout is closed on the site", link.destination === "checkout"
    ? "Until it opens, this link goes to the order page instead of checkout, and buyers can't pay yet."
    : "Buyers see “Checkout opens soon” on the order page.");
  const store = shopCfg.domain ? await storefrontState(shopCfg.domain) : "unreachable";
  if (store === "password") add("store", "fail", "The Shopify store password is on", "Buyers who reach checkout see Shopify's password page. Turn it off in Shopify when you're ready to sell.");
  else if (store === "open") add("store", "ok", "Shopify checkout is reachable", `Cart links on ${shopCfg.domain} open checkout.`);
  else add("store", "warn", "Couldn't check the Shopify store", "The store didn't answer in time.");

  if (r.kind === "checkout") add("safety", "info", "Skips the order page's safety questions", "Buyers go straight to checkout without the aspartame / PKU confirmation.");

  const unit = Number(pair?.price || 0), qty = link.quantity || 1, subtotal = unit * qty;
  const off = r.offer ? Math.round((r.offer.k === "percent" ? subtotal * r.offer.v / 100 : Math.min(r.offer.v, subtotal)) * 100) / 100 : 0;
  const headers: Record<string, string> = {};
  // The preview frame shows the order page's partner offer note: it reads this cookie (10 minutes, this browser only).
  if (r.offer) headers["Set-Cookie"] = offerCookie(r.offer, url.protocol === "https:", 600);
  return json({
    link: { id: link.id, slug: link.slug, label: link.label, destination: link.destination, quantity: qty, partner_name: link.partner_name, partner_id: link.partner_id },
    lang, via, kind: r.kind, redirect: r.to, code: r.code, offer: r.offer,
    pricing: { unit, qty, subtotal, discount: off, total: Math.round((subtotal - off) * 100) / 100, currency: shopCfg.currency || "CAD" },
    store, shopDomain: shopCfg.domain, checks,
    simUrl: `/p/${encodeURIComponent(link.slug)}?sim&lang=${lang}${via === "qr" ? "&qr" : ""}`,
  }, 200, headers);
});

route("GET", "links/:id", async ({ params, url }) => {
  const { since, days } = sinceOf(url);
  const [link] = await linksFor("WHERE l.id = $2", [params[0]], since);
  if (!link) throw new HttpError(404, "Link not found");
  const [devices, s] = await Promise.all([
    q(`SELECT COALESCE(device, 'unknown') AS device, COUNT(*)::int AS n FROM link_hits WHERE link_id = $1 AND created_at >= $2 GROUP BY 1 ORDER BY 2 DESC`, [params[0], since]),
    series(since, days, null, params[0]),
  ]);
  return json({ days, link, devices, series: s });
});

route("POST", "links", async ({ req, admin }) => {
  const b = await body(req);
  const s = await getSettings();
  const partnerId = optStr(b.partner_id, 36);
  const partner = partnerId ? await one<{ name: string }>("SELECT name FROM partners WHERE id = $1", [partnerId]) : null;
  if (partnerId && !partner) throw new HttpError(400, "Partner not found", "partner_id");
  // The name is optional: it defaults to the partner's name (or "Campaign link"), numbered if they already have links.
  let label = str(b.label, 120);
  if (!label) {
    const base = partner ? `${partner.name} link` : "Campaign link";
    const n = Number((await one<{ n: string }>("SELECT COUNT(*) AS n FROM links WHERE ($1::uuid IS NULL AND partner_id IS NULL) OR partner_id = $1::uuid", [partnerId]))?.n || 0);
    label = n ? `${base} ${n + 1}` : base;
  }
  const nameBase = partner?.name || str(b.label, 120) || "Aquoral";
  let codeId = optStr(b.code_id, 36), created: string | null = null, sync = null;
  if (codeId && !(await one("SELECT 1 FROM discount_codes WHERE id = $1", [codeId]))) throw new HttpError(400, "Code not found", "code_id");
  if (!codeId && b.new_code && typeof b.new_code === "object") {     // a link with its own new code (campaign links)
    const nc = b.new_code as Record<string, unknown>;
    const f = await codeFields(nc, s);
    created = str(nc.code, 30) ? await uniqueCode(str(nc.code, 30)) : await freeCode(nameBase, f.value);
    codeId = await insertCode(f, created, partnerId);
    sync = await pushCode(codeId);
  }
  const slug = str(b.slug, 48) ? await checkSlug(str(b.slug, 48)) : await freeSlug(partner || str(b.label, 120) ? nameBase : "offer");
  const lf = linkFields(b, s);
  const row = await one<{ id: string }>(`
    INSERT INTO links (slug, label, partner_id, code_id, destination, lang, quantity, utm_source, utm_medium, utm_campaign)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [slug, label, partnerId, codeId, lf.destination, lf.lang, lf.quantity, lf.utm_source || (partnerId ? "partner" : "campaign"),
      lf.utm_medium, lf.utm_campaign || slug]);
  await audit(admin.id, "link.created", `/p/${slug}`, { code: created });
  return json({ id: row!.id, slug, url: linkUrl(s, slug), code: created, sync }, 201);
}, "owner", "admin");

route("PATCH", "links/:id", async ({ req, admin, params }) => {
  const b = await body(req);
  const cur = await one<Record<string, unknown>>("SELECT * FROM links WHERE id = $1", [params[0]]);
  if (!cur) throw new HttpError(404, "Link not found");
  const s = await getSettings();
  const merged = { ...cur, ...b };
  const lf = linkFields(merged, s);
  const slug = b.slug !== undefined ? await checkSlug(str(b.slug, 48), params[0]) : (cur.slug as string);
  const codeId = b.code_id !== undefined ? optStr(b.code_id, 36) : (cur.code_id as string | null);
  if (codeId && !(await one("SELECT 1 FROM discount_codes WHERE id = $1", [codeId]))) throw new HttpError(400, "Code not found", "code_id");
  await q(`UPDATE links SET slug=$2, label=$3, code_id=$4, destination=$5, lang=$6, quantity=$7, utm_source=$8, utm_medium=$9,
             utm_campaign=$10, active=$11, updated_at=NOW() WHERE id=$1`,
    [params[0], slug, str(merged.label, 120) || (cur.label as string), codeId, lf.destination, lf.lang, lf.quantity,
      lf.utm_source, lf.utm_medium, lf.utm_campaign, typeof b.active === "boolean" ? b.active : cur.active]);
  await audit(admin.id, "link.updated", `/p/${slug}`);
  return json({ ok: true, slug });
}, "owner", "admin");

route("DELETE", "links/:id", async ({ admin, params }) => {
  const used = await one<{ n: number }>("SELECT COUNT(*)::int AS n FROM link_hits WHERE link_id = $1", [params[0]]);
  if (used && used.n > 0) throw new HttpError(409, "This link has visits, so it can't be deleted. Turn it off instead.");
  const row = await one<{ slug: string }>("DELETE FROM links WHERE id = $1 RETURNING slug", [params[0]]);
  if (row) await audit(admin.id, "link.deleted", `/p/${row.slug}`);
  return json({ ok: true });
}, "owner", "admin");

route("GET", "orders", async ({ url }) => {
  const { since, days } = sinceOf(url);
  const partner = url.searchParams.get("partner");
  const page = Math.max(0, Number(url.searchParams.get("page")) || 0);
  const rows = await q(`
    SELECT o.shopify_id, o.name, o.code, o.total::float, o.subtotal::float, o.discount::float, o.refunded::float, o.units,
           o.ordered_at, o.province, o.financial_status, o.cancelled, o.test, p.id AS partner_id, p.name AS partner_name,
           (o.subtotal * COALESCE(p.commission_rate, 0) / 100)::float AS commission
      FROM partner_orders o LEFT JOIN partners p ON p.id = o.partner_id
     WHERE o.ordered_at >= $1 AND ($2::uuid IS NULL OR o.partner_id = $2::uuid)
     ORDER BY o.ordered_at DESC LIMIT 101 OFFSET $3`,
    [since, partner && /^[0-9a-f-]{36}$/.test(partner) ? partner : null, page * 100]);
  return json({ days, orders: rows.slice(0, 100), more: rows.length > 100 });
});

route("GET", "export/orders.csv", async ({ url }) => {
  const { since } = sinceOf(url);
  const rows = await q<Record<string, string | number | null>>(`
    SELECT to_char(o.ordered_at AT TIME ZONE 'America/Toronto', 'YYYY-MM-DD HH24:MI') AS date, o.name, p.name AS partner, o.code,
           o.units, o.subtotal::float, o.discount::float, o.total::float, o.refunded::float, o.province, o.financial_status,
           CASE WHEN o.cancelled THEN 'yes' ELSE '' END AS cancelled, CASE WHEN o.test THEN 'yes' ELSE '' END AS test
      FROM partner_orders o LEFT JOIN partners p ON p.id = o.partner_id WHERE o.ordered_at >= $1 ORDER BY o.ordered_at`, [since]);
  const head = ["Date (Toronto)", "Order", "Partner", "Code", "Units", "Net sales (CAD)", "Discount", "Order total", "Refunded",
    "Province", "Payment", "Cancelled", "Test"];
  const out = csv([head, ...rows.map((r) => Object.values(r))]);
  return new Response(out, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="aquoral-partner-orders.csv"`, "Cache-Control": "no-store" } });
});

route("GET", "export/partners.csv", async ({ url }) => {
  const { since } = sinceOf(url);
  const rows = await partnerStats(since);
  const head = ["Partner", "Type", "City", "Province", "Status", "Contact", "Email", "Codes", "Scans", "Unique visitors", "Orders",
    "Units", "Net sales (CAD)", "Discount given", "Order totals"];
  const out = csv([head, ...rows.map((r) => [r.name, r.kind, r.city, r.province, r.status, r.contact_name, r.email,
    ((r.codes as { code: string }[] | null) || []).map((c) => c.code).join(" "), r.scans, r.visitors, r.orders, r.units,
    r.net, r.discount, r.revenue] as (string | number | null)[])]);
  return new Response(out, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="aquoral-partners.csv"`, "Cache-Control": "no-store" } });
});

route("POST", "sync", async ({ admin }) => {
  const r = await fullSync();
  await audit(admin.id, "shopify.sync", null, r);
  return json(r, r.ok ? 200 : 409);
}, "owner", "admin");

route("GET", "settings", async () => json({ settings: await getSettings(), defaults: DEFAULTS }));
route("PUT", "settings", async ({ req, admin }) => {
  const b = await body(req);
  const siteUrl = str(b.siteUrl, 100).replace(/\/$/, "") || DEFAULTS.siteUrl;
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(siteUrl)) throw new HttpError(400, "Site address must start with https://", "siteUrl");
  const kind = oneOf(b.discountKind, ["percent", "amount"] as const, "percent");
  const s: Settings = {
    discountKind: kind,
    discountValue: num(b.discountValue, "Default discount", "discountValue", { min: 0.01, max: kind === "percent" ? 100 : 1000 })!,
    oncePerCustomer: b.oncePerCustomer !== false,
    destination: oneOf(b.destination, ["order", "checkout"] as const, "order"),
    commissionRate: num(b.commissionRate, "Default commission", "commissionRate", { min: 0, max: 100, optional: true }),
    siteUrl,
  };
  await saveSettings(s);
  await audit(admin.id, "settings.updated", null);
  return json({ settings: s });
}, "owner");

route("GET", "users", async () => json({
  users: await q("SELECT id, email, name, role, disabled, last_login_at, created_at FROM admin_users ORDER BY created_at"),
}), "owner");

route("POST", "users", async ({ req, admin }) => {
  const b = await body(req);
  const email = reqStr(b, "email", "Email", 254).toLowerCase();
  if (!EMAIL.test(email)) throw new HttpError(400, "Email doesn't look right", "email");
  const pw = str(b.password, 200);
  const problem = passwordProblem(pw);
  if (problem) throw new HttpError(400, problem, "password");
  if (await one("SELECT 1 FROM admin_users WHERE email = $1", [email])) throw new HttpError(409, "That person already has access", "email");
  await q("INSERT INTO admin_users (email, name, password_hash, role) VALUES ($1,$2,$3,$4)",
    [email, str(b.name, 120) || email.split("@")[0], await hashPassword(pw), oneOf(b.role, ["owner", "admin", "viewer"] as const, "admin")]);
  await audit(admin.id, "user.added", email);
  return json({ ok: true }, 201);
}, "owner");

route("PATCH", "users/:id", async ({ req, admin, params }) => {
  const b = await body(req);
  if (params[0] === admin.id) throw new HttpError(400, "You can't change your own role or turn yourself off");
  const u = await one<{ email: string; role: string; disabled: boolean }>("SELECT email, role, disabled FROM admin_users WHERE id = $1", [params[0]]);
  if (!u) throw new HttpError(404, "Person not found");
  const role = oneOf(b.role ?? u.role, ["owner", "admin", "viewer"] as const, "admin");
  const disabled = typeof b.disabled === "boolean" ? b.disabled : u.disabled;
  await q("UPDATE admin_users SET role = $2, disabled = $3 WHERE id = $1", [params[0], role, disabled]);
  if (disabled) await q("DELETE FROM admin_sessions WHERE user_id = $1", [params[0]]);
  await audit(admin.id, disabled ? "user.disabled" : "user.updated", u.email, { role });
  return json({ ok: true });
}, "owner");

route("POST", "auth/password", async ({ req, admin }) => {
  const b = await body(req);
  const row = await one<{ password_hash: string }>("SELECT password_hash FROM admin_users WHERE id = $1", [admin.id]);
  if (!row || !(await verifyPassword(str(b.current, 200), row.password_hash))) throw new HttpError(400, "Your current password is not right", "current");
  const pw = str(b.next, 200);
  const problem = passwordProblem(pw);
  if (problem) throw new HttpError(400, problem, "next");
  await q("UPDATE admin_users SET password_hash = $2 WHERE id = $1", [admin.id, await hashPassword(pw)]);
  await endOtherSessions(admin.id, req);
  await audit(admin.id, "user.password", admin.email);
  return json({ ok: true });
});

route("PATCH", "auth/me", async ({ req, admin }) => {
  const b = await body(req);
  const name = reqStr(b, "name", "Name", 120);
  await q("UPDATE admin_users SET name = $2 WHERE id = $1", [admin.id, name]);
  return json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/admin\/?/, "");
  try {
    // Requests that change something must come from our own page (JSON + same origin): no cross-site form posts.
    if (req.method !== "GET") {
      const origin = req.headers.get("origin");
      if (origin && origin !== url.origin) throw new HttpError(403, "Cross-site request refused");
      if (req.method !== "DELETE" && !(req.headers.get("content-type") || "").includes("application/json")) {
        throw new HttpError(415, "Send JSON");
      }
    }
    if (path === "auth/login" && req.method === "POST") {
      const b = await body(req);
      const { admin, setCookie } = await login(req, str(b.email, 254), str(b.password, 200), context.ip);
      await audit(admin.id, "user.signin", admin.email);
      return json({ admin }, 200, { "Set-Cookie": setCookie });
    }
    if (path === "auth/logout" && req.method === "POST") {
      return json({ ok: true }, 200, { "Set-Cookie": await logout(req) });
    }
    if (path === "auth/status" && req.method === "GET") {
      return json({ admin: await currentAdmin(req), needsOwner: await bootstrapNeeded(), ownerConfigured: !!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) });
    }
    const admin = await currentAdmin(req);
    if (!admin) throw new HttpError(401, "Please sign in");
    for (const [method, re, handler, ...roles] of routes) {
      if (method !== req.method) continue;
      const m = path.match(re);
      if (!m) continue;
      if (roles.length) requireRole(admin, ...(roles as Admin["role"][]));
      return await handler({ req, admin, params: m.slice(1), url, context });
    }
    throw new HttpError(404, "Not found");
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, field: e.field }, e.status);
    console.error("admin-api", e);
    return json({ error: "Something went wrong on our side. Try again." }, 500);
  }
};

export const config: Config = {
  path: "/api/admin/*",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 240 },
};
