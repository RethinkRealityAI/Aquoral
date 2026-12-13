// Shopify Admin API (GraphQL) for the partner portal: create and update discount codes, read their usage, and pull
// the orders that used them.
//
// Credentials (Netlify environment variables, never in the repo):
//   SHOPIFY_STORE_DOMAIN   k5xnbn-6y.myshopify.com (the .myshopify.com name, not the custom domain)
//   SHOPIFY_CLIENT_ID      } from the app the store owner creates in Shopify's Dev Dashboard (since 2026-01-01 the
//   SHOPIFY_CLIENT_SECRET  } admin can no longer make "legacy" custom apps). Exchanged for a 24 h token (client
//                            credentials grant), cached in app_state and renewed automatically.
//   SHOPIFY_ADMIN_TOKEN    optional alternative: a long-lived Admin API token (shpat_...), used as is.
//   SHOPIFY_API_VERSION    optional, default below.
// Scopes the app needs: write_discounts, read_orders (add read_all_orders to backfill orders older than 60 days).
import { getState, setState, q, one } from "./db.ts";

const VERSION = process.env.SHOPIFY_API_VERSION || "2026-07";
const TOKEN_KEY = "shopify_token";

export class ShopifyError extends Error {}

export function shopifyStatus() {
  const shop = (process.env.SHOPIFY_STORE_DOMAIN || "").trim();
  const viaToken = !!process.env.SHOPIFY_ADMIN_TOKEN;
  const viaClient = !!(process.env.SHOPIFY_CLIENT_ID && process.env.SHOPIFY_CLIENT_SECRET);
  return { configured: !!shop && (viaToken || viaClient), shop, method: viaToken ? "token" : viaClient ? "client_credentials" : null };
}

async function accessToken(force = false): Promise<string> {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;
  if (!force) {
    const cached = await getState<{ token: string }>(TOKEN_KEY);
    if (cached?.token) return cached.token;
  }
  const { shop, configured } = shopifyStatus();
  if (!configured) throw new ShopifyError("Shopify is not connected yet (see Settings).");
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: process.env.SHOPIFY_CLIENT_ID, client_secret: process.env.SHOPIFY_CLIENT_SECRET, grant_type: "client_credentials" }),
  });
  const data = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) {
    throw new ShopifyError(`Shopify refused the app credentials (${data.error_description || data.error || res.status}).`);
  }
  const ttl = Math.max(300, (data.expires_in || 86_400) - 300);   // renew five minutes early
  await setState(TOKEN_KEY, { token: data.access_token }, new Date(Date.now() + ttl * 1000));
  return data.access_token;
}

