import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { api } from "../api";
import { A, Btn, Empty, Field, Icon, Seg, Spinner, toast, useApp } from "../ui";
import { DEFAULT_HEADLINE, SIZES, TEMPLATES, download, exportPdf, exportPng, exportQrPng, paint, type Lang, type PosterInput, type SizeId, type Tpl } from "../qr/poster";
import { qrSvgString } from "../qr/matrix";
import { qrUrl, linkUrl } from "./shared";

export function Studio() {
  const { boot } = useApp();
  const [links, setLinks] = useState<any[] | null>(null);
  const [linkId, setLinkId] = useState<string>(() => new URLSearchParams(location.search).get("link") || "");
  const [tpl, setTpl] = useState<Tpl>("tide");
  const [size, setSize] = useState<SizeId>("card");
  const [lang, setLang] = useState<Lang>("both");
  const [headline, setHeadline] = useState(DEFAULT_HEADLINE.en);
  const [headlineFr, setHeadlineFr] = useState(DEFAULT_HEADLINE.fr);
  const [showPartner, setShowPartner] = useState(true);
  const [showProduct, setShowProduct] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    api("links?days=0").then((r) => {
      const ls = r.links.filter((l: any) => l.active);
      setLinks(ls);
      if (!linkId && ls[0]) setLinkId(ls[0].id);
    }).catch((e) => { toast(e.message, true); setLinks([]); });
  }, []);
  const link = links?.find((l) => l.id === linkId);
  const input: PosterInput | null = useMemo(() => link ? {
    tpl, size, lang, url: qrUrl(boot.settings.siteUrl, link.slug),
    code: link.code && link.code_active ? link.code : null,
    offer: link.code && link.code_active ? { kind: link.code_kind, value: Number(link.code_value) } : null,
    partner: link.partner_name, showPartner, showProduct, headline, headlineFr,
  } : null, [link, tpl, size, lang, showPartner, showProduct, headline, headlineFr]);

  useEffect(() => {
    if (!input || !canvas.current) return;
    const c = canvas.current;
    const t = setTimeout(() => paint(c, input, Math.min(2.4, (devicePixelRatio || 1) * 1.2)).catch(() => null), 60);
    return () => clearTimeout(t);
  }, [input]);

  if (!links) return <Spinner />;
  if (!links.length) return <><div class="page-head"><div><h1>QR posters</h1></div></div>
    <section class="card"><Empty icon="qr" title="Make a link first" action={<A href="/admin/partners" class="btn primary">Add a partner</A>}>Posters print a partner's QR code and offer. Add a partner or a link, then come back.</Empty></section></>;

  const base = `aquoral-${link?.slug || "poster"}-${size}-${lang}`;
  const run = async (k: string, f: () => Promise<void>) => { setBusy(k); try { await f(); } catch (e) { toast((e as Error).message, true); } finally { setBusy(null); } };
  const s = SIZES.find((x) => x.id === size)!;
  return <>
    <div class="page-head">
      <div><h1>QR posters</h1><p>Print-ready counter cards, table signs and posters for each partner. The code points to the short link, so it keeps working if the offer changes.</p></div>
    </div>
    <div class="studio">
      <section class="card panel"><div class="card-b stack">
        <Field label="Link" id="sl"><select id="sl" class="input" value={linkId} onChange={(e) => setLinkId((e.target as HTMLSelectElement).value)}>
          {links.map((l) => <option value={l.id} key={l.id}>{l.partner_name ? `${l.partner_name} · ` : ""}{l.label} (/p/{l.slug})</option>)}</select></Field>
        <Field label="Style" id="st"><div class="tpl-grid">{TEMPLATES.map((t) => <button type="button" class="tpl" key={t.id} aria-pressed={tpl === t.id ? "true" : "false"} onClick={() => setTpl(t.id)}>
          <span class="sw" style={{ background: t.swatch }} />{t.label}</button>)}</div></Field>
        <Field label="Size" id="sz"><select id="sz" class="input" value={size} onChange={(e) => setSize((e.target as HTMLSelectElement).value as SizeId)}>
          {SIZES.map((x) => <option value={x.id} key={x.id}>{x.label} · {x.note}</option>)}</select></Field>
        <Field label="Language" id="lg"><Seg label="Language" value={lang} options={[["both", "Bilingual"], ["en", "English"], ["fr", "French"]]} onChange={setLang} /></Field>
        {lang !== "fr" && <Field label="Headline" id="h1"><input id="h1" class="input" maxLength={70} value={headline} onInput={(e) => setHeadline((e.target as HTMLInputElement).value)} /></Field>}
        {lang !== "en" && <Field label="French headline" id="h2" hint="Canadian French, addressed as vous"><input id="h2" class="input" maxLength={80} value={headlineFr} onInput={(e) => setHeadlineFr((e.target as HTMLInputElement).value)} /></Field>}
        <label class="check"><input type="checkbox" checked={showPartner} disabled={!link?.partner_name} onChange={(e) => setShowPartner((e.target as HTMLInputElement).checked)} /><span>Show "Recommended by {link?.partner_name || "partner"}"</span></label>
        <label class="check"><input type="checkbox" checked={showProduct} onChange={(e) => setShowProduct((e.target as HTMLInputElement).checked)} /><span>Show the Aquoral box</span></label>
        {!input?.offer && <p class="note"><Icon n="info" />This link has no live discount, so the poster says "Order online".</p>}
        <div class="section-t">Download</div>
        <div class="dl-row">
          <Btn kind="primary" icon="download" busy={busy === "pdf"} onClick={() => input && run("pdf", async () => download(await exportPdf(input, `Aquoral ${s.note} ${link?.slug}`), `${base}.pdf`))}>PDF for print</Btn>
          <Btn icon="download" busy={busy === "png"} onClick={() => input && run("png", async () => download(await exportPng(input), `${base}.png`))}>PNG 300 dpi</Btn>
          <Btn kind="sm" icon="qr" busy={busy === "qr"} onClick={() => input && run("qr", async () => download(await exportQrPng(input.url), `aquoral-qr-${link?.slug}.png`))}>QR only (PNG)</Btn>
          <Btn kind="sm" icon="qr" onClick={() => input && download(new Blob([qrSvgString(input.url)], { type: "image/svg+xml" }), `aquoral-qr-${link?.slug}.svg`)}>QR only (SVG)</Btn>
        </div>
        <p class="note"><Icon n="printer" />Print at 100% (actual size). The code is tested at {s.label}; keep it at least 2 cm (0.8 in) wide.</p>
      </div></section>
      <div class="stage"><canvas ref={canvas} aria-label={`Poster preview for ${link?.label}`} role="img" /></div>
    </div>
    {link && <p class="muted" style={{ fontSize: 13 }}>QR opens <span class="mono">{linkUrl(boot.settings.siteUrl, link.slug)}</span> (scans are counted as QR).</p>}
  </>;
}
