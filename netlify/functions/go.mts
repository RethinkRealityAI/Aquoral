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
import { LINK_SQL, resolveLink, offerCookie, type LinkRow } from "../lib/resolve.ts";
import { currentAdmin } from "../lib/auth.ts";

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|slack|discord|embedly|preview|lighthouse|headless|curl|wget|python|monitor/i;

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
  let link: LinkRow | null = null;
  try {
    link = await one<LinkRow>(`${LINK_SQL} WHERE LOWER(l.slug) = $1`, [slug]);
  } catch (e) {
    console.error("go: lookup failed", e);   // never strand a buyer on an error page: fall through to the order page
  }

  // ?sim: a test from the admin checkout simulator. Signed-in staff only; never counted.
  const sim = url.searchParams.has("sim") && !!(await currentAdmin(req).catch(() => null));
  const simLang = sim ? url.searchParams.get("lang") : null;
  const lang = simLang === "en" || simLang === "fr" ? simLang : link && link.lang !== "auto" ? link.lang : preferredLang(req);
  const via = url.searchParams.has("qr") ? "qr" : "link";
  const r = resolveLink(link, lang, via);
  if (r.kind === "fallback") return redirect(r.to);

  const ua = req.headers.get("user-agent") || "";
  if (!sim && !BOT.test(ua) && req.method === "GET") {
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

  // Remembered for 7 days so the order page can show the offer even if the buyer comes back later.
  const cookies = r.offer ? [offerCookie(r.offer, url.protocol === "https:", sim ? 600 : 7 * 86400)] : [];
  return redirect(r.to, cookies);
};

export const config: Config = {
  path: "/p/*",
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 60 },
};
