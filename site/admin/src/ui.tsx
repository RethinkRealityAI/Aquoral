import { createContext, type ComponentChildren } from "preact";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { copy } from "./api";
import { qrMatrix } from "./qr/matrix";

/* ------------------------------------------------------------------ */
/* Icons (24px grid, 1.8 stroke)                                       */
/* ------------------------------------------------------------------ */
const P: Record<string, string> = {
  home: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM21 14v.01M14 21h.01M17 21h4v-4"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.3-4.3"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  play: '<path d="m7 4 12 8-12 8V4z"/>',
  alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  store: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 7h20v3a3 3 0 0 1-5 2 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-5-2Z"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  dollar: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  tag: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.41l8.71 8.71a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  arrowUp: '<path d="m5 12 7-7 7 7M12 19V5"/>',
  arrowDown: '<path d="m19 12-7 7-7-7M12 5v14"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
export function Icon({ n, class: cls }: { n: string; class?: string }) {
  return <svg class={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] || "" }} />;
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */
export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.search) return;
  history[replace ? "replaceState" : "pushState"]({}, "", to);
  dispatchEvent(new Event("aq:nav"));
  window.scrollTo({ top: 0 });
}
export function usePath() {
  const [p, set] = useState(location.pathname + location.search);
  useEffect(() => {
    const f = () => set(location.pathname + location.search);
    addEventListener("popstate", f); addEventListener("aq:nav", f);
    return () => { removeEventListener("popstate", f); removeEventListener("aq:nav", f); };
  }, []);
  return p;
}
export function A({ href, children, ...rest }: { href: string; children: ComponentChildren; [k: string]: unknown }) {
  return <a href={href} {...rest} onClick={(e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault(); navigate(href);
  }}>{children}</a>;
}

/* ------------------------------------------------------------------ */
/* App context: who is signed in, store setup, toasts                   */
/* ------------------------------------------------------------------ */
export interface Boot {
  shopify: { configured: boolean; shop: string; method: string | null };
  lastSync: { at: string; scanned: number; matched: number } | null;
  settings: { discountKind: "percent" | "amount"; discountValue: number; oncePerCustomer: boolean; destination: "order" | "checkout"; commissionRate: number | null; siteUrl: string };
  shop: { open: boolean; domain: string; variant: string; price: number };
  kinds: string[]; provinces: string[];
}
export interface Me { id: string; email: string; name: string; role: "owner" | "admin" | "viewer" }
export const Ctx = createContext<{ me: Me; boot: Boot; reloadBoot: () => Promise<void>; signOut: () => void }>(null as never);
export const useApp = () => useContext(Ctx);
export const canEdit = (me: Me) => me.role !== "viewer";

type ToastT = { id: number; text: string; bad?: boolean };
let pushToast: (t: ToastT) => void = () => {};
export const toast = (text: string, bad = false) => pushToast({ id: Date.now() + Math.random(), text, bad });
export function Toasts() {
  const [list, set] = useState<ToastT[]>([]);
  useEffect(() => { pushToast = (t) => { set((l) => [...l.slice(-2), t]); setTimeout(() => set((l) => l.filter((x) => x.id !== t.id)), 3800); }; }, []);
  return <div class="toasts" role="status" aria-live="polite">{list.map((t) =>
    <div class={`toast${t.bad ? " bad" : ""}`} key={t.id}><Icon n={t.bad ? "alert" : "check"} />{t.text}</div>)}</div>;
}

/* ------------------------------------------------------------------ */
/* Small components                                                    */
/* ------------------------------------------------------------------ */
export function Btn({ kind = "", icon, busy, children, class: cls = "", ...rest }: {
  kind?: string; icon?: string; busy?: boolean; children?: ComponentChildren; class?: string; [k: string]: unknown;
}) {
  return <button type="button" class={`btn ${kind} ${cls}`} aria-busy={busy ? "true" : undefined} disabled={busy || (rest.disabled as boolean)} {...rest}>
    {icon && <Icon n={icon} />}{children}</button>;
}

