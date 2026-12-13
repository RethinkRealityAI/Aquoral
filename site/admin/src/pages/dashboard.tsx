import { useState } from "preact/hooks";
import { api, ago, int, money, pct } from "../api";
import { A, BarChart, Btn, Delta, Empty, Icon, RANGES, Seg, Spinner, canEdit, navigate, toast, useApp, useLoad, useRange } from "../ui";
import { NewPartner } from "./partners";
import { LinkDrawer } from "./shared";

const ACTIONS: Record<string, string> = {
  "partner.created": "added partner", "partner.updated": "updated", "partner.paused": "paused partner", "partner.archived": "archived partner",
  "partner.active": "reactivated partner", "code.created": "created code", "code.replaced": "replaced a code with", "code.updated": "updated code", "code.paused": "paused code",
  "code.resumed": "resumed code", "link.created": "created link", "link.updated": "updated link", "link.deleted": "deleted link",
  "shopify.sync": "synced Shopify", "settings.updated": "changed settings", "user.added": "gave access to", "user.disabled": "removed access for",
  "user.signin": "signed in", "owner.created": "set up the portal", "user.password": "changed their password", "user.updated": "changed the role of",
};

export function SyncButton({ onDone }: { onDone?: () => void }) {
  const { boot, reloadBoot, me } = useApp();
  const [busy, setBusy] = useState(false);
  if (!canEdit(me)) return null;
  return <Btn icon="refresh" busy={busy} disabled={!boot.shopify.configured} title={boot.shopify.configured ? "Pull new orders from Shopify" : "Connect Shopify first"}
    onClick={async () => {
      setBusy(true);
      try {
        const r = await api("sync", { method: "POST", body: {} });
        toast(`Synced: ${r.orders?.matched ?? 0} partner orders found`);
        await reloadBoot(); onDone?.();
      } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
    }}>Sync now</Btn>;
}

export function ShopifyBanner() {
  const { boot } = useApp();
  if (boot.shopify.configured) return null;
  return <div class="banner"><Icon n="store" /><div><b>Shopify isn't connected yet</b>
    <p>You can add partners, links and posters now. Their discount codes go to Shopify automatically once the store owner sets up the app.</p></div>
    <div class="actions"><A href="/admin/settings" class="btn sm">How to connect</A></div></div>;
}

