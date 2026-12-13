import { useEffect, useMemo, useState } from "preact/hooks";
import { ApiError, api, ago, day, int, money, offer, pct } from "../api";
import { A, Avatar, Badge, BarChart, Btn, CodeChip, Drawer, Empty, Field, Icon, RANGES, Seg, Spinner, canEdit, navigate, toast, useApp, useLoad, useRange } from "../ui";
import { CodeFields, Destination, EditCode, LinkCard, LinkDrawer, codePayload, codeStatus } from "./shared";
import { ShopifyBanner } from "./dashboard";

export const KIND_LABEL: Record<string, string> = { pharmacy: "Pharmacy", clinic: "Clinic", dental: "Dental office", distributor: "Distributor", retailer: "Retailer", other: "Other" };
const STATUS: Record<string, [string, string]> = { active: ["ok", "Active"], paused: ["warn", "Paused"], archived: ["", "Archived"] };

export function Partners() {
  const { me } = useApp();
  const [days, setDays] = useRange();
  const [qy, setQ] = useState("");
  const [show, setShow] = useState<"active" | "all">("active");
  const [adding, setAdding] = useState(false);
  const { data, loading, reload } = useLoad(() => api(`partners?days=${days}`), [days]);
  const list = useMemo(() => (data?.partners || []).filter((p: any) =>
    (show === "all" || p.status !== "archived") &&
    (!qy || `${p.name} ${p.city || ""} ${p.contact_name || ""} ${(p.codes || []).map((c: any) => c.code).join(" ")}`.toLowerCase().includes(qy.toLowerCase()))), [data, qy, show]);
  return <>
    <div class="page-head">
      <div><h1>Partners</h1><p>Pharmacies, clinics and distributors with their own code, link and QR poster.</p></div>
      <div class="actions">
        <div class="search"><Icon n="search" /><input class="input" type="search" placeholder="Search partners or codes" aria-label="Search partners" value={qy} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        {canEdit(me) && <Btn kind="accent" icon="plus" onClick={() => setAdding(true)}>New partner</Btn>}
      </div>
    </div>
    <ShopifyBanner />
    <div class="actions" style={{ marginBottom: 14, justifyContent: "space-between" }}>
      <Seg label="Date range" value={days} options={RANGES} onChange={setDays} />
      <div class="actions"><Seg label="Show" value={show} options={[["active", "Current"], ["all", "Include archived"]]} onChange={setShow} />
        <a class="btn sm" href={`/api/admin/export/partners.csv?days=${days}`} download><Icon n="download" />Export CSV</a></div>
    </div>
    <section class="card">{!data ? <Spinner /> : list.length ? <div class="table-wrap"><table class={`t stackable${loading ? " loading" : ""}`}>
      <thead><tr><th>Partner</th><th>Code</th><th class="r">Scans</th><th class="r">Orders</th><th class="r">Sales</th><th class="r">Conversion</th><th>Status</th></tr></thead>
      <tbody>{list.map((p: any) => <tr class="link" key={p.id} onClick={() => navigate(`/admin/partners/${p.id}`)}>
        <td class="full"><div class="who-cell"><Avatar name={p.name} /><div style={{ minWidth: 0 }}><A href={`/admin/partners/${p.id}`} style={{ color: "inherit", textDecoration: "none", fontWeight: 600 }}>{p.name}</A>
          <span class="sub muted" style={{ display: "block", fontSize: 12.5 }}>{KIND_LABEL[p.kind] || p.kind}{p.city ? ` · ${p.city}` : ""}{p.province ? `, ${p.province}` : ""}</span></div></div></td>
        <td class="hide-m">{(p.codes || []).slice(0, 2).map((c: any) => <span class="code-chip" style={{ marginRight: 6 }} key={c.code}>{c.code}</span>)}{!(p.codes || []).length && <span class="muted">None</span>}</td>
        <td class="r num" data-l="Scans">{int(p.scans)}</td>
        <td class="r num" data-l="Orders">{int(p.orders)}</td>
        <td class="r num" data-l="Sales"><b>{money(p.revenue)}</b></td>
        <td class="r num hide-m">{p.visitors ? pct((p.orders / p.visitors) * 100) : "–"}</td>
        <td class="hide-m"><Badge kind={STATUS[p.status]?.[0]}>{STATUS[p.status]?.[1]}</Badge></td>
      </tr>)}</tbody></table></div>
      : <Empty icon="users" title={qy ? "No partners match" : "Add your first partner"} action={!qy && canEdit(me) && <Btn kind="primary" icon="plus" onClick={() => setAdding(true)}>New partner</Btn>}>
        {qy ? "Try another name, city or code." : "It takes a minute: name, discount, and you get a code, a short link and a QR poster."}</Empty>}
    </section>
    {adding && <NewPartner onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); reload(); if (id) navigate(`/admin/partners/${id}`); }} />}
  </>;
}

