import { useEffect, useState } from "preact/hooks";
import { api, int, money } from "../api";
import { Empty, Icon, RANGES, Seg, Spinner, useApp, useLoad, useRange } from "../ui";
import { OrdersTable } from "./partners";
import { ShopifyBanner, SyncButton } from "./dashboard";

export function Orders() {
  const { boot } = useApp();
  const [days, setDays] = useRange();
  const [partner, setPartner] = useState(() => new URLSearchParams(location.search).get("partner") || "");
  const [partners, setPartners] = useState<any[]>([]);
  useEffect(() => { api("partners?days=0").then((r) => setPartners(r.partners)).catch(() => null); }, []);
  const { data, reload } = useLoad(() => api(`orders?days=${days}${partner ? `&partner=${partner}` : ""}`), [days, partner]);
  const rows = data?.orders || [];
  const [shown, setShown] = useState(25);
  useEffect(() => setShown(25), [days, partner]);
  const live = rows.filter((o: any) => !o.test && !o.cancelled);
  const sum = (k: string) => live.reduce((s: number, o: any) => s + Number(o[k] || 0), 0);
  return <>
    <div class="page-head">
      <div><h1>Orders</h1><p>Shopify orders that used a partner or campaign code. Updated every hour, or now with Sync.</p></div>
      <div class="actions"><SyncButton onDone={reload} />
        <a class="btn" href={`/api/admin/export/orders.csv?days=${days}`} download><Icon n="download" />Export for payouts</a></div>
    </div>
    <ShopifyBanner />
    <div class="actions" style={{ marginBottom: 14, justifyContent: "space-between" }}>
      <Seg label="Date range" value={days} options={RANGES} onChange={setDays} />
      <select class="input" style={{ width: "auto", minWidth: 220 }} aria-label="Partner" value={partner} onChange={(e) => setPartner((e.target as HTMLSelectElement).value)}>
        <option value="">All partners</option>{partners.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}</select>
    </div>
    {data && rows.length > 0 && <div class="stats">
      <div class="card stat"><div class="label">Orders</div><div class="value num">{int(live.length)}</div></div>
      <div class="card stat"><div class="label">Order totals</div><div class="value num">{money(sum("total"))}</div></div>
      <div class="card stat"><div class="label">Discounts given</div><div class="value num">{money(sum("discount"))}</div></div>
      <div class="card stat"><div class="label">Average order</div><div class="value num">{money(live.length ? sum("total") / live.length : 0, true)}</div></div>
    </div>}
    <section class="card"><div class="card-b">{!data ? <Spinner /> : rows.length ? <>
      <OrdersTable rows={rows.slice(0, shown)} partner />
      {rows.length > shown && <div class="more-row"><span class="muted">Showing {shown} of {rows.length}</span><button type="button" class="btn sm" onClick={() => setShown(shown + 25)}>Show 25 more</button></div>}
      {shown >= rows.length && data.more && <p class="muted">Showing the latest 100. Export the CSV for everything.</p>}</>
      : <Empty icon="receipt" title="No orders in this period">{boot.shopify.configured ? "When a buyer uses a partner code at checkout, the order shows here." : "Orders appear once Shopify is connected and checkout is open."}</Empty>}</div></section>
  </>;
}