export function Dashboard() {
  const { me, boot } = useApp();
  const [days, setDays] = useRange();
  const [metric, setMetric] = useState<"scans" | "orders" | "revenue">("scans");
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(false);
  const [allActivity, setAllActivity] = useState(false);
  const { data, loading, error, reload } = useLoad(() => api(`overview?days=${days}`), [days]);
  if (!data) return error ? <div class="banner"><Icon n="alert" /><div><b>Couldn't load the overview</b><p>{error}</p></div></div> : <Spinner />;
  const t = data.totals, p = data.previous;
  const conv = t.visitors ? (t.orders / t.visitors) * 100 : 0;
  const pconv = p && p.visitors ? (p.orders / p.visitors) * 100 : p ? 0 : null;
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = (me.name || "").split(/[\s@.]/)[0];
  const maxRev = Math.max(1, ...data.partners.map((x: any) => (metric === "scans" ? x.scans : x.revenue)));
  const empty = data.counts.partners === 0;
  // Repeated syncs in a row say the same thing: keep the newest.
  const activity = data.activity.filter((a: any, i: number) => !(i > 0 && a.action === "shopify.sync" && data.activity[i - 1].action === "shopify.sync"));
  return <>
    <div class="page-head">
      <div><h1>{hello}{first ? `, ${first[0].toUpperCase()}${first.slice(1)}` : ""}</h1>
        <p>{empty ? "Set up your first distribution partner to start tracking scans and sales." : `${int(data.counts.partners)} active ${data.counts.partners === 1 ? "partner" : "partners"} · ${int(data.counts.links)} live ${data.counts.links === 1 ? "link" : "links"} · ${boot.lastSync?.at ? `last Shopify sync ${ago(boot.lastSync.at)}` : "not synced with Shopify yet"}`}</p></div>
      <div class="actions"><Seg label="Date range" value={days} options={RANGES} onChange={setDays} /><SyncButton onDone={reload} />
        {canEdit(me) && <Btn kind="accent" icon="plus" onClick={() => setAdding(true)}>New partner</Btn>}</div>
    </div>
    <ShopifyBanner />
    {canEdit(me) && !empty && <nav class="quick" aria-label="Quick actions">
      <button type="button" class="quick-a" onClick={() => setLinking(true)}><i><Icon n="link" /></i><span><b>New link</b><small>Short link and QR for a campaign</small></span></button>
      <A href="/admin/studio" class="quick-a"><i><Icon n="printer" /></i><span><b>New poster</b><small>Print-ready QR poster</small></span></A>
      <A href="/admin/test" class="quick-a"><i><Icon n="cart" /></i><span><b>Test checkout</b><small>See what a buyer sees</small></span></A>
      <a class="quick-a" href={`/api/admin/export/orders.csv?days=${days}`} download><i><Icon n="download" /></i><span><b>Export orders</b><small>CSV for this period</small></span></a>
    </nav>}
    {data.counts.unsynced > 0 && boot.shopify.configured && <div class="banner"><Icon n="alert" /><div><b>{data.counts.unsynced} code{data.counts.unsynced > 1 ? "s are" : " is"} not in Shopify yet</b><p>Open Links & codes to see why, or press Sync now to try again.</p></div></div>}

    <div class="stats">
      <div class="card stat hero"><div class="label"><i><Icon n="dollar" /></i>Partner sales</div><div class="value num">{money(t.revenue)}</div>
        <div class="sub"><Delta cur={t.revenue} prev={p?.revenue} />{money(t.discount)} in discounts</div></div>
      <div class="card stat"><div class="label"><i><Icon n="cart" /></i>Orders</div><div class="value num">{int(t.orders)}</div>
        <div class="sub"><Delta cur={t.orders} prev={p?.orders} />with a partner code</div></div>
      <div class="card stat"><div class="label"><i><Icon n="scan" /></i>Scans and clicks</div><div class="value num">{int(t.scans)}</div>
        <div class="sub"><Delta cur={t.scans} prev={p?.scans} />{int(t.qr_scans)} from QR codes</div></div>
      <div class="card stat"><div class="label"><i><Icon n="trend" /></i>Conversion</div><div class="value num">{pct(conv)}</div>
        <div class="sub"><Delta cur={conv} prev={pconv} />{int(t.visitors)} unique visitors</div></div>
    </div>

    <div class="cols">
      <div class="cards">
        <section class="card">
          <div class="card-h"><div><h2>Daily {metric === "revenue" ? "sales" : metric}</h2><p>{days ? `Last ${days} days` : "Last 90 days"}, Toronto time</p></div>
            <Seg label="Measure" value={metric} options={[["scans", "Scans"], ["orders", "Orders"], ["revenue", "Sales"]]} onChange={setMetric} /></div>
          <div class="card-b"><BarChart data={data.series} loading={loading} label={metric}
            value={(d: any) => d[metric]} format={metric === "revenue" ? (n) => money(n) : (n) => int(n)} /></div>
        </section>
        <section class="card">
          <div class="card-h"><div><h2>Latest partner orders</h2><p>Orders paid with a partner or campaign code</p></div><A href="/admin/orders" class="btn sm ghost">All orders <Icon n="chevR" /></A></div>
          <div class="card-b">{data.recent.length ? <div class="list">{data.recent.slice(0, 5).map((o: any) =>
            <div class="list-item" key={o.shopify_id}><span class="ic"><Icon n="receipt" /></span>
              <div style={{ flex: 1, minWidth: 0 }}><p><b>{o.name}</b> · {o.partner_name || "Campaign"} <span class="code-chip" style={{ marginLeft: 4 }}>{o.code}</span></p><time>{ago(o.ordered_at)}{o.province ? ` · ${o.province}` : ""}</time></div>
              <b class="num">{money(o.total, true)}</b></div>)}</div>
            : <Empty icon="receipt" title="No partner orders yet">{boot.shopify.configured ? "Orders that use a partner code appear here within the hour." : "Orders appear here once Shopify is connected and checkout is open."}</Empty>}</div>
        </section>
      </div>
      <div class="cards">
        <section class="card">
          <div class="card-h"><div><h2>Top partners</h2><p>By {metric === "scans" ? "scans" : "sales"}</p></div><A href="/admin/partners" class="btn sm ghost">All <Icon n="chevR" /></A></div>
          <div class="card-b">{data.partners.length ? <div class="bar-list">{data.partners.map((x: any) => {
            const v = metric === "scans" ? x.scans : x.revenue;
            return <A href={`/admin/partners/${x.id}`} class="bar-row" key={x.id}><b>{x.name}</b><span class="num muted">{metric === "scans" ? int(v) : money(v)}</span>
              <span class="track"><span class="fill" style={{ width: `${Math.max(2, (v / maxRev) * 100)}%` }} /></span></A>;
          })}</div> : <Empty icon="users" title="No partners yet" action={canEdit(me) && <Btn kind="primary" icon="plus" onClick={() => setAdding(true)}>Add a partner</Btn>}>Each partner gets a code, a link and a QR poster.</Empty>}</div>
        </section>
        <section class="card">
          <div class="card-h"><h2>Activity</h2></div>
          <div class="card-b">{activity.length ? <div class="list compact">{activity.slice(0, allActivity ? 20 : 5).map((a: any, i: number) =>
            <div class="list-item" key={i}><span class="ic"><Icon n={a.action.startsWith("partner") ? "users" : a.action.startsWith("code") ? "tag" : a.action.startsWith("link") ? "link" : a.action.startsWith("shopify") ? "refresh" : "user"} /></span>
              <div><p><b>{a.user_name || a.user_email || "System"}</b> {ACTIONS[a.action] || a.action} {a.subject && <b>{a.subject}</b>}</p><time>{ago(a.created_at)}</time></div></div>)}</div>
            : <p class="muted" style={{ margin: 0 }}>Nothing yet.</p>}
            {activity.length > 5 && <button type="button" class="btn sm ghost" style={{ marginTop: 8 }} onClick={() => setAllActivity(!allActivity)}>{allActivity ? "Show less" : "Show more"}</button>}</div>
        </section>
      </div>
    </div>
    {adding && <NewPartner onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); reload(); if (id) navigate(`/admin/partners/${id}`); }} />}
    {linking && <LinkDrawer onClose={() => setLinking(false)} onDone={() => { setLinking(false); reload(); navigate("/admin/links"); }} />}
  </>;
}
