import { useEffect, useState } from "preact/hooks";
import { ApiError, api, ago } from "../api";
import { Avatar, Badge, Btn, Drawer, Field, Icon, Seg, toast, useApp } from "../ui";
import { SyncButton } from "./dashboard";

export function SettingsPage() {
  const { me, boot } = useApp();
  return <>
    <div class="page-head"><div><h1>Settings</h1><p>Shopify connection, defaults for new partners, and who can sign in.</p></div>
      <div class="actions"><Btn kind="ghost" icon="logout" onClick={useApp().signOut}>Sign out</Btn></div></div>
    <div class="cols">
      <div class="cards">
        <ShopifyCard />
        {me.role === "owner" && <Defaults />}
        {me.role === "owner" && <People />}
      </div>
      <div class="cards">
        <Account />
        <section class="card"><div class="card-h"><h2>Checkout on the site</h2></div><div class="card-b"><dl class="kv">
          <dt>Checkout</dt><dd>{boot.shop.open ? <Badge kind="ok">Open</Badge> : <Badge kind="warn">Closed ("opens soon")</Badge>}</dd>
          <dt>Store</dt><dd class="mono">{boot.shop.domain}</dd>
          <dt>Product</dt><dd>Two-pack, ${boot.shop.price}</dd>
        </dl><p class="note" style={{ marginTop: 12 }}><Icon n="info" />Set in site/shop.json. While checkout is closed, every link opens the order page.</p></div></section>
      </div>
    </div>
  </>;
}

function ShopifyCard() {
  const { boot } = useApp();
  const ok = boot.shopify.configured;
  return <section class="card">
    <div class="card-h"><div><h2>Shopify</h2><p>Creates discount codes and reads the orders that use them.</p></div>{ok ? <Badge kind="ok">Connected</Badge> : <Badge kind="warn">Not connected</Badge>}</div>
    <div class="card-b stack">
      {ok ? <><dl class="kv"><dt>Store</dt><dd class="mono">{boot.shopify.shop}</dd><dt>Access</dt><dd>{boot.shopify.method === "token" ? "Admin API token" : "Dev Dashboard app (renews every 24 h)"}</dd>
        <dt>Last sync</dt><dd>{ago(boot.lastSync?.at)}{boot.lastSync ? ` · ${boot.lastSync.matched} partner orders in the last batch` : ""}</dd></dl>
        <div><SyncButton /></div></>
      : <>
        <p style={{ margin: 0 }}>The store owner (the client) sets this up once, in about 10 minutes. Since January 2026 Shopify apps for a single store are made in the Dev Dashboard:</p>
        <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
          <li>Sign in to the <b>Dev Dashboard</b> (dev.shopify.com/dashboard) with the Shopify account that owns the Aquoral store, so the app and the store are in the same organization.</li>
          <li>Choose <b>Create app → Start from Dev Dashboard</b> and name it <b>Aquoral partner portal</b>.</li>
          <li>On its <b>Versions</b> page, add the Admin API scopes <span class="mono">write_discounts</span>, <span class="mono">read_discounts</span> and <span class="mono">read_orders</span>, leave the redirect URLs empty, then select <b>Release</b>.</li>
          <li>Select <b>Install app</b> and install it on the Aquoral store.</li>
          <li>From the app's <b>Settings</b>, copy the <b>Client ID</b> and <b>Client secret</b> into Netlify (project aquoral-canada → Environment variables) as <span class="mono">SHOPIFY_CLIENT_ID</span> and <span class="mono">SHOPIFY_CLIENT_SECRET</span>, plus <span class="mono">SHOPIFY_STORE_DOMAIN</span> = <span class="mono">k5xnbn-6y.myshopify.com</span>. Mark the secret as secret.</li>
          <li>Redeploy the site. Codes made before then are sent to Shopify on the first sync.</li>
        </ol>
        <p class="note"><Icon n="shield" />Never paste the secret in email or chat. Only Netlify needs it.</p>
      </>}
    </div>
  </section>;
}

