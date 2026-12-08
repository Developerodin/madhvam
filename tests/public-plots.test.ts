import { describe, expect, it } from "vitest";
import { toPublicPlotsPayload } from "@/lib/content/getters";

const RATE_KEYS = [
  "ratePerSqYd",
  "amountMonth",
  "totalPrice",
  "tentativeRatePerSqYd",
  "rateNote",
  "landRatePerSqYd",
] as const;

function collectRateKeys(value: unknown, found: string[] = []): string[] {
  if (!value || typeof value !== "object") return found;
  if (Array.isArray(value)) {
    for (const item of value) collectRateKeys(item, found);
    return found;
  }
  for (const [key, child] of Object.entries(value)) {
    if ((RATE_KEYS as readonly string[]).includes(key)) found.push(key);
    collectRateKeys(child, found);
  }
  return found;
}

describe("toPublicPlotsPayload", () => {
  it("strips rates from commercial, plots, bands, pricing, and the calculator", () => {
    const payload = toPublicPlotsPayload({
      updated: "2026-11-12",
      pricing: {
        currency: "INR",
        priceLabel: "Tentative",
        ratePerSqYd: 31.5,
        rateNote: "Tentative rate",
      },
      bands: [
        {
          label: "01 – 27",
          sizeSqYd: 120,
          tentativeRatePerSqYd: 31.5,
        },
      ],
      costCalculator: {
        label: "Estimate",
        landRatePerSqYd: 31.5,
      },
      commercial: {
        label: "COMMERCIAL PLOT",
        sizeSqYd: 1105.88,
        sizeSqM: 924.65,
        status: "Available",
        ratePerSqYd: 31.5,
        amountMonth: 34835.26,
        totalPrice: 999,
      },
      plots: [
        {
          number: 1,
          sizeSqYd: 119.65,
          status: "Available",
          ratePerSqYd: 31.5,
          amountMonth: 3768.98,
          totalPrice: 4000,
        },
      ],
    });

    expect(collectRateKeys(payload)).toEqual([]);

    const commercial = payload.commercial as Record<string, unknown>;
    expect(commercial.label).toBe("COMMERCIAL PLOT");
    expect(commercial.sizeSqYd).toBe(1105.88);
    expect(commercial.sizeSqM).toBe(924.65);
    expect(commercial.status).toBe("Available");

    const pricing = payload.pricing as Record<string, unknown>;
    expect(pricing.currency).toBe("INR");
    expect(pricing.priceLabel).toBe("Tentative");

    const plots = payload.plots as Record<string, unknown>[];
    expect(plots[0]?.number).toBe(1);
    expect(plots[0]?.status).toBe("Available");

    const bands = payload.bands as Record<string, unknown>[];
    expect(bands[0]?.label).toBe("01 – 27");
  });
});
