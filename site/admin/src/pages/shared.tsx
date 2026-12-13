// Pieces shared by partner and link pages: link cards with QR, and the code / link editors.
import { useEffect, useState } from "preact/hooks";
import { ApiError, api, ago, copy, dateInput, int, offer } from "../api";
import { A, Badge, Btn, CopyBtn, Drawer, Field, Icon, QrSvg, Seg, canEdit, navigate, toast, useApp } from "../ui";
import { download, exportQrPng } from "../qr/poster";

export const linkUrl = (siteUrl: string, slug: string) => `${siteUrl.replace(/\/$/, "")}/p/${slug}`;
export const qrUrl = (siteUrl: string, slug: string) => `${linkUrl(siteUrl, slug)}?qr`;
export const DEST: Record<string, string> = { order: "Order page", checkout: "Straight to checkout", home: "Homepage" };

export function codeStatus(c: { active: boolean; sync_state: string; ends_at?: string | null; starts_at?: string | null }) {
  if (c.sync_state === "error") return <Badge kind="bad">Shopify error</Badge>;
  if (!c.active) return <Badge>Paused</Badge>;
  if (c.ends_at && new Date(c.ends_at) < new Date()) return <Badge>Ended</Badge>;
  if (c.starts_at && new Date(c.starts_at) > new Date()) return <Badge kind="tide">Scheduled</Badge>;
  if (c.sync_state === "pending") return <Badge kind="warn">Waiting for Shopify</Badge>;
  return <Badge kind="ok">Live</Badge>;
}