function Defaults() {
  const { boot, reloadBoot } = useApp();
  const [v, setV] = useState<any>({ ...boot.settings, discountValue: String(boot.settings.discountValue), commissionRate: boot.settings.commissionRate ?? "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErrs({});
    try { await api("settings", { method: "PUT", body: { ...v, discountValue: Number(v.discountValue), commissionRate: v.commissionRate === "" ? null : Number(v.commissionRate) } }); await reloadBoot(); toast("Defaults saved"); }
    catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  return <section class="card"><div class="card-h"><div><h2>Defaults for new partners</h2><p>Pre-filled in the New partner form. You can change them per partner.</p></div></div>
    <div class="card-b stack">
      <div class="grid2">
        <Field label="Discount type" id="dk"><Seg label="Discount type" value={v.discountKind} options={[["percent", "Percent off"], ["amount", "Dollars off"]]} onChange={(discountKind) => setV({ ...v, discountKind })} /></Field>
        <Field label="Discount" id="dv" error={errs.discountValue}><div class="input-group">{v.discountKind === "amount" && <span class="addon">$</span>}<input id="dv" class="input num" value={v.discountValue} onInput={(e) => setV({ ...v, discountValue: (e.target as HTMLInputElement).value })} />{v.discountKind === "percent" && <span class="addon end">%</span>}</div></Field>
        <Field label="Commission" id="dc" error={errs.commissionRate} hint="Leave empty for none"><div class="input-group"><input id="dc" class="input num" placeholder="None" value={v.commissionRate} onInput={(e) => setV({ ...v, commissionRate: (e.target as HTMLInputElement).value })} /><span class="addon end">%</span></div></Field>
        <Field label="Links open" id="dd"><select id="dd" class="input" value={v.destination} onChange={(e) => setV({ ...v, destination: (e.target as HTMLSelectElement).value })}><option value="order">Order page (recommended)</option><option value="checkout">Straight to checkout</option></select></Field>
      </div>
      <label class="check"><input type="checkbox" checked={v.oncePerCustomer} onChange={(e) => setV({ ...v, oncePerCustomer: (e.target as HTMLInputElement).checked })} /><span>Codes work once per customer</span></label>
      <Field label="Short links live at" id="su" error={errs.siteUrl} hint="Printed in QR codes. Change only if the site moves."><input id="su" class="input mono" value={v.siteUrl} onInput={(e) => setV({ ...v, siteUrl: (e.target as HTMLInputElement).value })} /></Field>
      <div><Btn kind="primary" busy={busy} onClick={save}>Save defaults</Btn></div>
    </div></section>;
}

function People() {
  const { me } = useApp();
  const [users, setUsers] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const load = () => api("users").then((r) => setUsers(r.users)).catch(() => null);
  useEffect(() => { load(); }, []);
  const update = async (u: any, body: any) => { try { await api(`users/${u.id}`, { method: "PATCH", body }); toast("Saved"); load(); } catch (e) { toast((e as Error).message, true); } };
  return <section class="card"><div class="card-h"><div><h2>People</h2><p>Owners manage people and settings. Admins manage partners. Viewers can only look.</p></div><Btn kind="sm" icon="plus" onClick={() => setAdding(true)}>Add person</Btn></div>
    <div class="card-b"><div class="list">{users.map((u) => <div class="list-item" key={u.id} style={{ alignItems: "center" }}>
      <Avatar name={u.name || u.email} /><div style={{ flex: 1, minWidth: 0 }}><p><b>{u.name}</b> {u.disabled && <Badge kind="bad">No access</Badge>}</p><time>{u.email} · last sign-in {ago(u.last_login_at)}</time></div>
      {u.id === me.id ? <Badge kind="tide" plain>You · {u.role}</Badge> : <>
        <select class="input" style={{ width: "auto", minHeight: 34 }} aria-label={`Role for ${u.email}`} value={u.role} onChange={(e) => update(u, { role: (e.target as HTMLSelectElement).value })}>
          <option value="owner">Owner</option><option value="admin">Admin</option><option value="viewer">Viewer</option></select>
        <Btn kind="sm ghost" onClick={() => update(u, { disabled: !u.disabled })}>{u.disabled ? "Restore" : "Remove"}</Btn></>}
    </div>)}</div></div>
    {adding && <AddPerson onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
  </section>;
}

function AddPerson({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ name: "", email: "", role: "admin", password: makePassword() });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErrs({});
    try { await api("users", { method: "POST", body: v }); toast(`${v.email} can now sign in`); onDone(); }
    catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(false); }
  };
  return <Drawer title="Add a person" sub="Share the temporary password with them privately (not by email). They can change it in Settings." onClose={onClose}
    footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" busy={busy} onClick={save}>Give access</Btn></>}>
    <Field label="Name" id="un"><input id="un" class="input" value={v.name} onInput={(e) => setV({ ...v, name: (e.target as HTMLInputElement).value })} /></Field>
    <Field label="Email" id="ue" error={errs.email}><input id="ue" class="input" type="email" value={v.email} onInput={(e) => setV({ ...v, email: (e.target as HTMLInputElement).value })} /></Field>
    <Field label="Role" id="ur"><Seg label="Role" value={v.role} options={[["admin", "Admin"], ["viewer", "Viewer"], ["owner", "Owner"]]} onChange={(role) => setV({ ...v, role })} /></Field>
    <Field label="Temporary password" id="up" error={errs.password}><div class="input-group"><input id="up" class="input mono" value={v.password} onInput={(e) => setV({ ...v, password: (e.target as HTMLInputElement).value })} />
      <button class="btn ghost" type="button" style={{ borderRadius: 0 }} onClick={() => setV({ ...v, password: makePassword() })}><Icon n="refresh" /></button></div></Field>
  </Drawer>;
}

