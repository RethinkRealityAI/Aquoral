// Printable partner QR posters: one painter for the live preview and both downloads (PNG at 300 dpi, PDF with the
// code as vectors). Approach from PhotoBoothAR's QR cards: plan in card units (100 per inch), paint on canvas, keep the
// QR modules snapped to whole pixels, and put the code on a clean white tile with a quiet zone.
import { qrMatrix, qrRuns, QUIET, type QrMatrix } from "./matrix";
import { buildPdf } from "./pdf";
import { withPngDpi } from "./png";

export type Tpl = "tide" | "pearl" | "sky";
export type Lang = "en" | "fr" | "both";
export const SIZES = [
  { id: "card", label: "4 × 6 in", note: "Counter card", w: 4, h: 6 },
  { id: "sign", label: "5 × 7 in", note: "Table sign", w: 5, h: 7 },
  { id: "poster", label: "8.5 × 11 in", note: "Letter poster", w: 8.5, h: 11 },
  { id: "square", label: "4 × 4 in", note: "Sticker", w: 4, h: 4 },
] as const;
export type SizeId = typeof SIZES[number]["id"];
export const TEMPLATES: { id: Tpl; label: string; swatch: string }[] = [
  { id: "tide", label: "Tide", swatch: "linear-gradient(160deg,#06263C,#044F7C 70%,#B0126F)" },
  { id: "pearl", label: "Pearl", swatch: "linear-gradient(180deg,#fff 60%,#C9E9F9)" },
  { id: "sky", label: "Sky", swatch: "linear-gradient(160deg,#F2FAFE,#BCD9EA)" },
];
export const UNITS = 100;   // card units per inch
export const DPI = 300;

export interface PosterInput {
  tpl: Tpl; size: SizeId; lang: Lang; url: string;
  code: string | null; offer: { kind: "percent" | "amount"; value: number } | null;
  partner: string | null; showPartner: boolean; showProduct: boolean;
  headline: string; headlineFr: string;
}

/* ---------------- Copy (French: Canadian, "vous", carton wording) ---------------- */
export const DEFAULT_HEADLINE = { en: "Relief for dry mouth, delivered.", fr: "Le soulagement de la bouche sèche, livré chez vous." };
const COPY = {
  by: { en: "Recommended by {0}", fr: "Recommandé par {0}" },
  offer: { en: "{0} off your order", fr: "{0} de rabais sur votre commande" },
  noOffer: { en: "Order online", fr: "Commandez en ligne" },
  scan: { en: "Scan to order", fr: "Numérisez pour commander" },
  code: { en: "or use code {0} at aquoralspray.ca", fr: "ou utilisez le code {0} sur aquoralspray.ca" },
  site: { en: "Order at aquoralspray.ca", fr: "Commandez sur aquoralspray.ca" },
  foot: { en: "No prescription needed · Ships across Canada", fr: "Sans ordonnance · Livraison partout au Canada" },
};
const fill = (s: string, v: string) => s.replace("{0}", v);
const amount = (o: NonNullable<PosterInput["offer"]>, l: "en" | "fr") =>
  o.kind === "percent" ? (l === "fr" ? `${o.value} %` : `${o.value}%`)
    : (l === "fr" ? `${fmtMoney(o.value, "fr-CA")}` : fmtMoney(o.value, "en-CA"));
const fmtMoney = (v: number, loc: string) => new Intl.NumberFormat(loc, { style: "currency", currency: "CAD", maximumFractionDigits: v % 1 ? 2 : 0 }).format(v);

function lines(input: PosterInput, key: keyof typeof COPY, arg = ""): string[] {
  const l = input.lang === "both" ? (["en", "fr"] as const) : [input.lang];
  return l.map((x) => fill(COPY[key][x], key === "offer" && input.offer ? amount(input.offer, x) : arg));
}

/* ---------------- Palettes ---------------- */
const PAL: Record<Tpl, { ink: string; sub: string; eyebrow: string; pill: string; pillInk: string; qrInk: string; tileLine: string | null; logo: "white" | "color"; swirl: "dark" | "light" }> = {
  tide: { ink: "#FFFFFF", sub: "#BCD9EA", eyebrow: "#86B9D8", pill: "#DA1689", pillInk: "#FFFFFF", qrInk: "#06263C", tileLine: null, logo: "white", swirl: "dark" },
  pearl: { ink: "#06263C", sub: "#4C5F6A", eyebrow: "#B0126F", pill: "#DA1689", pillInk: "#FFFFFF", qrInk: "#06263C", tileLine: "#D4DFE5", logo: "color", swirl: "light" },
  sky: { ink: "#06263C", sub: "#394953", eyebrow: "#044F7C", pill: "#044F7C", pillInk: "#FFFFFF", qrInk: "#06263C", tileLine: null, logo: "color", swirl: "light" },
};