/* ---------------- New partner (one step: partner + code + link) ---------------- */
export function NewPartner({ onClose, onDone }: { onClose: () => void; onDone: (id?: string) => void }) {
  const { boot } = useApp();
  const s = boot.settings;
  const [v, setV] = useState<any>({
    name: "", kind: "pharmacy", contact_name: "", email: "", phone: "", city: "", province: "", notes: "",
    commission_rate: s.commissionRate ?? "", withCode: true, kind_: s.discountKind,
    kind2: s.discountKind, value: String(s.discountValue), code: "", once_per_customer: s.oncePerCustomer, usage_limit: "", ends_at: "",
    slug: "", destination: s.destination,
  });
  const set = (p: any) => setV((o: any) => ({ ...o, ...p }));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!v.name.trim()) return;
    const t = setTimeout(() => api(`suggest?name=${encodeURIComponent(v.name)}&value=${Number(v.value) || 10}`).then((r) =>
      setV((o: any) => ({ ...o, slug: o.slugTouched ? o.slug : r.slug, code: o.codeTouched ? o.code : r.code }))).catch(() => null), 300);
    return () => clearTimeout(t);
  }, [v.name, v.value]);
  const codeV = { kind: v.kind2, value: v.value, code: v.code, once_per_customer: v.once_per_customer, usage_limit: v.usage_limit, ends_at: v.ends_at };
  const save = async () => {
    setBusy(true); setErrs({});
    try {
      const r = await api("partners", { method: "POST", body: {
        name: v.name, kind: v.kind, contact_name: v.contact_name, email: v.email, phone: v.phone, city: v.city, province: v.province, notes: v.notes,
        commission_rate: v.commission_rate === "" ? null : Number(v.commission_rate),
        code: v.withCode ? codePayload(codeV) : null,
        link: { slug: v.slug, destination: v.destination },
      } });
      toast(r.sync && !r.sync.ok && !/not connected/.test(r.sync.error || "") ? `Partner added. Shopify: ${r.sync.error}` : `${v.name} is ready${r.code ? ` with code ${r.code}` : ""}`, !!(r.sync && !r.sync.ok && !/not connected/.test(r.sync.error || "")));
      onDone(r.id);
    } catch (e) {
      if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true);
    } finally { setBusy(false); }
  };
  const host = s.siteUrl.replace(/^https:\/\//, "");
  return <Drawer title="New partner" sub="Creates their discount code in Shopify, a short link and a QR code in one step." onClose={onClose}
    footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="accent" busy={busy} disabled={!v.name.trim()} onClick={save}>Create partner</Btn></>}>
    <Field label="Partner name" id="pn" error={errs.name}><input id="pn" class="input" placeholder="e.g. Pharma Plus Ottawa" value={v.name} aria-invalid={!!errs.name} onInput={(e) => set({ name: (e.target as HTMLInputElement).value })} /></Field>
    <div class="grid2">
      <Field label="Type" id="pk"><select id="pk" class="input" value={v.kind} onChange={(e) => set({ kind: (e.target as HTMLSelectElement).value })}>
        {boot.kinds.map((k) => <option value={k} key={k}>{KIND_LABEL[k] || k}</option>)}</select></Field>
      <Field label="Contact person" id="pc"><input id="pc" class="input" autocomplete="off" value={v.contact_name} onInput={(e) => set({ contact_name: (e.target as HTMLInputElement).value })} /></Field>
      <Field label="Email" id="pe" error={errs.email}><input id="pe" class="input" type="email" autocomplete="off" value={v.email} onInput={(e) => set({ email: (e.target as HTMLInputElement).value })} /></Field>
      <Field label="Phone" id="pp"><input id="pp" class="input" type="tel" autocomplete="off" value={v.phone} onInput={(e) => set({ phone: (e.target as HTMLInputElement).value })} /></Field>
      <Field label="City" id="pci"><input id="pci" class="input" value={v.city} onInput={(e) => set({ city: (e.target as HTMLInputElement).value })} /></Field>
      <Field label="Province" id="ppr" error={errs.province}><select id="ppr" class="input" value={v.province} onChange={(e) => set({ province: (e.target as HTMLSelectElement).value })}>
        <option value="">Choose</option>{boot.provinces.map((p) => <option value={p} key={p}>{p}</option>)}</select></Field>
    </div>

    <div class="section-t">Discount for their customers</div>
    <label class="check"><input type="checkbox" checked={v.withCode} onChange={(e) => set({ withCode: (e.target as HTMLInputElement).checked })} /><span>Give this partner a discount code</span></label>
    {v.withCode && <CodeFields v={codeV} errs={errs} set={(p) => set({ ...p, ...(p.kind ? { kind2: p.kind } : {}), kind: v.kind })} />}

    <div class="section-t">Link and QR code</div>
    <Field label="Short link" id="psl" error={errs.slug} hint="Printed on posters. Pick something short and easy to type.">
      <div class="input-group"><span class="addon">{host}/p/</span><input id="psl" class="input mono" spellcheck={false} value={v.slug}
        onInput={(e) => set({ slug: (e.target as HTMLInputElement).value.toLowerCase().replace(/[^a-z0-9-]/g, "-"), slugTouched: true })} /></div></Field>
    <Destination value={v.destination} onChange={(destination) => set({ destination })} />

    <div class="section-t">Commission and notes</div>
    <div class="grid2">
      <Field label="Commission (optional)" id="pcr" error={errs.commission_rate} hint="Percent of their net sales, for the payout report">
        <div class="input-group"><input id="pcr" class="input num" inputMode="decimal" placeholder="None" value={v.commission_rate} onInput={(e) => set({ commission_rate: (e.target as HTMLInputElement).value })} /><span class="addon end">%</span></div></Field>
    </div>
    <Field label="Notes" id="pno"><textarea id="pno" class="input" placeholder="Agreement details, shelf location, anything useful" value={v.notes} onInput={(e) => set({ notes: (e.target as HTMLTextAreaElement).value })} /></Field>

    {v.name && <div class="preview-box"><span class="muted">Summary</span>
      <span><b>{v.name}</b> gets {v.withCode ? <>code <b class="mono">{v.code || "…"}</b> for <b>{offer(v.kind2, v.value || 0)}</b>{v.once_per_customer ? " (once per customer)" : ""}</> : "no discount"}, and
        the link <b class="mono">{host}/p/{v.slug || "…"}</b> that opens {v.destination === "checkout" ? "checkout" : "the order page"}{v.withCode ? " with it applied" : ""}.</span></div>}
  </Drawer>;
}