function Account() {
  const { me } = useApp();
  const [name, setName] = useState(me.name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const saveName = async () => { setBusy("n"); try { await api("auth/me", { method: "PATCH", body: { name } }); toast("Name saved"); } catch (e) { toast((e as Error).message, true); } finally { setBusy(null); } };
  const savePw = async () => {
    setBusy("p"); setErrs({});
    try { await api("auth/password", { method: "POST", body: pw }); setPw({ current: "", next: "" }); toast("Password changed. Other devices were signed out."); }
    catch (e) { if (e instanceof ApiError && e.field) setErrs({ [e.field]: e.message }); else toast((e as Error).message, true); }
    finally { setBusy(null); }
  };
  return <section class="card"><div class="card-h"><div><h2>Your account</h2><p>{me.email}</p></div></div><div class="card-b stack">
    <Field label="Your name" id="an"><div class="input-group"><input id="an" class="input" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /><button class="btn ghost" type="button" style={{ borderRadius: 0 }} aria-busy={busy === "n" ? "true" : undefined} onClick={saveName}>Save</button></div></Field>
    <div class="section-t">Change password</div>
    <Field label="Current password" id="ac" error={errs.current}><input id="ac" class="input" type="password" autocomplete="current-password" value={pw.current} onInput={(e) => setPw({ ...pw, current: (e.target as HTMLInputElement).value })} /></Field>
    <Field label="New password" id="anp" error={errs.next} hint="At least 12 characters"><input id="anp" class="input" type="password" autocomplete="new-password" value={pw.next} onInput={(e) => setPw({ ...pw, next: (e.target as HTMLInputElement).value })} /></Field>
    <div><Btn busy={busy === "p"} disabled={!pw.current || !pw.next} onClick={savePw}>Change password</Btn></div>
  </div></section>;
}

function makePassword() {
  const words = "tide orchid spray canister relief maple harbour prairie aurora lagoon pearl breeze".split(" ");
  const r = crypto.getRandomValues(new Uint32Array(4));
  return `${words[r[0] % words.length]}-${words[r[1] % words.length]}-${words[r[2] % words.length]}-${(r[3] % 900) + 100}`;
}