/* ---------------- Assets ---------------- */
const imgs = new Map<string, Promise<HTMLImageElement | null>>();
function img(src: string) {
  let p = imgs.get(src);
  if (!p) {
    p = new Promise((res) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = () => { imgs.delete(src); res(null); }; i.src = src; });
    imgs.set(src, p);
  }
  return p;
}
async function assets(input: PosterInput) {
  const p = PAL[input.tpl];
  const fonts = "fonts" in document ? Promise.all(["600", "500", "400"].map((w) => document.fonts.load(`${w} 40px Poppins`, "Aa"))).catch(() => null) : null;
  const [logo, pack, swirl] = await Promise.all([
    img(`/assets/img/logo/aquoral-logo-primary${p.logo === "white" ? "-white" : ""}.svg`),
    input.showProduct ? img("/assets/img/pack-ca3.webp") : Promise.resolve(null),
    img(`/assets/img/swirl-${p.swirl}.svg`),
    Promise.race([fonts, new Promise((r) => setTimeout(r, 3000))]),
  ]);
  return { logo, pack, swirl };
}

/* ---------------- Text helpers ---------------- */
const font = (w: number, size: number) => `${w} ${size}px Poppins, "Helvetica Neue", Arial, sans-serif`;
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
    }
    if (line) out.push(line);
  }
  // No one-word last line: move a word down when the line above can spare it.
  const n = out.length;
  if (n > 1 && !out[n - 1].includes(" ")) {
    const prev = out[n - 2].split(" ");
    if (prev.length > 2) {
      const moved = `${prev.pop()} ${out[n - 1]}`;
      if (ctx.measureText(moved).width <= maxW) { out[n - 2] = prev.join(" "); out[n - 1] = moved; }
    }
  }
  return out;
}
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, track: number) {
  if ("letterSpacing" in (ctx as object)) {   // native tracking keeps the font's kerning
    const c = ctx as CanvasRenderingContext2D & { letterSpacing: string };
    c.letterSpacing = `${track}px`; ctx.textAlign = "center"; ctx.fillText(text, x + track / 2, y); c.letterSpacing = "0px"; return;
  }
  const chars = [...text];
  const total = chars.reduce((s, c) => s + ctx.measureText(c).width, 0) + track * (chars.length - 1);
  let cx = x - total / 2;
  for (const c of chars) { ctx.fillText(c, cx, y); cx += ctx.measureText(c).width + track; }
}

/* ---------------- Painter ---------------- */
export interface Painted { qr: { x: number; y: number; side: number; ink: string } }

export function cardSize(size: SizeId) {
  const s = SIZES.find((x) => x.id === size) ?? SIZES[0];
  return { wIn: s.w, hIn: s.h, W: s.w * UNITS, H: s.h * UNITS };
}

