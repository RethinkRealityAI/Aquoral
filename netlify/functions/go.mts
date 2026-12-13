// /p/<slug>: partner short links and QR codes. Counts the visit, then sends the buyer on with the partner's code:
//   destination "order"    -> the order page (EN or FR) with the code filled in and a "partner offer" note
//                             (default: the order page asks the aspartame/PKU questions before checkout)
//   destination "checkout" -> straight into Shopify checkout with the code applied (cart permalink)
//   destination "home"     -> the homepage, code kept for later
// Printed QR codes point here (?qr marks a scan), so a code or destination can change without reprinting.
// Privacy: no IP is stored; unique visitors are a daily-salted hash that cannot be linked across days.
import type { Config, Context } from "@netlify/functions";
import { createHash, randomBytes } from "node:crypto";
import { one, q, getState, setState } from "../lib/db.ts";
import shop from "../../site/shop.json" with { type: "json" };

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|slack|discord|embedly|preview|lighthouse|headless|curl|wget|python|monitor/i;

interface Row {
  id: string; slug: string; active: boolean; destination: "order" | "checkout" | "home"; lang: "auto" | "en" | "fr";
  quantity: number; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  code: string | null; kind: "percent" | "amount" | null; value: string | null; code_active: boolean | null;
  starts_at: string | null; ends_at: string | null; sync_state: string | null; partner_name: string | null; partner_status: string | null;
}

function preferredLang(req: Request): "en" | "fr" {
  const saved = (req.headers.get("cookie") || "").match(/(?:^|;\s*)aq-lang=(en|fr)/)?.[1];
  if (saved === "en" || saved === "fr") return saved;
  let best: { lang: "en" | "fr"; q: number } | null = null;
  (req.headers.get("accept-language") || "").split(",").forEach((part, i) => {
    const [tag, ...params] = part.trim().split(";");
    const lang = tag.trim().slice(0, 2).toLowerCase();
    if (lang !== "en" && lang !== "fr") return;
    const qp = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const qv = (qp ? parseFloat(qp.slice(2)) : 1) - i * 1e-6;
    if (!best || qv > best.q) best = { lang, q: qv };
  });
  return (best as { lang: "en" | "fr" } | null)?.lang ?? "en";
}

const device = (ua: string) => /ipad|tablet|kindle|silk|playbook/i.test(ua) ? "tablet" : /mobi|iphone|android/i.test(ua) ? "mobile" : "desktop";

async function salt(): Promise<string> {
  const s = await getState<{ v: string }>("hit_salt");
  if (s?.v) return s.v;
  const v = randomBytes(24).toString("base64url");
  await setState("hit_salt", { v });
  return v;
}

const redirect = (to: string, cookies: string[] = []) => {
  const h = new Headers({ Location: to, "Cache-Control": "private, no-store", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": "noindex" });
  cookies.forEach((c) => h.append("Set-Cookie", c));
  return new Response(null, { status: 302, headers: h });
};

export default async (req: Request, context: Context) => {
  const url = new URL(req.url);
  const slug = decodeURIComponent(url.pathname.replace(/^\/p\//, "").replace(/\/+$/, "")).toLowerCase().slice(0, 60);
  let link: Row | null = null;
  try {
    link = await one<Row>(`
      SELECT l.id, l.slug, l.active, l.destination, l.lang, l.quantity, l.utm_source, l.utm_medium, l.utm_campaign,
             d.code, d.kind, d.value, d.active AS code_active, d.starts_at, d.ends_at, d.sync_state,
             p.name AS partner_name, p.status AS partner_status
        FROM links l LEFT JOIN discount_codes d ON d.id = l.code_id LEFT JOIN partners p ON p.id = l.partner_id
       WHERE LOWER(l.slug) = $1`, [slug]);
  } catch (e) {
    console.error("go: lookup failed", e);   // never strand a buyer on an error page: fall through to the order page
  }

  const lang = link && link.lang !== "auto" ? link.lang : preferredLang(req);
  const base = lang === "fr" ? "/fr/" : "/";
  if (!link || !link.active || link.partner_status === "archived") return redirect(`${base}order.html`);

  const ua = req.headers.get("user-agent") || "";
  const via = url.searchParams.has("qr") ? "qr" : "link";
  if (!BOT.test(ua) && req.method === "GET") {
    const record = (async () => {
      try {
        const day = new Date().toISOString().slice(0, 10);
        const visitor = createHash("sha256").update(`${await salt()}|${day}|${context.ip || ""}|${ua}`).digest("hex").slice(0, 16);
        await q(`INSERT INTO link_hits (link_id, via, visitor, device, country, region, lang) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [link!.id, via, visitor, device(ua), context.geo?.country?.code ?? null, context.geo?.subdivision?.code ?? null, lang]);
      } catch (e) { console.error("go: hit not recorded", e); }
    })();
    // Count the visit without making the buyer wait for the database.
    if (typeof context.waitUntil === "function") context.waitUntil(record); else await record;
  }

  const now = Date.now();
  const codeLive = !!link.code && !!link.code_active && link.sync_state !== "error"
    && (!link.starts_at || new Date(link.starts_at).getTime() <= now) && (!link.ends_at || new Date(link.ends_at).getTime() > now);
  const code = codeLive ? link.code! : null;

  // Remembered for 7 days so the order page can show the offer even if the buyer comes back later.
  const cookies: string[] = [];
  if (code) {
    const offer = Buffer.from(JSON.stringify({ c: code, k: link.kind, v: Number(link.value), p: link.partner_name || "" })).toString("base64url");
    cookies.push(`aq-offer=${offer}; Path=/; Max-Age=${7 * 86400}; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`);
  }

  const utm = new URLSearchParams();
  utm.set("utm_source", link.utm_source || "partner");
  utm.set("utm_medium", via === "qr" ? "qr" : link.utm_medium || "link");
  utm.set("utm_campaign", link.utm_campaign || link.slug);

  const pair = (shop.options as Record<string, { variant: string }>).pair;
  if (link.destination === "checkout" && shop.open && shop.domain && pair?.variant) {
    const qs = new URLSearchParams();
    if (code) qs.set("discount", code);
    if (lang === "fr") qs.set("locale", "fr");
    qs.set("ref", "aquoralspray.ca");
    utm.forEach((v, k) => qs.set(k, v));
    return redirect(`https://${shop.domain}/cart/${pair.variant}:${link.quantity}?${qs}`, cookies);
  }
  const qs = new URLSearchParams();
  if (code) qs.set("coupon", code);
  qs.set("via", link.slug);
  utm.forEach((v, k) => qs.set(k, v));
  return redirect(`${base}${link.destination === "home" ? "" : "order.html"}?${qs}`, cookies);
};

export const config: Config = {
  path: "/p/*",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 60 },
};