export function Field({ label, hint, error, children, id }: { label: string; hint?: ComponentChildren; error?: string | null; children: ComponentChildren; id?: string }) {
  return <div class="field"><label for={id}>{label}</label>{children}{error ? <span class="err" role="alert">{error}</span> : hint ? <small>{hint}</small> : null}</div>;
}

export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: any) => void; label: string }) {
  return <div class="seg" role="group" aria-label={label}>{options.map(([v, l]) =>
    <button type="button" aria-pressed={v === value ? "true" : "false"} onClick={() => onChange(v)} key={String(v)}>{l}</button>)}</div>;
}

export const RANGES: [number, string][] = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [0, "All time"]];
export function useRange(): [number, (n: number) => void] {
  const [r, set] = useState<number>(() => Number(sessionStorage.getItem("aq-range") ?? 30));
  return [r, (n) => { sessionStorage.setItem("aq-range", String(n)); set(n); }];
}

const AV = [["#044F7C", "#1A6A99"], ["#B0126F", "#E2188F"], ["#033F63", "#4A8DB8"], ["#0F6E6E", "#2BA3A3"], ["#5B3F8C", "#8A6BC4"], ["#8A5000", "#C98A1E"]];
export function Avatar({ name, lg }: { name: string; lg?: boolean }) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] || "?") + (words[1]?.[0] || "")).toUpperCase();
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b] = AV[h % AV.length];
  return <span class={`avatar${lg ? " lg" : ""}`} style={{ background: `linear-gradient(135deg, ${b}, ${a})` }} aria-hidden="true">{initials}</span>;
}

export function Badge({ kind = "", children, plain }: { kind?: string; children: ComponentChildren; plain?: boolean }) {
  return <span class={`badge ${kind}${plain ? " plain" : ""}`}>{children}</span>;
}

export function CopyBtn({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" class="copy" title={label} aria-label={label} onClick={async (e) => {
    e.stopPropagation();
    if (await copy(text)) { setDone(true); toast("Copied"); setTimeout(() => setDone(false), 1600); }
  }}><Icon n={done ? "check" : "copy"} /></button>;
}

export function CodeChip({ code }: { code: string }) {
  return <span class="code-chip">{code}<CopyBtn text={code} label={`Copy ${code}`} /></span>;
}

export function Empty({ icon, title, children, action }: { icon: string; title: string; children?: ComponentChildren; action?: ComponentChildren }) {
  return <div class="empty"><div class="art"><Icon n={icon} /></div><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

export function Spinner() { return <div class="boot" style={{ minHeight: "40vh" }}><img src="/assets/img/logo/aquoral-mark.svg" alt="Loading" width="64" height="33" /></div>; }

export function Delta({ cur, prev }: { cur: number; prev: number | null | undefined }) {
  if (prev === null || prev === undefined) return null;
  if (!prev && !cur) return <span class="delta flat">0%</span>;
  if (!prev) return <span class="delta up">New</span>;
  const d = ((cur - prev) / prev) * 100;
  const k = Math.abs(d) < 0.5 ? "flat" : d > 0 ? "up" : "down";
  return <span class={`delta ${k}`} title="Compared with the period before">{k !== "flat" && <Icon n={k === "up" ? "arrowUp" : "arrowDown"} />}{Math.abs(Math.round(d))}%</span>;
}

/* ------------------------------------------------------------------ */
/* Drawer (side sheet; bottom sheet on phones)                          */
/* ------------------------------------------------------------------ */
export function Drawer({ title, sub, onClose, footer, children }: { title: string; sub?: string; onClose: () => void; footer?: ComponentChildren; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    const first = ref.current?.querySelector<HTMLElement>("input, select, textarea");
    setTimeout(() => (first || ref.current)?.focus(), 60);
    return () => { removeEventListener("keydown", key); document.body.style.overflow = ""; prev?.focus?.(); };
  }, []);
  return <>
    <div class="scrim" onClick={onClose} />
    <div class="drawer" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
      <div class="drawer-h"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button class="icon-btn" type="button" onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>
      <div class="drawer-b">{children}</div>
      {footer && <div class="drawer-f">{footer}</div>}
    </div>
  </>;
}

