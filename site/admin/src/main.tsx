import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { api, ago, setUnauthorizedHandler } from "./api";
import { A, Avatar, Btn, Ctx, Field, Icon, Spinner, Toasts, navigate, toast, usePath, type Boot, type Me } from "./ui";
import { Dashboard } from "./pages/dashboard";
import { Partners, PartnerPage } from "./pages/partners";
import { Links } from "./pages/links";
import { Orders } from "./pages/orders";
import { Studio } from "./pages/studio";
import { Simulator } from "./pages/simulator";
import { SettingsPage } from "./pages/settings";

const NAV = [
  { href: "/admin/", label: "Overview", icon: "home", short: "Home" },
  { href: "/admin/partners", label: "Partners", icon: "users", short: "Partners" },
  { href: "/admin/links", label: "Links & codes", icon: "link", short: "Links" },
  { href: "/admin/studio", label: "QR posters", icon: "qr", short: "Posters" },
  { href: "/admin/orders", label: "Orders", icon: "receipt", short: "Orders" },
  { href: "/admin/test", label: "Test checkout", icon: "cart", short: "Test" },
  { href: "/admin/settings", label: "Settings", icon: "sliders", short: "Settings" },
];

function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [status, setStatus] = useState<{ needsOwner: boolean; ownerConfigured: boolean } | null>(null);
  const [boot, setBoot] = useState<Boot | null>(null);
  const loadBoot = async () => { setBoot(await api<Boot>("bootstrap")); };
  useEffect(() => {
    setUnauthorizedHandler(() => setMe(null));
    api("auth/status").then((s) => { setStatus(s); setMe(s.admin); }).catch(() => setMe(null));
  }, []);
  useEffect(() => { if (me) loadBoot().catch(() => toast("Could not load the portal settings", true)); }, [me?.id]);

  if (me === undefined) return <Spinner />;
  if (!me) return <Login status={status} onIn={(a) => setMe(a)} />;
  if (!boot) return <Spinner />;
  const signOut = async () => { await api("auth/logout", { method: "POST", body: {} }).catch(() => null); setMe(null); setBoot(null); navigate("/admin/", true); };
  return <Ctx.Provider value={{ me, boot, reloadBoot: loadBoot, signOut }}><Shell /></Ctx.Provider>;
}

function Shell() {
  const path = usePath();
  const route = path.replace(/\?.*$/, "").replace(/^\/admin\/?/, "").replace(/\/$/, "");
  const parts = route.split("/");
  let page;
  if (!route) page = <Dashboard />;
  else if (parts[0] === "partners" && parts[1]) page = <PartnerPage id={parts[1]} key={parts[1]} />;
  else if (parts[0] === "partners") page = <Partners />;
  else if (parts[0] === "links") page = <Links />;
  else if (parts[0] === "orders") page = <Orders />;
  else if (parts[0] === "studio") page = <Studio />;
  else if (parts[0] === "test") page = <Simulator />;
  else if (parts[0] === "settings") page = <SettingsPage />;
  else page = <div class="card card-b"><h1>Page not found</h1><A href="/admin/">Back to overview</A></div>;
  const current = (href: string): "page" | undefined => {
    const h = href.replace(/^\/admin\/?/, "");
    return (h === "" ? route === "" : route === h || route.startsWith(h + "/")) ? "page" : undefined;
  };
  useEffect(() => {
    const n = NAV.find((x) => current(x.href));
    document.title = `${n ? n.label : "Partner"} · Aquoral partner portal`;
  }, [route]);
  return <div class="shell">
    <Side current={current} />
    <header class="topbar">
      <A href="/admin/"><img src="/assets/img/logo/aquoral-logo-secondary-white.svg" alt="Aquoral partner portal" /></A>
      <span class="grow" />
      <A href="/admin/settings" class="icon-btn" aria-label="Settings"><Icon n="sliders" /></A>
    </header>
    <main class="main" id="main">{page}</main>
    <nav class="tabbar" aria-label="Sections">{NAV.filter((n) => n.href !== "/admin/settings" && n.href !== "/admin/test").map((n) =>
      <A href={n.href} aria-current={current(n.href)} key={n.href}><Icon n={n.icon} />{n.short}</A>)}</nav>
    <Toasts />
  </div>;
}

function Side({ current }: { current: (h: string) => "page" | undefined }) {
  return <aside class="side">
    <A href="/admin/" class="brand"><img src="/assets/img/logo/aquoral-logo-secondary-white.svg" alt="Aquoral" /><div><small>Partner portal</small></div></A>
    <nav class="nav" aria-label="Sections">{NAV.map((n) =>
      <A href={n.href} aria-current={current(n.href)} key={n.href}><Icon n={n.icon} />{n.label}</A>)}</nav>
    <SideFoot />
  </aside>;
}

import { useApp } from "./ui";
function SideFoot() {
  const { me, boot, signOut } = useApp();
  const ok = boot.shopify.configured;
  return <div class="side-foot">
    <A href="/admin/settings" class="sync-card" style={{ textDecoration: "none", color: "inherit" }}>
      <b><span class={`dot ${ok ? "ok" : "warn"}`} />{ok ? "Shopify connected" : "Shopify not connected"}</b>
      <span>{ok ? `Last sync ${ago(boot.lastSync?.at)}` : "Codes wait until the app is set up"}</span>
    </A>
    <div class="me"><Avatar name={me.name || me.email} /><div class="who"><b>{me.name || me.email}</b><span>{me.role}</span></div>
      <button class="icon-btn" type="button" onClick={signOut} aria-label="Sign out" title="Sign out"><Icon n="logout" /></button></div>
  </div>;
}

function Login({ status, onIn }: { status: { needsOwner: boolean; ownerConfigured: boolean } | null; onIn: (a: Me) => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: Event) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const r = await api<{ admin: Me }>("auth/login", { method: "POST", body: { email, password: pw } }); onIn(r.admin); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return <div class="login">
    <section class="login-art" aria-hidden="true">
      <img class="logo" src="/assets/img/logo/aquoral-logo-primary-white.svg" alt="" />
      <div>
        <h2>Grow Aquoral with <em>every partner</em> in Canada.</h2>
        <p>Give each pharmacy, clinic and distributor their own discount code, link and QR poster, and see what each one sells.</p>
      </div>
      <img class="pack" src="/assets/img/pack-ca3.webp" alt="" />
    </section>
    <section class="login-form">
      <form onSubmit={submit} noValidate>
        <div><h1>Sign in</h1><p class="muted" style={{ margin: "6px 0 0" }}>Aquoral Canada partner portal</p></div>
        {status?.needsOwner && <div class="alert info">{status.ownerConfigured
          ? "First sign-in: use the owner email and password set in Netlify (ADMIN_EMAIL and ADMIN_PASSWORD)."
          : "No owner yet. Set ADMIN_EMAIL and ADMIN_PASSWORD in Netlify, then sign in with them."}</div>}
        {err && <div class="alert" role="alert">{err}</div>}
        <Field label="Email" id="em"><input id="em" class="input" type="email" autocomplete="username" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></Field>
        <Field label="Password" id="pw"><input id="pw" class="input" type="password" autocomplete="current-password" required value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} /></Field>
        <Btn kind="primary block" type="submit" busy={busy} disabled={!email || !pw}>Sign in</Btn>
        <p class="note"><Icon n="shield" />For Aquoral Canada staff only. Sign-ins are logged.</p>
      </form>
    </section>
  </div>;
}

render(<App />, document.getElementById("app")!);
