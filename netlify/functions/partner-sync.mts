// Hourly (production only): push any codes not yet in Shopify, pull new and changed orders that used a partner code,
// and refresh Shopify's usage counts. The portal's "Sync now" button runs the same job on demand.
import type { Config } from "@netlify/functions";
import { fullSync } from "../lib/shopify.ts";

export default async () => {
  try {
    const r = await fullSync();
    console.log("partner-sync", JSON.stringify(r));
  } catch (e) {
    console.error("partner-sync failed", e);
  }
};

export const config: Config = { schedule: "@hourly" };
