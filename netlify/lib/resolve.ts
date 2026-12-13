// Where a /p/<slug> link sends a buyer. Shared by the redirect (functions/go.mts) and the admin checkout
// simulator, so a test in the portal follows exactly the same rules as a real scan.
import shop from "../../site/shop.json" with { type: "json" };

export interface LinkRow {
  id: string; slug: string; active: boolean; destination: "order" | "checkout" | "home"; lang: "auto" | "en" | "fr";
  quantity: number; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  code: string | null; kind: "percent" | "amount" | null; value: string | null; code_active: boolean | null;
  starts_at: string | null; ends_at: string | null; sync_state: string | null; partner_name: string | null; partner_status: string | null;
}

export const LINK_SQL = `
  SELECT l.id, l.slug, l.active, l.destination, l.lang, l.quantity, l.utm_source, l.utm_medium, l.utm_campaign,
         d.code, d.kind, d.value, d.active AS code_active, d.starts_at, d.ends_at, d.sync_state,
         p.name AS partner_name, p.status AS partner_status
    FROM links l LEFT JOIN discount_codes d ON d.id = l.code_id LEFT JOIN partners p ON p.id = l.partner_id`;

export interface Offer { c: string; k: "percent" | "amount"; v: number; p: string }

export const pairOption = () => (shop.options as Record<string, { variant: string; price: number }>).pair;
export const shopConfig = () => shop as { open: boolean; domain: string; currency?: string };

/** Why a link's code is not applied, or null when it is live now. */
export function codeProblem(link: LinkRow, now = Date.now()): string | null {
  if (!link.code) return "No discount code on this link";
  if (!link.code_active) return "The code is paused";
  if (link.sync_state === "error") return "Shopify rejected the code";
  if (link.starts_at && new Date(link.starts_at).getTime() > now) return "The code hasn't started yet";
  if (link.ends_at && new Date(link.ends_at).getTime() <= now) return "The code has ended";
  return null;
}

/** The buyer's destination for a link (null = missing link) in a language, arriving by QR scan or plain link. */
export function resolveLink(link: LinkRow | null, lang: "en" | "fr", via: "qr" | "link") {
  const base = lang === "fr" ? "/fr/" : "/";
  if (!link || !link.active || link.partner_status === "archived") return { to: `${base}order.html`, code: null, offer: null, kind: "fallback" as const };
  const code = codeProblem(link) ? null : link.code!;
  const offer: Offer | null = code ? { c: code, k: link.kind === "amount" ? "amount" : "percent", v: Number(link.value), p: link.partner_name || "" } : null;

  const utm = new URLSearchParams();
  utm.set("utm_source", link.utm_source || "partner");
  utm.set("utm_medium", via === "qr" ? "qr" : link.utm_medium || "link");
  utm.set("utm_campaign", link.utm_campaign || link.slug);

  const pair = pairOption();
  if (link.destination === "checkout" && shop.open && shop.domain && pair?.variant) {
    const qs = new URLSearchParams();
    if (code) qs.set("discount", code);
    if (lang === "fr") qs.set("locale", "fr");
    qs.set("ref", "aquoralspray.ca");
    utm.forEach((v, k) => qs.set(k, v));
    return { to: `https://${shop.domain}/cart/${pair.variant}:${link.quantity}?${qs}`, code, offer, kind: "checkout" as const };
  }
  const qs = new URLSearchParams();
  if (code) qs.set("coupon", code);
  qs.set("via", link.slug);
  utm.forEach((v, k) => qs.set(k, v));
  return { to: `${base}${link.destination === "home" ? "" : "order.html"}?${qs}`, code, offer, kind: link.destination === "home" ? "home" as const : "order" as const };
}

export const offerCookie = (offer: Offer, secure: boolean, maxAge = 7 * 86400) =>
  `aq-offer=${Buffer.from(JSON.stringify(offer)).toString("base64url")}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure ? "; Secure" : ""}`;