export function LinkCard({ l, onEdit, partner }: { l: any; onEdit: () => void; partner?: boolean }) {
  const { boot, me } = useApp();
  const url = linkUrl(boot.settings.siteUrl, l.slug);
  const [copied, setCopied] = useState(false);
  return <div class={`link-card${l.active ? "" : " off"}`}>
    <div class="qr-thumb"><QrSvg text={qrUrl(boot.settings.siteUrl, l.slug)} /></div>
    <div class="lc-main">
      {partner && <p class="lc-owner">{l.partner_name ? <A href={`/admin/partners/${l.partner_id}`}>{l.partner_name}</A> : "Campaign"}</p>}
      <h3>{l.label} {!l.active && <Badge>Off</Badge>}</h3>
      <a class="url" href={url} target="_blank" rel="noopener" title="Open the link"><span class="host">{url.replace(/^https:\/\//, "").split("/p/")[0]}</span>/p/{l.slug}</a>
      <p class="lc-offer">{l.code ? <><span class="code-chip">{l.code}</span> {offer(l.code_kind, l.code_value)}</> : "No discount"}
        <span class="muted"> · {DEST[l.destination]}{l.lang !== "auto" ? ` · ${l.lang.toUpperCase()}` : ""}</span></p>
      <p class="lc-stats"><b class="num">{int(l.scans)}</b> {Number(l.scans) === 1 ? "visit" : "visits"} · <b class="num">{int(l.qr_scans)}</b> from QR{l.last_hit ? ` · last ${ago(l.last_hit)}` : ""}</p>
    </div>
    <div class="lc-actions">
      <Btn kind="sm primary" icon="printer" onClick={() => navigate(`/admin/studio?link=${l.id}`)}>Poster</Btn>
      <Btn kind="sm" icon={copied ? "check" : "copy"} onClick={async () => { if (await copy(url)) { setCopied(true); toast("Link copied"); setTimeout(() => setCopied(false), 1600); } }}>{copied ? "Copied" : "Copy link"}</Btn>
      <span class="grow" />
      <button type="button" class="icon-btn" title="Download the QR code" aria-label={`Download the QR code for ${l.label}`}
        onClick={async () => download(await exportQrPng(qrUrl(boot.settings.siteUrl, l.slug)), `aquoral-qr-${l.slug}.png`)}><Icon n="download" /></button>
      <button type="button" class="icon-btn" title="Test what a buyer sees" aria-label={`Test ${l.label}`} onClick={() => navigate(`/admin/test?link=${l.id}`)}><Icon n="cart" /></button>
      {canEdit(me) && <button type="button" class="icon-btn" title="Edit" aria-label={`Edit ${l.label}`} onClick={onEdit}><Icon n="edit" /></button>}
    </div>
  </div>;
}


/* ---------------- Auto-filled code / short link ----------------
   Filled in from the name and offer while the person hasn't typed their own; "Generate" makes a fresh one;
   anything typed is checked live (here and in Shopify). Clearing the box goes back to automatic. */
export function AutoField({ what, id, label, hint, error, value, touched, base, partnerId, offerValue, exceptId, prefix, onChange, auto = true }: {
  what: "code" | "slug"; id: string; label: string; hint?: string; error?: string; value: string; touched: boolean; base: string;
  partnerId?: string; offerValue?: string | number; exceptId?: string; prefix?: string; auto?: boolean;
  onChange: (value: string, touched: boolean) => void;
}) {
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const generate = async () => {
    setBusy(true);
    try {
      const q = new URLSearchParams({ want: what, name: base || "", value: String(Number(offerValue) || "") });
      if (partnerId) q.set("partner_id", partnerId);
      const r = await api(`suggest?${q}`);
      onChange(r[what] || "", false); setStatus(null);
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  // Automatic while untouched: follows the name and the offer.
  useEffect(() => {
    if (!auto || touched) return;
    const t = setTimeout(generate, 350);
    return () => clearTimeout(t);
  }, [auto, touched, base, partnerId, offerValue]);
  // Live check of a typed value.
  useEffect(() => {
    if (!touched || !value) { setStatus(null); return; }
    const t = setTimeout(() => api(`check?${what}=${encodeURIComponent(value)}${exceptId ? `&except=${exceptId}` : ""}`).then(setStatus).catch(() => null), 400);
    return () => clearTimeout(t);
  }, [touched, value]);
  const clean = (x: string) => what === "code" ? x.toUpperCase().replace(/[^A-Z0-9_-]/g, "") : x.toLowerCase().replace(/[^a-z0-9-]/g, "-");
  const note = error ? null : status ? <span class={`auto-note ${status.ok ? "ok" : "bad"}`}><Icon n={status.ok ? "check" : "alert"} />{status.message}</span>
    : !touched && value ? <span class="auto-note"><Icon n="sparkles" />Made for you{what === "code" ? ", checked against Shopify" : ""}. Type to use your own.</span> : null;
  return <Field label={label} id={id} error={error || (status && !status.ok ? status.message : undefined)} hint={note || hint}>
    <div class="input-group">{prefix && <span class="addon">{prefix}</span>}
      <input id={id} class="input mono" spellcheck={false} autocapitalize={what === "code" ? "characters" : "off"} value={value} aria-invalid={!!error || (status ? !status.ok : false)}
        placeholder={busy ? "Generating…" : what === "code" ? "e.g. CLINIQUE10" : "e.g. clinique-laval"}
        onInput={(e) => { const x = clean((e.target as HTMLInputElement).value); onChange(x, x !== ""); }} />
      <button type="button" class="addon-btn" onClick={generate} disabled={busy} title={`Generate a ${what === "code" ? "code" : "short link"}`}>
        <Icon n="sparkles" /><span>Generate</span></button></div></Field>;
}

/* ---------------- Code editor ---------------- */
export function CodeFields({ v, set, errs, showCode = true, base = "", partnerId, exceptId, auto = true }: { v: any; set: (p: any) => void; errs: Record<string, string>; showCode?: boolean; base?: string; partnerId?: string; exceptId?: string; auto?: boolean }) {
  return <>
    <div class="grid2">
      <Field label="Discount type" id="ck"><Seg label="Discount type" value={v.kind} options={[["percent", "Percent off"], ["amount", "Dollars off"]]} onChange={(kind) => set({ kind })} /></Field>
      <Field label={v.kind === "percent" ? "Percent off" : "Dollars off"} id="cv" error={errs.value}>
        <div class="input-group">{v.kind === "amount" && <span class="addon">$</span>}
          <input id="cv" class="input num" inputMode="decimal" value={v.value} aria-invalid={!!errs.value} onInput={(e) => set({ value: (e.target as HTMLInputElement).value })} />
          {v.kind === "percent" && <span class="addon end">%</span>}</div></Field>
    </div>
    {showCode && <AutoField what="code" id="cc" label="Code buyers see" error={errs.code} hint="Filled in for buyers by the link and QR code."
      value={v.code || ""} touched={!!v.codeTouched} base={base} partnerId={partnerId} offerValue={v.value} exceptId={exceptId} auto={auto}
      onChange={(code, codeTouched) => set({ code, codeTouched })} />}
    <div class="grid2">
      <Field label="Usage limit (optional)" id="cu" error={errs.usage_limit} hint="Total uses across all buyers">
        <input id="cu" class="input num" inputMode="numeric" placeholder="No limit" value={v.usage_limit ?? ""} onInput={(e) => set({ usage_limit: (e.target as HTMLInputElement).value })} /></Field>
      <Field label="Ends on (optional)" id="ce" error={errs.ends_at}>
        <input id="ce" class="input" type="date" value={v.ends_at || ""} onInput={(e) => set({ ends_at: (e.target as HTMLInputElement).value })} /></Field>
    </div>
    <label class="check"><input type="checkbox" checked={v.once_per_customer} onChange={(e) => set({ once_per_customer: (e.target as HTMLInputElement).checked })} />
      <span>Once per customer <span class="muted">· each buyer can use it on one order</span></span></label>
  </>;
}

export const codePayload = (v: any) => ({
  code: v.code || undefined, kind: v.kind, value: Number(v.value), once_per_customer: v.once_per_customer,
  usage_limit: v.usage_limit ? Number(v.usage_limit) : null,
  ends_at: v.ends_at ? new Date(`${v.ends_at}T23:59:59`).toISOString() : null,
});

export function EditCode({ code, onClose, onDone }: { code: any; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState<any>({ kind: code.kind, value: String(Number(code.value)), once_per_customer: code.once_per_customer,
    usage_limit: code.usage_limit ?? "", ends_at: dateInput(code.ends_at), code: code.code });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (extra: Record<string, unknown> = {}, which = "save") => {
    setBusy(which); setErrs({});
    try {
      const p = { ...codePayload(v), ...(which === "toggle" ? { code: code.code } : {}) };
      const r = await api(`codes/${code.id}`, { method: "PATCH", body: { ...p, keep_old: v.keep_old, ...extra } });
      toast(r.code ? `${r.code} is live. Links and QR codes now use it.` : r.sync?.ok ? "Saved and updated in Shopify" : r.sync?.error ? `Saved. Shopify: ${r.sync.error}` : "Saved", !!r.sync?.error && !/not connected/.test(r.sync.error));
      onDone();
    } catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(null); }
  };
  const renamed = v.code && v.code !== code.code;
  return <Drawer title={`Edit ${code.code}`} sub="Changes apply in Shopify right away. Links and printed QR codes always use the current code." onClose={onClose}
    footer={<>
      <Btn kind="ghost" icon={code.active ? "pause" : "play"} busy={busy === "toggle"} onClick={() => save({ active: !code.active }, "toggle")}>{code.active ? "Pause code" : "Resume code"}</Btn>
      <span style={{ flex: 1 }} /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" busy={busy === "save"} onClick={() => save()}>Save</Btn></>}>
    {code.sync_error && <div class="banner"><Icon n="alert" /><div><b>Shopify said</b><p>{code.sync_error}</p></div></div>}
    <CodeFields v={v} set={(p) => setV({ ...v, ...p, ...(p.code !== undefined && !p.codeTouched && p.code ? { codeTouched: true } : {}) })} errs={errs} auto={false} exceptId={code.id} base={code.partner_name || ""} partnerId={code.partner_id || undefined} />
    {renamed && <div class="note stack" style={{ gap: 8 }}><span><Icon n="info" />Saving makes <b class="mono">{v.code}</b> a new code in Shopify and moves this code's links and QR codes to it. Nothing needs reprinting. Past orders stay with this partner.</span>
      <label class="check"><input type="checkbox" checked={!!v.keep_old} onChange={(e) => setV({ ...v, keep_old: (e.target as HTMLInputElement).checked })} /><span>Keep {code.code} working too (for people who already have it)</span></label></div>}
  </Drawer>;
}

/* ---------------- Link editor (new or existing) ---------------- */
export function LinkDrawer({ link, partnerId, onClose, onDone }: { link?: any; partnerId?: string; onClose: () => void; onDone: (id?: string) => void }) {
  const { boot } = useApp();
  const s = boot.settings;
  const [partners, setPartners] = useState<any[]>([]);
  const [codes, setCodes] = useState<any[]>([]);
  const [v, setV] = useState<any>(() => link ? {
    label: link.label, slug: link.slug, partner_id: link.partner_id || "", codeMode: link.code_id ? "existing" : "none", code_id: link.code_id || "",
    destination: link.destination, lang: link.lang, quantity: link.quantity, active: link.active,
    utm_source: link.utm_source || "", utm_medium: link.utm_medium || "", utm_campaign: link.utm_campaign || "",
  } : {
    label: "", slug: "", slugTouched: false, partner_id: partnerId || "", codeMode: partnerId ? "existing" : "new", code_id: "",
    destination: s.destination, lang: "auto", quantity: 1, active: true, utm_source: "", utm_medium: "", utm_campaign: "",
    kind: s.discountKind, value: String(s.discountValue), code: "", once_per_customer: s.oncePerCustomer, usage_limit: "", ends_at: "",
  });
  const set = (p: any) => setV((o: any) => ({ ...o, ...p }));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api("partners?days=0").then((r) => setPartners(r.partners.filter((p: any) => p.status !== "archived"))).catch(() => null);
    api("codes").then((r) => {
      setCodes(r.codes);
      if (!link && partnerId) { const c = r.codes.find((c: any) => c.partner_id === partnerId && c.active); if (c) set({ code_id: c.id }); }
    }).catch(() => null);
  }, []);
  const save = async () => {
    setBusy(true); setErrs({});
    try {
      const body: any = { label: v.label, slug: v.slug, partner_id: v.partner_id || null, destination: v.destination, lang: v.lang,
        quantity: Number(v.quantity) || 1, utm_source: v.utm_source, utm_medium: v.utm_medium, utm_campaign: v.utm_campaign };
      if (v.codeMode === "existing") body.code_id = v.code_id || null;
      else if (v.codeMode === "none") body.code_id = null;
      else body.new_code = codePayload(v);
      if (link) { await api(`links/${link.id}`, { method: "PATCH", body: { ...body, active: v.active } }); toast("Link saved"); onDone(link.id); }
      else {
        const r = await api("links", { method: "POST", body });
        toast(r.code ? `Link and code ${r.code} created` : "Link created"); onDone(r.id);
      }
    } catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  const del = async () => {
    if (!confirm("Delete this link? Printed QR codes that point to it will stop working.")) return;
    try { await api(`links/${link.id}`, { method: "DELETE" }); toast("Link deleted"); onDone(); } catch (e) { toast((e as Error).message, true); }
  };
  const codeChoices = codes.filter((c) => !v.partner_id || c.partner_id === v.partner_id || !c.partner_id);
  const chosen = codes.find((c) => c.id === v.code_id);
  return <Drawer title={link ? "Edit link" : "New link"} sub={link ? undefined : "A short link and QR code that open the order page with a discount filled in."} onClose={onClose}
    footer={<>{link && <Btn kind="ghost danger" icon="trash" onClick={del}>Delete</Btn>}<span style={{ flex: 1 }} /><Btn onClick={onClose}>Cancel</Btn>
      <Btn kind="primary" busy={busy} onClick={save} disabled={!!link && !v.label.trim()}>{link ? "Save" : "Create link"}</Btn></>}>
    <Field label={link ? "Name (only you see this)" : "Name (optional, only you see this)"} id="ll" error={errs.label}
      hint={link ? undefined : "Leave it empty and we'll name it after the partner."}><input id="ll" class="input" placeholder="e.g. Trade show booth, Instagram bio" value={v.label} onInput={(e) => set({ label: (e.target as HTMLInputElement).value })} /></Field>
    <AutoField what="slug" id="ls" label="Short link" error={errs.slug} hint={link ? "Changing it breaks QR codes already printed." : "Printed on posters. Short and easy to type."}
      prefix={`${s.siteUrl.replace(/^https:\/\//, "")}/p/`} value={v.slug} touched={!!link || !!v.slugTouched} auto={!link}
      base={v.label || partners.find((p) => p.id === v.partner_id)?.name || ""} exceptId={link?.id}
      onChange={(slug, slugTouched) => set({ slug, slugTouched })} />
    <Field label="Partner (optional)" id="lp" error={errs.partner_id}>
      <select id="lp" class="input" value={v.partner_id} onChange={(e) => set({ partner_id: (e.target as HTMLSelectElement).value })} disabled={!!partnerId && !link}>
        <option value="">None: a campaign link</option>{partners.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select></Field>

    <div class="section-t">Discount</div>
    <Seg label="Discount" value={v.codeMode} options={[["existing", "Use a code"], ["new", "New code"], ["none", "No discount"]]} onChange={(codeMode) => set({ codeMode })} />
    {v.codeMode === "existing" && <Field label="Code" id="lc" error={errs.code_id}>
      <select id="lc" class="input" value={v.code_id} onChange={(e) => set({ code_id: (e.target as HTMLSelectElement).value })}>
        <option value="">Choose a code</option>{codeChoices.map((c) => <option value={c.id} key={c.id}>{c.code} · {offer(c.kind, c.value)}{c.partner_name ? ` · ${c.partner_name}` : ""}{c.active ? "" : " (paused)"}</option>)}</select></Field>}
    {v.codeMode === "new" && <CodeFields v={v} set={set} errs={errs} base={partners.find((p) => p.id === v.partner_id)?.name || v.label} partnerId={v.partner_id || undefined} />}

    <div class="section-t">Where it goes</div>
    <Destination value={v.destination} onChange={(destination) => set({ destination })} />
    <div class="grid2">
      <Field label="Language" id="lg" hint="Automatic follows the buyer's phone"><select id="lg" class="input" value={v.lang} onChange={(e) => set({ lang: (e.target as HTMLSelectElement).value })}>
        <option value="auto">Automatic</option><option value="en">English</option><option value="fr">French</option></select></Field>
      {v.destination === "checkout" && <Field label="Two-packs in the cart" id="lq"><input id="lq" class="input num" type="number" min="1" max="10" value={v.quantity} onInput={(e) => set({ quantity: (e.target as HTMLInputElement).value })} /></Field>}
    </div>
    {link && <label class="check"><input type="checkbox" checked={v.active} onChange={(e) => set({ active: (e.target as HTMLInputElement).checked })} /><span>Link is on <span class="muted">· when off, visitors land on the order page without a discount</span></span></label>}
    <details><summary class="muted" style={{ cursor: "pointer", fontWeight: 500 }}>Campaign tracking (UTM)</summary>
      <div class="grid3" style={{ marginTop: 12 }}>
        <Field label="Source" id="u1"><input id="u1" class="input" placeholder="partner" value={v.utm_source} onInput={(e) => set({ utm_source: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Medium" id="u2"><input id="u2" class="input" placeholder="qr" value={v.utm_medium} onInput={(e) => set({ utm_medium: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Campaign" id="u3"><input id="u3" class="input" placeholder={v.slug || "link name"} value={v.utm_campaign} onInput={(e) => set({ utm_campaign: (e.target as HTMLInputElement).value })} /></Field>
      </div></details>
    <div class="preview-box"><span class="muted">Buyers who open</span><b class="mono">{s.siteUrl.replace(/^https:\/\//, "")}/p/{v.slug || "…"}</b>
      <span>{v.destination === "checkout" ? "go straight to Shopify checkout" : v.destination === "home" ? "land on the homepage" : "land on the order page"}{
        v.codeMode === "new" && v.value ? ` with ${offer(v.kind, v.value)} (code ${v.code || "…"}) applied.` : v.codeMode === "existing" && chosen ? ` with ${offer(chosen.kind, chosen.value)} (code ${chosen.code}) applied.` : " without a discount."}</span></div>
  </Drawer>;
}

export function Destination({ value, onChange }: { value: string; onChange: (v: any) => void }) {
  const { boot } = useApp();
  return <div class="stack" style={{ gap: 8 }}>
    {[["order", "Order page", "Recommended. Shows the product, the partner's discount and the two safety questions (aspartame / PKU), then checkout."],
      ["checkout", "Straight to checkout", "Fastest. Opens Shopify checkout with the two-pack in the cart and the code applied, but skips the safety questions."]].map(([k, t, d]) =>
      <label class="check" key={k} style={{ padding: "12px 14px", border: `1px solid ${value === k ? "var(--tide-400)" : "var(--line)"}`, borderRadius: 12, background: value === k ? "var(--tide-50)" : "#fff" }}>
        <input type="radio" name="dest" checked={value === k} onChange={() => onChange(k)} /><span><b style={{ fontWeight: 600 }}>{t}</b><br /><span class="muted" style={{ fontSize: 13 }}>{d}</span></span></label>)}
    {value === "checkout" && !boot.shop.open && <p class="note"><Icon n="info" />Checkout isn't open on the site yet, so these links use the order page until it opens.</p>}
  </div>;
}

export { A };
