// QR code as a grid of modules (adapted from PhotoBoothAR qrCards/qrMatrix, Apache-2.0).
// Error correction Q (25% recoverable): a printed counter card gets scuffed, folded and photographed at an angle.
// @ts-ignore: the pure encoder inside "qrcode" (no canvas, no fs)
import { create } from "qrcode/lib/core/qrcode";

export interface QrMatrix { size: number; dark: (row: number, col: number) => boolean }

export function qrMatrix(text: string): QrMatrix {
  const { modules } = create(text, { errorCorrectionLevel: "Q" });
  return { size: modules.size, dark: (r: number, c: number) => modules.data[r * modules.size + c] === 1 };
}

export interface QrRun { row: number; col: number; len: number }

/** One rectangle per horizontal run of dark modules: small PDFs, no hairline seams. */
export function qrRuns(m: QrMatrix): QrRun[] {
  const out: QrRun[] = [];
  for (let r = 0; r < m.size; r++) {
    let c = 0;
    while (c < m.size) {
      if (!m.dark(r, c)) { c++; continue; }
      const start = c;
      while (c < m.size && m.dark(r, c)) c++;
      out.push({ row: r, col: start, len: c - start });
    }
  }
  return out;
}

/** Quiet zone, in modules, kept clear inside the white tile. */
export const QUIET = 3;

export function qrSvgString(text: string, ink = "#06263C"): string {
  const m = qrMatrix(text), s = m.size + QUIET * 2;
  const d = qrRuns(m).map((r) => `M${r.col + QUIET},${r.row + QUIET}h${r.len}v1h-${r.len}z`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="1024" height="1024" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="${ink}"/></svg>`;
}