/* ---------------- Edit partner ---------------- */
function EditPartner({ p, onClose, onDone }: { p: any; onClose: () => void; onDone: () => void }) {
  const { boot } = useApp();
  const [v, setV] = useState({ name: p.name, kind: p.kind, contact_name: p.contact_name || "", email: p.email || "", phone: p.phone || "", city: p.city || "",
    province: p.province || "", notes: p.notes || "", commission_rate: p.commission_rate === null ? "" : String(Number(p.commission_rate)) });
  const set = (x: any) => setV({ ...v, ...x });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErrs({});
    try {
      await api(`partners/${p.id}`, { method: "PATCH", body: { ...v, commission_rate: v.commission_rate === "" ? null : Number(v.commission_rate) } });
      toast("Partner saved"); onDone();
    } catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  const inp = (k: keyof typeof v, label: string, type = "text") => <Field label={label} id={`e-${k}`} error={errs[k]}>
    <input id={`e-${k}`} class="input" type={type} value={v[k]} onInput={(e) => set({ [k]: (e.target as HTMLInputElement).value })} /></Field>;
  return <Drawer title={`Edit ${p.name}`} onClose={onClose} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" busy={busy} onClick={save}>Save</Btn></>}>
    {inp("name", "Partner name")}
    <div class="grid2">
      <Field label="Type" id="e-kind"><select id="e-kind" class="input" value={v.kind} onChange={(e) => set({ kind: (e.target as HTMLSelectElement).value })}>
        {boot.kinds.map((k) => <option value={k} key={k}>{KIND_LABEL[k] || k}</option>)}</select></Field>
      {inp("contact_name", "Contact person")}{inp("email", "Email", "email")}{inp("phone", "Phone", "tel")}{inp("city", "City")}
      <Field label="Province" id="e-prov" error={errs.province}><select id="e-prov" class="input" value={v.province} onChange={(e) => set({ province: (e.target as HTMLSelectElement).value })}>
        <option value="">Choose</option>{boot.provinces.map((x) => <option value={x} key={x}>{x}</option>)}</select></Field>
      <Field label="Commission" id="e-cr" error={errs.commission_rate}><div class="input-group"><input id="e-cr" class="input num" placeholder="None" value={v.commission_rate} onInput={(e) => set({ commission_rate: (e.target as HTMLInputElement).value })} /><span class="addon end">%</span></div></Field>
    </div>
    <Field label="Notes" id="e-notes"><textarea id="e-notes" class="input" value={v.notes} onInput={(e) => set({ notes: (e.target as HTMLTextAreaElement).value })} /></Field>
  </Drawer>;
}