/** Runs one Admin GraphQL operation. Retries once on an expired token and backs off when Shopify throttles. */
export async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const { shop } = shopifyStatus();
  let token = await accessToken();
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`https://${shop}/admin/api/${VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 401 && attempt === 0 && !process.env.SHOPIFY_ADMIN_TOKEN) { token = await accessToken(true); continue; }
    if (res.status === 429 || res.status >= 500) { await sleep(500 * 2 ** attempt); continue; }
    const out = await res.json().catch(() => null) as { data?: T; errors?: { message: string; extensions?: { code?: string } }[] } | null;
    if (!res.ok || !out) throw new ShopifyError(`Shopify returned ${res.status}.`);
    if (out.errors?.length) {
      if (out.errors.some((e) => e.extensions?.code === "THROTTLED")) { await sleep(1000 * 2 ** attempt); continue; }
      if (out.errors.some((e) => e.extensions?.code === "ACCESS_DENIED")) {
        throw new ShopifyError("The Shopify app is missing a permission (it needs write_discounts and read_orders).");
      }
      throw new ShopifyError(out.errors.map((e) => e.message).join("; "));
    }
    return out.data as T;
  }
  throw new ShopifyError("Shopify is busy. Try again in a minute.");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/* Discount codes                                                      */
/* ------------------------------------------------------------------ */

export interface CodeRow {
  id: string; code: string; kind: "percent" | "amount"; value: string | number; once_per_customer: boolean;
  usage_limit: number | null; starts_at: Date | string; ends_at: Date | string | null; active: boolean;
  shopify_id: string | null; partner_name?: string | null;
}

export const describe = (c: Pick<CodeRow, "kind" | "value">) =>
  c.kind === "percent" ? `${Number(c.value)}% off` : `$${Number(c.value).toFixed(Number(c.value) % 1 ? 2 : 0)} off`;

function input(c: CodeRow, withCode: boolean) {
  const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
  return {
    title: `${c.partner_name ? c.partner_name : "Campaign"}: ${describe(c)} (partner portal)`.slice(0, 255),
    ...(withCode ? { code: c.code } : {}),
    startsAt: iso(c.starts_at),
    endsAt: c.active ? iso(c.ends_at) : new Date().toISOString(),
    context: { all: "ALL" },
    customerGets: {
      value: c.kind === "percent"
        ? { percentage: Math.min(1, Number(c.value) / 100) }
        : { discountAmount: { amount: String(Number(c.value)), appliesOnEachItem: false } },
      items: { all: true },
    },
    appliesOncePerCustomer: c.once_per_customer,
    usageLimit: c.usage_limit,
    combinesWith: { orderDiscounts: false, productDiscounts: false, shippingDiscounts: true },
  };
}

type UserErrors = { userErrors: { field: string[] | null; message: string }[] };
const firstError = (p: UserErrors) => (p.userErrors.length ? p.userErrors.map((e) => e.message).join("; ") : null);

/** Creates or updates the code in Shopify and records the result on the row. Never throws: errors are stored. */
export async function pushCode(codeId: string): Promise<{ ok: boolean; error?: string }> {
  const c = await one<CodeRow>(
    `SELECT d.*, p.name AS partner_name FROM discount_codes d LEFT JOIN partners p ON p.id = d.partner_id WHERE d.id = $1`, [codeId]);
  if (!c) return { ok: false, error: "Code not found" };
  if (!shopifyStatus().configured) {
    await q("UPDATE discount_codes SET sync_state = 'pending', sync_error = NULL WHERE id = $1", [codeId]);
    return { ok: false, error: "Shopify is not connected yet" };
  }
  try {
    let shopifyId = c.shopify_id;
    if (!shopifyId) {
      // Never take over a code someone made by hand in Shopify (SURVEY, for example): ask for another code instead.
      const existing = await gql<{ codeDiscountNodeByCode: { id: string } | null }>(
        "query($c: String!) { codeDiscountNodeByCode(code: $c) { id } }", { c: c.code });
      if (existing.codeDiscountNodeByCode) throw new ShopifyError(`Shopify already has a discount with the code ${c.code}. Choose another code.`);
      const r = await gql<{ discountCodeBasicCreate: UserErrors & { codeDiscountNode: { id: string } | null } }>(
        `mutation($d: DiscountCodeBasicInput!) { discountCodeBasicCreate(basicCodeDiscount: $d) {
           codeDiscountNode { id } userErrors { field message } } }`, { d: input(c, true) });
      const err = firstError(r.discountCodeBasicCreate);
      if (err || !r.discountCodeBasicCreate.codeDiscountNode) throw new ShopifyError(err || "Shopify did not create the code");
      shopifyId = r.discountCodeBasicCreate.codeDiscountNode.id;
    } else {
      // Pausing a code ends it now in Shopify; resuming puts its own end date (or none) back.
      const u = await gql<{ discountCodeBasicUpdate: UserErrors }>(
        `mutation($id: ID!, $d: DiscountCodeBasicInput!) { discountCodeBasicUpdate(id: $id, basicCodeDiscount: $d) {
           userErrors { field message } } }`, { id: shopifyId, d: input(c, false) });
      const uerr = firstError(u.discountCodeBasicUpdate);
      if (uerr) throw new ShopifyError(uerr);
    }
    await q("UPDATE discount_codes SET shopify_id = $2, sync_state = 'synced', sync_error = NULL, updated_at = NOW() WHERE id = $1",
      [codeId, shopifyId]);
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await q("UPDATE discount_codes SET sync_state = 'error', sync_error = $2 WHERE id = $1", [codeId, msg.slice(0, 500)]);
    return { ok: false, error: msg };
  }
}

/** Pushes every code that is not in Shopify yet (after the app is first connected, or after an error). */
export async function pushPending(limit = 25) {
  const rows = await q<{ id: string }>(
    "SELECT id FROM discount_codes WHERE sync_state <> 'synced' ORDER BY created_at LIMIT $1", [limit]);
  let ok = 0;
  for (const r of rows) if ((await pushCode(r.id)).ok) ok++;
  return { tried: rows.length, ok };
}

/* ------------------------------------------------------------------ */
/* Orders                                                              */
/* ------------------------------------------------------------------ */

const ORDERS = `query($q: String, $after: String) {
  orders(first: 100, after: $after, query: $q, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt updatedAt cancelledAt test discountCodes displayFinancialStatus currencyCode
      currentSubtotalPriceSet { shopMoney { amount } }
      totalDiscountsSet { shopMoney { amount } }
      currentTotalPriceSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
      shippingAddress { provinceCode }
      currentSubtotalLineItemsQuantity
    }
  }
}`;

interface OrderNode {
  id: string; name: string; createdAt: string; updatedAt: string; cancelledAt: string | null; test: boolean;
  discountCodes: string[]; displayFinancialStatus: string | null; currencyCode: string;
  currentSubtotalPriceSet: { shopMoney: { amount: string } }; totalDiscountsSet: { shopMoney: { amount: string } };
  currentTotalPriceSet: { shopMoney: { amount: string } }; totalRefundedSet: { shopMoney: { amount: string } };
  shippingAddress: { provinceCode: string | null } | null; currentSubtotalLineItemsQuantity: number;
}

/** Pulls orders changed since the last run and keeps the ones that used one of our codes. Incremental and idempotent. */
export async function syncOrders(maxPages = 20): Promise<{ scanned: number; matched: number; cursor: string }> {
  const codes = await q<{ id: string; code: string; partner_id: string | null }>("SELECT id, code, partner_id FROM discount_codes");
  const byCode = new Map(codes.map((c) => [c.code.toUpperCase(), c]));
  const state = await getState<{ since: string }>("orders_cursor");
  // First run: the last 60 days (all a read_orders app can see). Later runs: from the last change seen, minus a margin.
  const since = state?.since ? new Date(new Date(state.since).getTime() - 10 * 60_000) : new Date(Date.now() - 60 * 86_400_000);
  let after: string | null = null, scanned = 0, matched = 0, newest = since.toISOString();
  for (let page = 0; page < maxPages; page++) {
    const data: { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: OrderNode[] } } =
      await gql(ORDERS, { q: `updated_at:>'${since.toISOString()}'`, after });
    for (const o of data.orders.nodes) {
      scanned++;
      if (new Date(o.updatedAt) > new Date(newest)) newest = new Date(o.updatedAt).toISOString();
      const used = o.discountCodes.map((c) => byCode.get(c.toUpperCase())).find(Boolean);
      if (!used) continue;
      matched++;
      await q(`INSERT INTO partner_orders (shopify_id, name, code, code_id, partner_id, currency, subtotal, discount, total, refunded,
                 units, province, financial_status, cancelled, test, ordered_at, synced_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
               ON CONFLICT (shopify_id) DO UPDATE SET subtotal = EXCLUDED.subtotal, discount = EXCLUDED.discount,
                 total = EXCLUDED.total, refunded = EXCLUDED.refunded, units = EXCLUDED.units,
                 financial_status = EXCLUDED.financial_status, cancelled = EXCLUDED.cancelled, synced_at = NOW()`,
        [o.id, o.name, used.code, used.id, used.partner_id, o.currencyCode,
          o.currentSubtotalPriceSet.shopMoney.amount, o.totalDiscountsSet.shopMoney.amount,
          o.currentTotalPriceSet.shopMoney.amount, o.totalRefundedSet.shopMoney.amount,
          o.currentSubtotalLineItemsQuantity || 0, o.shippingAddress?.provinceCode ?? null,
          o.displayFinancialStatus, !!o.cancelledAt, o.test, o.createdAt]);
    }
    if (!data.orders.pageInfo.hasNextPage) break;
    after = data.orders.pageInfo.endCursor;
  }
  await setState("orders_cursor", { since: newest });
  await setState("last_sync", { at: new Date().toISOString(), scanned, matched });
  return { scanned, matched, cursor: newest };
}

/** Refreshes Shopify's own usage count for each synced code (shown next to our order count). */
export async function refreshUsage() {
  const rows = await q<{ id: string; shopify_id: string }>(
    "SELECT id, shopify_id FROM discount_codes WHERE shopify_id IS NOT NULL ORDER BY updated_at DESC LIMIT 250");
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    const data = await gql<{ nodes: ({ id: string; codeDiscount?: { asyncUsageCount?: number; status?: string } } | null)[] }>(
      `query($ids: [ID!]!) { nodes(ids: $ids) { ... on DiscountCodeNode { id codeDiscount { ... on DiscountCodeBasic { asyncUsageCount status } } } } }`,
      { ids: chunk.map((r) => r.shopify_id) });
    for (const n of data.nodes) {
      if (!n?.codeDiscount) continue;
      const row = chunk.find((r) => r.shopify_id === n.id);
      if (row) await q("UPDATE discount_codes SET shopify_uses = $2 WHERE id = $1", [row.id, n.codeDiscount.asyncUsageCount ?? null]);
    }
  }
}

/** Everything the hourly job and the "Sync now" button do. */
export async function fullSync() {
  if (!shopifyStatus().configured) return { ok: false, error: "Shopify is not connected yet" };
  const pushed = await pushPending();
  const orders = await syncOrders();
  await refreshUsage();
  return { ok: true, pushed, orders };
}