/** Paints at `scale` pixels per card unit. Set qrModules false for the PDF (it draws the modules as vectors). */
export async function paint(canvas: HTMLCanvasElement, input: PosterInput, scale: number, qrModules = true): Promise<Painted> {
  const { W, H } = cardSize(input.size);
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d")!;
  const a = await assets(input);
  const pal = PAL[input.tpl];
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = "high";
  const k = W / 500;                       // type scale relative to a 5 in wide card
  const short = Math.min(W, H);
  const m = short * 0.08;
  const square = input.size === "square";
  const both = input.lang === "both";

  // Background
  if (input.tpl === "tide") {
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, "#06263C"); g.addColorStop(0.62, "#033F63"); g.addColorStop(1, "#044F7C");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const r = ctx.createRadialGradient(W * 0.95, H * 0.05, 0, W * 0.95, H * 0.05, short * 0.9);
    r.addColorStop(0, "rgba(226,24,143,.34)"); r.addColorStop(1, "rgba(226,24,143,0)");
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  } else if (input.tpl === "sky") {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#F2FAFE"); g.addColorStop(1, "#C9E9F9");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else { ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, W, H); }
  if (a.swirl) {
    ctx.save(); ctx.globalAlpha = input.tpl === "tide" ? 0.55 : input.tpl === "sky" ? 0.9 : 1;
    const bh = H * (square ? 0.3 : 0.24);
    ctx.drawImage(a.swirl, -W * 0.15, H - bh, W * 1.3, bh * 1.04);
    ctx.restore();
  }

  let y = m * 0.95;
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";

  // Logo (official primary lockup, never recoloured)
  if (a.logo) {
    const lw = W * (square ? 0.3 : 0.4), lh = lw * (251 / 414.7);
    ctx.drawImage(a.logo, (W - lw) / 2, y, lw, lh);
    y += lh + 16 * k;
  }

  // Partner line
  if (input.showPartner && input.partner) {
    const size = 10.5 * k;
    ctx.font = font(600, size); ctx.fillStyle = pal.eyebrow;
    for (const l of lines(input, "by", input.partner.toUpperCase())) { y += size; spaced(ctx, l.toUpperCase(), W / 2, y, size * 0.14); y += size * 0.5; }
    y += 6 * k;
  }

  // Headline
  const hl = (input.lang === "fr" ? input.headlineFr : input.headline).trim();
  const hsize = (square ? 22 : both ? 28 : 31) * k;
  ctx.font = font(600, hsize); ctx.fillStyle = pal.ink;
  for (const l of wrap(ctx, hl, W - 2 * m)) { y += hsize; ctx.fillText(l, W / 2, y); y += hsize * 0.14; }
  if (both && input.headlineFr.trim()) {
    const s2 = (square ? 13 : 16) * k;
    ctx.font = font(500, s2); ctx.fillStyle = pal.sub; y += 4 * k;
    for (const l of wrap(ctx, input.headlineFr.trim(), W - 2 * m)) { y += s2; ctx.fillText(l, W / 2, y); y += s2 * 0.2; }
  }
  y += 14 * k;

  // Offer pill
  const offerLines = input.offer ? lines(input, "offer") : lines(input, "noOffer");
  {
    const ps = (square ? 12.5 : 15) * k, sub = both ? ps * 0.78 : ps;
    ctx.font = font(600, ps);
    const widths = offerLines.map((l, i) => { ctx.font = font(i ? 500 : 600, i ? sub : ps); return ctx.measureText(l).width; });
    const pw = Math.min(W - 2 * m, Math.max(...widths) + 34 * k);
    const ph = ps * 1.35 + (offerLines.length > 1 ? sub * 1.3 : 0) + 14 * k;
    const px = (W - pw) / 2;
    ctx.fillStyle = pal.pill; roundRect(ctx, px, y, pw, ph, ph / 2 > 30 * k ? 22 * k : ph / 2); ctx.fill();
    ctx.fillStyle = pal.pillInk;
    let ty = y + 7 * k;
    offerLines.forEach((l, i) => { const s = i ? sub : ps; ctx.font = font(i ? 500 : 600, s); ty += s * 1.05; ctx.fillText(l, W / 2, ty); ty += s * 0.25; });
    y += ph + 18 * k;
  }

  // Footer block height (computed first so the QR can take the rest)
  const footLines = lines(input, "foot");
  const fsize = (square ? 8.5 : 9.5) * k;
  const footH = footLines.length * fsize * 1.45 + m * 0.75;
  const scanLines = lines(input, "scan");
  const codeLines = input.code ? lines(input, "code", input.code) : lines(input, "site");
  const ssize = (square ? 11 : 13) * k, csize = (square ? 9 : 10.5) * k;
  const labelH = scanLines.length * ssize * 1.3 + codeLines.length * csize * 1.4 + 12 * k;
  const room = H - y - footH - labelH;
  const withPack = input.showProduct && !!a.pack;
  let side = Math.min(W * (withPack ? 0.46 : 0.5), room);
  side = Math.max(side, short * 0.3);
  const packW = withPack ? Math.min(W - 2 * m - side - 10 * k, side * 0.84) : 0;
  const groupW = side + (withPack ? packW + 8 * k : 0);
  const qx = (W - groupW) / 2, qy = y;

  // QR tile
  ctx.save();
  ctx.shadowColor = "rgba(4,26,42,.22)"; ctx.shadowBlur = 18 * k; ctx.shadowOffsetY = 6 * k;
  ctx.fillStyle = "#FFFFFF"; roundRect(ctx, qx, qy, side, side, 14 * k); ctx.fill();
  ctx.restore();
  if (pal.tileLine) { ctx.strokeStyle = pal.tileLine; ctx.lineWidth = 1 * k; roundRect(ctx, qx, qy, side, side, 14 * k); ctx.stroke(); }
  const matrix = qrMatrix(input.url);
  if (qrModules) paintModules(ctx, matrix, qx, qy, side, pal.qrInk, scale);

  if (withPack && a.pack) {
    const ph = packW * (1098 / 916);
    const py = qy + side - ph * 0.98;
    ctx.save(); ctx.shadowColor = "rgba(4,26,42,.28)"; ctx.shadowBlur = 16 * k; ctx.shadowOffsetY = 8 * k;
    ctx.drawImage(a.pack, qx + side + 8 * k, Math.max(qy - side * 0.08, py), packW, ph);
    ctx.restore();
  }
  y = qy + side + 12 * k;

  ctx.fillStyle = pal.ink;
  scanLines.forEach((l, i) => { const s = i ? ssize * 0.82 : ssize; ctx.font = font(600, s); y += s; ctx.fillText(l, W / 2, y); y += s * 0.3; });
  ctx.fillStyle = pal.sub;
  codeLines.forEach((l) => { ctx.font = font(500, csize); y += csize * 1.1; ctx.fillText(l, W / 2, y); y += csize * 0.3; });

  // Footer
  ctx.fillStyle = input.tpl === "tide" ? "#DDEDF6" : "#394953";
  let fy = H - m * 0.7 - (footLines.length - 1) * fsize * 1.45;
  for (const l of footLines) { ctx.font = font(500, fsize); ctx.fillText(l, W / 2, fy); fy += fsize * 1.45; }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { qr: { x: qx, y: qy, side, ink: pal.qrInk } };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function geometry(m: QrMatrix, x: number, y: number, side: number) {
  const mod = side / (m.size + 2 * QUIET);
  return { mod, x0: x + QUIET * mod, y0: y + QUIET * mod };
}

/** Modules snapped to whole device pixels: no seams, no blur where the phone has to read. */
function paintModules(ctx: CanvasRenderingContext2D, m: QrMatrix, x: number, y: number, side: number, ink: string, scale: number) {
  const { mod, x0, y0 } = geometry(m, x, y, side);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = ink;
  const px = (u: number) => Math.round(u * scale);
  for (const r of qrRuns(m)) {
    const x1 = px(x0 + r.col * mod), x2 = px(x0 + (r.col + r.len) * mod), y1 = px(y0 + r.row * mod), y2 = px(y0 + (r.row + 1) * mod);
    ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
  }
  ctx.restore();
}

/* ---------------- Downloads ---------------- */
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode_failed"))), type, q));

export async function exportPng(input: PosterInput): Promise<Blob> {
  const c = document.createElement("canvas");
  await paint(c, input, DPI / UNITS, true);
  const tagged = withPngDpi(new Uint8Array(await (await toBlob(c, "image/png")).arrayBuffer()), DPI);
  return new Blob([tagged as BlobPart], { type: "image/png" });
}

export async function exportPdf(input: PosterInput, title: string): Promise<Blob> {
  const c = document.createElement("canvas");
  const painted = await paint(c, input, DPI / UNITS, false);
  const jpeg = new Uint8Array(await (await toBlob(c, "image/jpeg", 0.95)).arrayBuffer());
  const m = qrMatrix(input.url);
  const { mod, x0, y0 } = geometry(m, painted.qr.x, painted.qr.y, painted.qr.side);
  const { wIn, hIn } = cardSize(input.size);
  const bytes = buildPdf({
    wIn, hIn, unitsPerIn: UNITS, jpeg, jpegW: c.width, jpegH: c.height, title,
    qr: { ink: painted.qr.ink, rects: qrRuns(m).map((r) => ({ x: x0 + r.col * mod, y: y0 + r.row * mod, w: r.len * mod, h: mod })) },
  });
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

export async function exportQrPng(url: string, px = 1200): Promise<Blob> {
  const m = qrMatrix(url), n = m.size + QUIET * 2, mod = Math.floor(px / n), size = mod * n;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size); ctx.fillStyle = "#06263C";
  for (const r of qrRuns(m)) ctx.fillRect((r.col + QUIET) * mod, (r.row + QUIET) * mod, r.len * mod, mod);
  return toBlob(c, "image/png");
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a"), href = URL.createObjectURL(blob);
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
