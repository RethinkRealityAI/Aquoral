// Request/response helpers for the admin API.

export class HttpError extends Error {
  constructor(public status: number, message: string, public field?: string) { super(message); }
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 64_000) throw new HttpError(413, "Request too large");
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* fall through */ }
  throw new HttpError(400, "Invalid JSON");
}

export function cookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/* ---- input validation: every field is trimmed, length-capped and type-checked ---- */

export const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const optStr = (v: unknown, max = 200): string | null => str(v, max) || null;

export function reqStr(b: Record<string, unknown>, key: string, label: string, max = 200): string {
  const v = str(b[key], max);
  if (!v) throw new HttpError(400, `${label} is required`, key);
  return v;
}

export function num(v: unknown, label: string, field: string, { min = 0, max = 1e9, optional = false } = {}): number | null {
  if (v === null || v === undefined || v === "") {
    if (optional) return null;
    throw new HttpError(400, `${label} is required`, field);
  }
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${label} must be between ${min} and ${max}`, field);
  return n;
}

export function date(v: unknown, label: string, field: string): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is not a valid date`, field);
  return d;
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
export const CODE = /^[A-Z0-9][A-Z0-9_-]{2,29}$/;

/** "Pharma Plus Ottawa" -> "pharma-plus-ottawa" */
export const slugify = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");

/** "Pharma Plus Ottawa", 15 -> "PHARMAPLUS15" */
export const codeFrom = (name: string, value: number, max = 12) => {
  const words = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  let stem = "";
  for (const w of words) { if (stem && (stem + w).length > max) break; stem += w; }   // whole words, up to max letters
  stem = stem.slice(0, max) || "PARTNER";
  return `${stem}${Math.round(value)}`;
};

export function csv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;     // no formula injection when opened in Excel or Sheets
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
