import { useEffect, useState } from "preact/hooks";
import { api, money } from "../api";
import { A, Btn, Empty, Field, Icon, Seg, Spinner, toast, useApp, QrSvg } from "../ui";
import { qrUrl } from "./shared";

/* Checkout simulator: walks one link the way a buyer would (scan → landing page → checkout) and runs every
   check that could stop the discount from applying. Test visits are never counted. */
const STATUS: Record<string, [string, string]> = {
  ok: ["check", "Passed"], warn: ["alert", "Heads up"], fail: ["x", "Blocks the discount"], info: ["info", "Note"],
};

export function Simulator() {
  const { boot } = useApp();
  const [links, setLinks] = useState<any[] | null>(null);
  const [linkId, setLinkId] = useState<string>(() => new URLSearchParams(location.search).get("link") || "");
  const [lang, setLang] = useState<"en" | "fr">("en");
  const [via, setVia] = useState<"qr" | "link">("qr");
  const [sim, setSim] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [frameKey, setFrameKey] = useState(0);

  useEffect(() => {
    api("links?days=0").then((r) => {
      setLinks(r.links);
      if (!linkId && r.links[0]) setLinkId(r.links[0].id);
    }).catch((e) => { toast(e.message, true); setLinks([]); });
  }, []);

  const run = async () => {
    if (!linkId) return;
    setBusy(true);
    try { setSim(await api(`links/${linkId}/simulate?lang=${lang}&via=${via}`)); setFrameKey((k) => k + 1); }
    catch (e) { toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  useEffect(() => { run(); }, [linkId, lang, via]);

  if (!links) return <Spinner />;
  if (!links.length) return <><div class="page-head"><div><h1>Test checkout</h1></div></div>
    <section class="card"><Empty icon="cart" title="Nothing to test yet" action={<A href="/admin/partners" class="btn primary">Add a partner</A>}>Add a partner or a link, then test what their buyers see.</Empty></section></>;

  const link = links.find((l) => l.id === linkId);
  const blocking = sim?.checks.filter((c: any) => c.status === "fail").length || 0;
  const warns = sim?.checks.filter((c: any) => c.status === "warn").length || 0;
  const p = sim?.pricing;
  const verdict = !sim ? null : blocking ? ["fail", `${blocking} ${blocking === 1 ? "problem stops" : "problems stop"} this discount`]
    : warns ? ["warn", "The discount is set up. Some things to check before launch."] : ["ok", "Ready. Buyers get the discount at checkout."];

  return <>
    <div class="page-head">
      <div><h1>Test checkout</h1><p>See exactly what a buyer gets from a partner's QR code or link: where it lands, the discount, and anything that would stop it. Tests are never counted as visits.</p></div>
    </div>
    <div class="studio sim">
      <section class="card panel"><div class="card-b stack">
        <Field label="Link to test" id="sim-l"><select id="sim-l" class="input" value={linkId} onChange={(e) => setLinkId((e.target as HTMLSelectElement).value)}>
          {links.map((l) => <option value={l.id} key={l.id}>{(l.partner_name || "Campaign") + " · " + l.label}{l.active ? "" : " (off)"}</option>)}</select></Field>
        <Field label="Buyer's language" id="sim-lang"><Seg label="Buyer's language" value={lang} options={[["en", "English"], ["fr", "French"]]} onChange={setLang} /></Field>
        <Field label="Arrives by" id="sim-via"><Seg label="Arrives by" value={via} options={[["qr", "QR scan"], ["link", "Typed or shared link"]]} onChange={setVia} /></Field>
        {link && <div class="sim-qr"><QrSvg text={qrUrl(boot.settings.siteUrl, link.slug)} /><div>
          <b>Scan to test on a phone</b><p class="muted">Real scans are counted. Use the buttons below for uncounted tests.</p></div></div>}

        {verdict && <div class={`sim-verdict ${verdict[0]}`}><Icon n={STATUS[verdict[0]][0]} /><span>{verdict[1]}</span></div>}
        {sim ? <ol class="checks">{sim.checks.map((c: any) => <li class={c.status} key={c.id}>
          <span class="ic" aria-label={STATUS[c.status][1]}><Icon n={STATUS[c.status][0]} /></span>
          <div><b>{c.title}</b><p>{c.detail}</p></div></li>)}</ol> : <Spinner />}

        <div class="dl-row">
          <Btn kind="primary" icon="external" disabled={!sim} onClick={() => window.open(sim.simUrl, "_blank", "noopener")}>Open as a buyer</Btn>
          <Btn icon="refresh" busy={busy} onClick={run}>Run checks again</Btn>
        </div>
        <p class="note"><Icon n="info" />"Open as a buyer" follows the real link in a new tab without counting a visit. Checkout only takes payment once the store password is off and payments are set up.</p>
      </div></section>

      <div class="stack">
        {sim && <section class="card"><div class="card-h"><div><h2>The buyer's path</h2><p>Each step a buyer goes through, in order</p></div></div>
          <div class="card-b"><ol class="path">
            <li><span class="n">1</span><div><b>{via === "qr" ? "Scans the QR code" : "Opens the link"}</b><p class="mono">{qrUrl(boot.settings.siteUrl, sim.link.slug).replace(/^https:\/\//, "")}</p></div></li>
            <li><span class="n">2</span><div><b>{sim.kind === "checkout" ? "Goes straight to Shopify checkout" : sim.kind === "home" ? "Lands on the homepage" : `Lands on the ${lang === "fr" ? "French " : ""}order page`}</b>
              <p>{sim.code ? <>Code <span class="code-chip">{sim.code}</span> is {sim.kind === "checkout" ? "applied in the cart" : "filled in, with a partner offer note"}</> : "No discount is applied"}</p></div></li>
            {sim.kind !== "checkout" && <li><span class="n">3</span><div><b>Ticks the two safety questions and presses Check out</b><p>The order page sends the code to Shopify checkout</p></div></li>}
            <li><span class="n">{sim.kind === "checkout" ? 3 : 4}</span><div><b>Pays in Shopify checkout</b><p>Shopify checks the code again, then adds shipping and tax</p></div></li>
          </ol></div></section>}

        {p && <section class="card"><div class="card-h"><div><h2>What checkout should show</h2><p>Before shipping and tax, which Shopify adds by address</p></div></div>
          <div class="card-b"><dl class="kv sim-sum">
            <dt>Aquoral two-pack × {p.qty}</dt><dd class="num">{money(p.subtotal, true)}</dd>
            <dt>Discount{sim.code ? <> <span class="code-chip">{sim.code}</span></> : ""}</dt><dd class="num">{p.discount ? `−${money(p.discount, true)}` : "None"}</dd>
            <dt class="tot">Subtotal</dt><dd class="num tot">{money(p.total, true)} {p.currency}</dd>
          </dl></div></section>}

        {sim && sim.kind !== "checkout" && <section class="card"><div class="card-h"><div><h2>Landing page preview</h2><p>The real {lang === "fr" ? "French" : "English"} order page, as a phone shows it</p></div>
          <a class="btn sm" href={sim.redirect} target="_blank" rel="noopener"><Icon n="external" />Open</a></div>
          <div class="card-b"><div class="phone-frame"><iframe key={frameKey} title="Order page preview" src={sim.redirect} loading="lazy" onLoad={(e) => {
            // Same origin: jump to the partner offer so the discount is in view, like a buyer scrolling down.
            try { const d = (e.currentTarget as HTMLIFrameElement).contentDocument; const el = d?.querySelector(".offer-note:not([hidden])") || d?.querySelector("[data-order]");
              if (el && d?.defaultView) d.defaultView.scrollTo(0, (el as HTMLElement).getBoundingClientRect().top + d.defaultView.scrollY - 150); } catch { /* cross-origin: leave it at the top */ }
          }} /></div></div></section>}
        {sim && sim.kind === "checkout" && <section class="card"><div class="card-h"><div><h2>Checkout link</h2><p>Shopify checkout can't be shown inside the portal. Open it in a new tab.</p></div></div>
          <div class="card-b"><p class="mono" style={{ wordBreak: "break-all", fontSize: 12.5, margin: 0 }}>{sim.redirect}</p></div></section>}
      </div>
    </div>
  </>;
}