/* ------------------------------------------------------------------ */
/* Bar chart: one measure per day (no dual axes). Hover/focus tooltip.  */
/* ------------------------------------------------------------------ */
export function BarChart({ data, value, format, label, loading }: {
  data: { day: string }[]; value: (d: any) => number; format: (n: number) => string; label: string; loading?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [tip, setTip] = useState<{ x: number; y: number; d: any } | null>(null);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 240, padL = 40, padB = 24, padT = 8;
  const vals = data.map(value);
  const max = Math.max(1, ...vals);
  const nice = niceMax(max);
  const ticks = [0, nice / 2, nice];
  const n = Math.max(1, data.length);
  const iw = Math.max(10, w - padL), slot = iw / n, bw = Math.max(2, Math.min(28, slot - 2));
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))));
  const fmtDay = (s: string) => new Date(s + "T12:00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric" });
  return <div class={`chart${loading ? " loading" : ""}`} ref={box}>
    <svg role="img" aria-label={`${label} per day`}>
      <g class="grid">{ticks.map((t) => <line x1={padL} x2={w} y1={y(t)} y2={y(t)} key={t} />)}</g>
      <g class="axis">{ticks.map((t) => <text x={padL - 8} y={y(t) + 4} text-anchor="end" key={t}>{compact(t, format)}</text>)}
        {data.map((d, i) => i % every === 0 ? <text x={padL + slot * i + slot / 2} y={H - 6} text-anchor="middle" key={d.day}>{fmtDay(d.day)}</text> : null)}</g>
      {data.map((d, i) => {
        const v = vals[i], x = padL + slot * i + (slot - bw) / 2, top = v ? Math.min(y(v), H - padB - 3) : H - padB - 2;
        const h = H - padB - top;
        const show = () => setTip({ x: x + bw / 2, y: top, d });
        return <g key={d.day}>
          <rect class="hit" x={padL + slot * i} y={padT} width={slot} height={H - padT - padB} tabIndex={0}
            aria-label={`${fmtDay(d.day)}: ${format(v)}`} onMouseEnter={show} onFocus={show} onMouseLeave={() => setTip(null)} onBlur={() => setTip(null)} />
          <path class={`bar${v ? "" : " zero"}${tip?.d === d ? " on" : ""}`} d={roundTop(x, top, bw, h, Math.min(4, bw / 2))} pointer-events="none" />
        </g>;
      })}
    </svg>
    {tip && <div class="tip" style={{ left: `${tip.x}px`, top: `${tip.y}px` }}><b>{format(value(tip.d))}</b><span>{fmtDay(tip.d.day)}</span></div>}
  </div>;
}
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= r) return `M${x},${y + h}V${y}H${x + w}V${y + h}Z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function compact(n: number, format: (n: number) => string) {
  const s = format(n);
  if (n >= 1000) return s.replace(/[\d,.]+/, (m) => `${Math.round(Number(m.replace(/,/g, "")) / 100) / 10}k`);
  return s;
}

/* ------------------------------------------------------------------ */
/* QR as SVG (crisp at any size)                                        */
/* ------------------------------------------------------------------ */
export function QrSvg({ text, color = "#06263C" }: { text: string; color?: string }) {
  const d = useMemo(() => {
    const m = qrMatrix(text);
    let path = "";
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) path += `M${c + 2},${r + 2}h1v1h-1z`;
    return { path, size: m.size + 4 };
  }, [text]);
  return <svg viewBox={`0 0 ${d.size} ${d.size}`} shape-rendering="crispEdges" role="img" aria-label={`QR code for ${text}`}>
    <rect width={d.size} height={d.size} fill="#fff" /><path d={d.path} fill={color} /></svg>;
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean; reload: () => void } {
  const [state, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [n, bump] = useState(0);
  useEffect(() => {
    let live = true;
    set((s) => ({ ...s, loading: true }));
    fn().then((data) => live && set({ data, error: null, loading: false }))
      .catch((e) => live && set((s) => ({ ...s, error: e.message, loading: false })));
    return () => { live = false; };
  }, [...deps, n]);
  return { ...state, reload: () => bump((x) => x + 1) };
}