/* ---------------- New code for an existing partner ---------------- */
function NewCode({ p, onClose, onDone }: { p: any; onClose: () => void; onDone: () => void }) {
  const { boot } = useApp();
  const s = boot.settings;
  const [v, setV] = useState<any>({ kind: s.discountKind, value: String(s.discountValue), code: "", once_per_customer: s.oncePerCustomer, usage_limit: "", ends_at: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => api(`suggest?name=${encodeURIComponent(p.name)}&value=${Number(v.value) || 10}`).then((r) => setV((o: any) => ({ ...o, code: o.codeTouched ? o.code : r.code }))).catch(() => null), 250);
    return () => clearTimeout(t);
  }, [v.value]);
  const save = async () => {
    setBusy(true); setErrs({});
    try { const r = await api("codes", { method: "POST", body: { ...codePayload(v), partner_id: p.id } }); toast(`Code ${r.code} created`); onDone(); }
    catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  return <Drawer title={`New code for ${p.name}`} sub="For a second offer, a season or a staff code. Attach it to a link to use it in a QR code." onClose={onClose}
    footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" busy={busy} onClick={save}>Create code</Btn></>}>
    <CodeFields v={v} set={(x) => setV({ ...v, ...x })} errs={errs} />
  </Drawer>;
}

