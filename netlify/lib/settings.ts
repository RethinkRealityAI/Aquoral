// Portal-wide defaults, editable in Settings. Stored in app_state under "settings".
import { getState, setState } from "./db.ts";

export interface Settings {
  discountKind: "percent" | "amount";
  discountValue: number;
  oncePerCustomer: boolean;
  destination: "order" | "checkout";
  commissionRate: number | null;     // percent of net sales; null = partners earn no commission by default
  siteUrl: string;                   // where short links live
}

export const DEFAULTS: Settings = {
  discountKind: "percent",
  discountValue: 10,
  oncePerCustomer: true,
  destination: "checkout",              // the order page asks the PKU / aspartame questions before checkout
  commissionRate: null,
  siteUrl: "https://aquoralspray.ca",
};

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULTS, ...((await getState<Partial<Settings>>("settings")) || {}) };
}

export async function saveSettings(s: Settings) {
  await setState("settings", s);
}
