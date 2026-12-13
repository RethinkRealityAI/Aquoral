// Thin client for /api/admin/*. Errors carry the server's message and the field it is about.
export class ApiError extends Error {
  constructor(public status: number, message: string, public field?: string) { super(message); }
}

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (f: () => void) => { onUnauthorized = f; };

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, {
    method: opts.method || "GET",
    credentials: "same-origin",
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : {},
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "auth/login" && path !== "auth/status") onUnauthorized();
  if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data.field);
  return data as T;
}

/* ---------- formatting ---------- */
const money0 = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
export const money = (n: number | string | null | undefined, cents = false) => {
  const v = Number(n || 0);
  return (cents ? money2 : money0).format(v);
};
export const int = (n: number | null | undefined) => new Intl.NumberFormat("en-CA").format(Number(n || 0));
export const pct = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("en-CA")}%`;
export const offer = (kind: string, value: number | string) =>
  kind === "percent" ? `${Number(value)}% off` : `${money(value)} off`;

export function ago(d: string | Date | null | undefined): string {
  if (!d) return "never";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: new Date(d).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
export const day = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
export const dateInput = (d: string | Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : "");

export async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy"); t.remove(); return ok;
  }
}
