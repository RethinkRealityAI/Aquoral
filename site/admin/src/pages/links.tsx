import { useMemo, useState } from "preact/hooks";
import { api, day, int, money, offer } from "../api";
import { A, Btn, CodeChip, Empty, Icon, RANGES, Seg, Spinner, canEdit, useApp, useLoad, useRange } from "../ui";
import { EditCode, LinkCard, LinkDrawer, codeStatus } from "./shared";
import { ShopifyBanner } from "./dashboard";

export function Links() {
  const { me } = useApp();
  const [days, setDays] = useRange();
  const [tab, setTab] = useState<"links" | "codes">("links");
  const [who, setWho] = useState<"all" | "partner" | "campaign">("all");
  const [modal, setModal] = useState<null | { k: "link"; l?: any } | { k: "code"; c: any }>(null);
  const links = useLoad(() => api(`links?days=${days}`), [days]);
  const codes = useLoad(() => api("codes"), []);
  const reload = () => { links.reload(); codes.reload(); };
  const shownLinks = useMemo(() => (links.data?.links || []).filter((l: any) => who === "all" || (who === "partner" ? !!l.partner_id : !l.partner_id)), [links.data, who]);
  const shownCodes = useMemo(() => (codes.data?.codes || []).filter((c: any) => who === "all" || (who === "partner" ? !!c.partner_id : !c.partner_id)), [codes.data, who]);
  return <>
    <div class="page-head">
      <div><h1>Links & codes</h1><p>Every short link, QR code and discount code, for partners and for your own campaigns.</p></div>
      {canEdit(me) && <div class="actions"><Btn kind="accent" icon="plus" onClick={() => setModal({ k: "link" })}>New link</Btn></div>}
    </div>
    <ShopifyBanner />
    <div class="actions" style={{ marginBottom: 14, justifyContent: "space-between" }}>
      <Seg label="View" value={tab} options={[["links", "Links and QR"], ["codes", "Discount codes"]]} onChange={setTab} />
      <div class="actions"><Seg label="Filter" value={who} options={[["all", "All"], ["partner", "Partners"], ["campaign", "Campaigns"]]} onChange={setWho} />
        {tab === "links" && <Seg label="Date range" value={days} options={RANGES} onChange={setDays} />}</div>
    </div>
    {tab === "links" ? <section class="card flat-m"><div class="card-b">
      {!links.data ? <Spinner /> : shownLinks.length ? <div class="links-grid">{shownLinks.map((l: any) =>
        <LinkCard l={l} partner key={l.id} onEdit={() => setModal({ k: "link", l })} />)}</div>
        : <Empty icon="link" title="No links here yet" action={canEdit(me) && <Btn kind="primary" icon="plus" onClick={() => setModal({ k: "link" })}>New link</Btn>}>
          Make a link for a trade show, a newsletter or a social post. It can carry its own discount code.</Empty>}
    </div></section>
    : <section class="card">{!codes.data ? <Spinner /> : shownCodes.length ? <div class="table-wrap"><table class="t stackable">
      <thead><tr><th>Code</th><th>Offer</th><th>For</th><th class="r">Orders</th><th class="r">Sales</th><th>Status</th><th /></tr></thead>
      <tbody>{shownCodes.map((c: any) => <tr key={c.id}>
        <td class="full"><CodeChip code={c.code} /></td>
        <td>{offer(c.kind, c.value)}<span class="sub">{c.once_per_customer ? "Once per customer" : "Reusable"}{c.ends_at ? ` · ends ${day(c.ends_at)}` : ""}</span></td>
        <td class="hide-m">{c.partner_name ? <A href={`/admin/partners/${c.partner_id}`}>{c.partner_name}</A> : <span class="muted">Campaign</span>}</td>
        <td class="r num" data-l="Orders">{int(c.orders)}</td>
        <td class="r num" data-l="Sales">{money(c.revenue)}</td>
        <td>{codeStatus(c)}{c.sync_error && <span class="sub" style={{ color: "var(--bad)", maxWidth: 260, whiteSpace: "normal" }}>{c.sync_error}</span>}</td>
        <td class="r">{canEdit(me) && <button class="icon-btn" type="button" aria-label={`Edit ${c.code}`} onClick={() => setModal({ k: "code", c })}><Icon n="edit" /></button>}</td>
      </tr>)}</tbody></table></div>
      : <Empty icon="tag" title="No codes yet">Codes are created with a partner, or with a new link.</Empty>}</section>}
    {modal?.k === "link" && <LinkDrawer link={modal.l} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
    {modal?.k === "code" && <EditCode code={modal.c} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
  </>;
}