/* ---------------- Partner page ---------------- */
export function PartnerPage({ id }: { id: string }) {
  const { me } = useApp();
  const [days, setDays] = useRange();
  const [metric, setMetric] = useState<"scans" | "orders" | "revenue">("scans");
  const [modal, setModal] = useState<null | { k: "edit" } | { k: "code"; c: any } | { k: "newcode" } | { k: "link"; l?: any }>(null);
  const { data, error, loading, reload } = useLoad(() => api(`partners/${id}?days=${days}`), [id, days]);
  if (error) return <Empty icon="alert" title="Partner not found" action={<A href="/admin/partners" class="btn">Back to partners</A>}>{error}</Empty>;
  if (!data) return <Spinner />;
  const p = data.partner;
  const commission = p.commission_rate !== null ? (Number(p.net) * Number(p.commission_rate)) / 100 : null;
  const setStatus = async (status: string) => {
    if (status !== "active" && !confirm(status === "archived" ? `Archive ${p.name}? Their codes and links stop working.` : `Pause ${p.name}? Their codes and links stop working until you resume them.`)) return;
    try { await api(`partners/${id}`, { method: "PATCH", body: { status } }); toast(status === "active" ? "Partner is active again. Resume their codes below." : `Partner ${status}`); reload(); }
    catch (e) { toast((e as Error).message, true); }
  };
  const close = () => setModal(null), done = () => { setModal(null); reload(); };
  return <>
    <A href="/admin/partners" class="crumb"><Icon n="chevL" />Partners</A>
    <div class="page-head">
      <div class="profile"><Avatar name={p.name} lg /><div><h1>{p.name}</h1>
        <div class="meta-row"><Badge kind={STATUS[p.status]?.[0]}>{STATUS[p.status]?.[1]}</Badge><span>{KIND_LABEL[p.kind] || p.kind}</span>
          {(p.city || p.province) && <span><Icon n="pin" />{[p.city, p.province].filter(Boolean).join(", ")}</span>}
          {p.contact_name && <span><Icon n="user" />{p.contact_name}</span>}
          {p.email && <span><Icon n="mail" /><a href={`mailto:${p.email}`}>{p.email}</a></span>}
          {p.phone && <span><Icon n="phone" /><a href={`tel:${p.phone}`}>{p.phone}</a></span>}</div></div></div>
      {canEdit(me) && <div class="actions">
        <Btn icon="edit" onClick={() => setModal({ k: "edit" })}>Edit</Btn>
        {p.status === "active" ? <Btn icon="pause" onClick={() => setStatus("paused")}>Pause</Btn> : <Btn icon="play" onClick={() => setStatus("active")}>Reactivate</Btn>}
        {p.status !== "archived" && <Btn kind="ghost" onClick={() => setStatus("archived")}>Archive</Btn>}
      </div>}
    </div>

    <div class="actions" style={{ marginBottom: 14 }}><Seg label="Date range" value={days} options={RANGES} onChange={setDays} /></div>
    <div class="stats">
      <div class="card stat hero"><div class="label"><i><Icon n="dollar" /></i>Sales</div><div class="value num">{money(p.revenue)}</div><div class="sub">{money(p.net)} net of discounts and tax</div></div>
      <div class="card stat"><div class="label"><i><Icon n="cart" /></i>Orders</div><div class="value num">{int(p.orders)}</div><div class="sub">{int(p.units)} two-packs</div></div>
      <div class="card stat"><div class="label"><i><Icon n="scan" /></i>Scans and clicks</div><div class="value num">{int(p.scans)}</div><div class="sub">{int(p.visitors)} unique · {p.visitors ? pct((p.orders / p.visitors) * 100) : "0%"} convert</div></div>
      <div class="card stat"><div class="label"><i><Icon n="percent" /></i>Commission</div><div class="value num">{commission === null ? "–" : money(commission, true)}</div><div class="sub">{p.commission_rate === null ? "No commission set" : `${Number(p.commission_rate)}% of net sales`}</div></div>
    </div>

    <div class="cols">
      <div class="cards">
        <section class="card">
          <div class="card-h"><div><h2>Links and QR codes</h2><p>Print the QR, share the link. Visits are counted for this partner.</p></div>
            {canEdit(me) && <Btn kind="sm" icon="plus" onClick={() => setModal({ k: "link" })}>Add link</Btn>}</div>
          <div class="card-b">{data.links.length ? data.links.map((l: any) => <LinkCard l={l} key={l.id} onEdit={() => setModal({ k: "link", l })} />)
            : <Empty icon="link" title="No link yet" action={canEdit(me) && <Btn kind="primary" icon="plus" onClick={() => setModal({ k: "link" })}>Add link</Btn>}>A link and QR code send buyers to the order page with this partner's code.</Empty>}</div>
        </section>
        <section class="card">
          <div class="card-h"><div><h2>Daily {metric === "revenue" ? "sales" : metric}</h2></div>
            <Seg label="Measure" value={metric} options={[["scans", "Scans"], ["orders", "Orders"], ["revenue", "Sales"]]} onChange={setMetric} /></div>
          <div class="card-b"><BarChart data={data.series} loading={loading} label={metric} value={(d: any) => d[metric]} format={metric === "revenue" ? (n) => money(n) : (n) => int(n)} /></div>
        </section>
        <section class="card">
          <div class="card-h"><div><h2>Latest orders</h2><p>With this partner's codes, in this period</p></div><A href={`/admin/orders?partner=${id}`} class="btn sm ghost">All orders <Icon n="chevR" /></A></div>
          <div class="card-b" style={{ paddingTop: 10 }}>{data.orders.length ? <OrdersTable rows={data.orders} />
            : <Empty icon="receipt" title="No orders yet">Orders that use this partner's code show up here within the hour.</Empty>}</div>
        </section>
      </div>
      <div class="cards">
        <section class="card">
          <div class="card-h"><div><h2>Discount codes</h2></div>{canEdit(me) && <Btn kind="sm" icon="plus" onClick={() => setModal({ k: "newcode" })}>New code</Btn>}</div>
          <div class="card-b"><div class="list">{data.codes.map((c: any) => <div class="list-item" key={c.id}>
            <span class="ic"><Icon n="tag" /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><CodeChip code={c.code} />{codeStatus(c)}</p>
              <p class="muted" style={{ marginTop: 6 }}>{offer(c.kind, c.value)}{c.once_per_customer ? " · once per customer" : ""}{c.usage_limit ? ` · limit ${int(c.usage_limit)}` : ""}{c.ends_at ? ` · ends ${day(c.ends_at)}` : ""}</p>
              <p class="muted">{int(c.orders)} orders{c.shopify_uses !== null && c.shopify_uses !== undefined ? ` · ${int(c.shopify_uses)} uses in Shopify` : ""}</p>
            </div>
            {canEdit(me) && <button class="icon-btn" type="button" aria-label={`Edit ${c.code}`} onClick={() => setModal({ k: "code", c })}><Icon n="edit" /></button>}
          </div>)}{!data.codes.length && <p class="muted" style={{ margin: 0 }}>No codes yet.</p>}</div></div>
        </section>
        <section class="card">
          <div class="card-h"><h2>Details</h2></div>
          <div class="card-b"><dl class="kv">
            <dt>Added</dt><dd>{day(p.created_at)}</dd>
            <dt>Commission</dt><dd>{p.commission_rate === null ? "None" : `${Number(p.commission_rate)}%`}</dd>
            <dt>Discount given</dt><dd>{money(p.discount, true)}</dd>
          </dl>{p.notes && <p style={{ whiteSpace: "pre-wrap", margin: "14px 0 0", fontSize: 14 }}>{p.notes}</p>}</div>
        </section>
      </div>
    </div>
    {modal?.k === "edit" && <EditPartner p={p} onClose={close} onDone={done} />}
    {modal?.k === "code" && <EditCode code={modal.c} onClose={close} onDone={done} />}
    {modal?.k === "newcode" && <NewCode p={p} onClose={close} onDone={done} />}
    {modal?.k === "link" && <LinkDrawer link={modal.l} partnerId={id} onClose={close} onDone={done} />}
  </>;
}

export function OrdersTable({ rows, partner }: { rows: any[]; partner?: boolean }) {
  return <div class="table-wrap"><table class="t stackable"><thead><tr><th>Order</th><th>Date</th>{partner && <th>Partner</th>}<th>Code</th><th class="r">Net</th><th class="r">Discount</th><th class="r">Total</th><th>Payment</th></tr></thead>
    <tbody>{rows.map((o) => <tr key={o.shopify_id}>
      <td class="name">{o.name}{o.test && <Badge kind="warn" plain> Test</Badge>}</td>
      <td class="muted" style={{ whiteSpace: "nowrap" }}>{ago(o.ordered_at)}{o.province ? ` · ${o.province}` : ""}</td>
      {partner && <td data-l="">{o.partner_name ? <A href={`/admin/partners/${o.partner_id}`}>{o.partner_name}</A> : <span class="muted">Campaign</span>}</td>}
      <td><span class="code-chip">{o.code}</span></td>
      <td class="r num hide-m">{money(o.subtotal, true)}</td>
      <td class="r num hide-m">{money(o.discount, true)}</td>
      <td class="r num" data-l=""><b>{money(o.total, true)}</b></td>
      <td>{o.cancelled ? <Badge kind="bad">Cancelled</Badge> : o.refunded > 0 ? <Badge kind="warn">Refunded {money(o.refunded, true)}</Badge> : <Badge kind={o.financial_status === "PAID" ? "ok" : ""}>{(o.financial_status || "").replace(/_/g, " ").toLowerCase() || "pending"}</Badge>}</td>
    </tr>)}</tbody></table></div>;
}
