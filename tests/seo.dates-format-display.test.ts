import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  dateLabel,
  eachDate,
  formatIst,
  newestDate,
  requestedRange,
  toIsoDate,
  todayPt,
} from "@/lib/seo/dates";
import {
  formatCtr,
  formatInt,
  formatPosition,
  formatShare,
} from "@/lib/seo/format";
import {
  countryLabel,
  deviceName,
  errorTone,
  fileStateTone,
  impressionShare,
  positionBand,
  sortByMetric,
  warningTone,
} from "@/lib/seo/display";
import { countryName } from "@/lib/seo/countries";
import { gscSiteUrl, liveOrigin, pageLabel, pageUrl } from "@/lib/seo/types";
import { afterEach, vi } from "vitest";

describe("seo dates", () => {
  describe("toIsoDate", () => {
    it("formats a plain date", () => {
      expect(toIsoDate(2026, 12, 4)).toBe("2026-12-04");
    });
    it("rolls over out-of-range months and days", () => {
      expect(toIsoDate(2026, 13, 1)).toBe("2027-01-01");
      expect(toIsoDate(2026, 2, 30)).toBe("2026-03-02");
      expect(toIsoDate(2026, 1, 0)).toBe("2025-12-31");
    });
  });

  describe("addDays", () => {
    it("handles month, year and leap-year boundaries", () => {
      expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
      expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
      expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
      expect(addDays("2023-02-28", 1)).toBe("2023-03-01");
    });
    it("supports negative and zero offsets", () => {
      expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
      expect(addDays("2026-03-01", 0)).toBe("2026-03-01");
      expect(addDays("2026-01-01", -365)).toBe("2025-01-01");
    });
    it("returns invalid input unchanged", () => {
      expect(addDays("not-a-date", 3)).toBe("not-a-date");
      expect(addDays("", 3)).toBe("");
      expect(addDays("2026-1-1", 3)).toBe("2026-1-1");
    });
  });

  describe("addMonths", () => {
    it("clamps to the last day of shorter months", () => {
      expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
      expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
      expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
      expect(addMonths("2026-05-31", 1)).toBe("2026-06-30");
    });
    it("crosses year boundaries in both directions", () => {
      expect(addMonths("2026-12-15", 2)).toBe("2027-02-15");
      expect(addMonths("2026-01-15", -2)).toBe("2025-11-15");
      expect(addMonths("2026-06-10", -16)).toBe("2025-02-10");
    });
    it("is a no-op for zero and returns invalid input unchanged", () => {
      expect(addMonths("2026-06-10", 0)).toBe("2026-06-10");
      expect(addMonths("bad", 1)).toBe("bad");
    });
  });

  describe("eachDate", () => {
    it("is inclusive on both ends", () => {
      expect(eachDate("2026-02-27", "2026-03-02")).toEqual([
        "2026-02-27",
        "2026-02-28",
        "2026-03-01",
        "2026-03-02",
      ]);
    });
    it("returns one date when start equals end", () => {
      expect(eachDate("2026-01-01", "2026-01-01")).toEqual(["2026-01-01"]);
    });
    it("returns an empty list when start is after end", () => {
      expect(eachDate("2026-01-02", "2026-01-01")).toEqual([]);
    });
    it("caps runaway ranges at 600 entries", () => {
      expect(eachDate("2000-01-01", "2030-01-01")).toHaveLength(600);
    });
  });

  describe("todayPt", () => {
    it("uses the Pacific calendar day, not UTC", () => {
      expect(todayPt(new Date("2026-01-01T03:00:00Z"))).toBe("2025-12-31");
      expect(todayPt(new Date("2026-06-15T06:59:00Z"))).toBe("2026-06-14");
      expect(todayPt(new Date("2026-06-15T07:00:00Z"))).toBe("2026-06-15");
    });
  });

  describe("requestedRange", () => {
    const now = new Date("2026-12-04T20:00:00Z");
    it("computes inclusive N-day windows", () => {
      const r = requestedRange("7", now);
      expect(r.requestedEnd).toBe("2026-12-04");
      expect(r.requestedStart).toBe("2026-11-28");
      expect(r.historyClamped).toBe(false);
    });
    it("uses a 28 and 90 day window", () => {
      expect(requestedRange("28", now).requestedStart).toBe("2026-11-07");
      expect(requestedRange("90", now).requestedStart).toBe("2026-09-06");
    });
    it("16m starts at the earliest date and is not marked clamped", () => {
      const r = requestedRange("16m", now);
      expect(r.requestedStart).toBe(r.earliest);
      expect(r.earliest).toBe("2025-08-04");
      expect(r.historyClamped).toBe(false);
    });
    it("clamps windows that reach beyond 16 months of history", () => {
      const r = requestedRange("9999" as never, now);
      expect(r.historyClamped).toBe(true);
      expect(r.requestedStart).toBe(r.earliest);
    });
  });

  describe("newestDate", () => {
    it("returns null for an empty list", () => {
      expect(newestDate([])).toBeNull();
    });
    it("returns the latest ISO date regardless of order", () => {
      expect(newestDate(["2026-01-02", "2026-03-01", "2025-12-31"])).toBe(
        "2026-03-01",
      );
    });
    it("works with a single entry", () => {
      expect(newestDate(["2026-01-02"])).toBe("2026-01-02");
    });
  });

  describe("dateLabel", () => {
    it("returns an em dash for empty values", () => {
      expect(dateLabel(null)).toBe("—");
      expect(dateLabel(undefined)).toBe("—");
      expect(dateLabel("")).toBe("—");
    });
    it("trims timestamps to the date", () => {
      expect(dateLabel("2026-01-05T10:00:00.000Z")).toBe("2026-01-05");
    });
    it("returns unrecognised values as written", () => {
      expect(dateLabel("yesterday")).toBe("yesterday");
    });
  });

  describe("formatIst", () => {
    it("shows an em dash for empty values", () => {
      expect(formatIst(null)).toBe("—");
      expect(formatIst(undefined)).toBe("—");
      expect(formatIst("")).toBe("—");
    });
    it("returns an unparseable value as written", () => {
      expect(formatIst("not a date")).toBe("not a date");
    });
    it("converts to IST across the day boundary", () => {
      // 20:00 UTC on 31 Dec is 01:30 IST on 1 Jan
      const out = formatIst("2026-12-31T20:00:00Z");
      expect(out).toMatch(/1 Jan 2027/);
      expect(out).toMatch(/1:30/);
      expect(out.endsWith(" IST")).toBe(true);
    });
  });
});

describe("seo format", () => {
  it("formatInt uses Indian grouping and rounds", () => {
    expect(formatInt(1234567)).toBe("12,34,567");
    expect(formatInt(999.5)).toBe("1,000");
    expect(formatInt(0)).toBe("0");
    expect(formatInt(-1234.4)).toBe("-1,234");
  });
  it("formatCtr converts ratios to percentages", () => {
    expect(formatCtr(0.1234)).toBe("12.3%");
    expect(formatCtr(0)).toBe("0.0%");
    expect(formatCtr(1)).toBe("100.0%");
  });
  it("formatCtr and formatPosition show an em dash for missing values", () => {
    for (const v of [null, undefined, NaN]) {
      expect(formatCtr(v)).toBe("—");
      expect(formatPosition(v)).toBe("—");
    }
  });
  it("formatPosition keeps one decimal, including zero", () => {
    expect(formatPosition(4)).toBe("4.0");
    expect(formatPosition(0)).toBe("0.0");
    expect(formatPosition(12.345)).toBe("12.3");
  });
  it("formatShare keeps one decimal", () => {
    expect(formatShare(33.333)).toBe("33.3%");
    expect(formatShare(0)).toBe("0.0%");
  });
});

describe("seo display", () => {
  const rows = [
    { label: "b", clicks: 5, impressions: 10, ctr: 0.5, position: 2 },
    { label: "a", clicks: 5, impressions: 20, ctr: 0.25, position: 8 },
    { label: "c", clicks: 9, impressions: 5, ctr: 1, position: 1 },
  ];
  const label = (r: (typeof rows)[number]) => r.label;

  it("sorts by metric in both directions", () => {
    expect(sortByMetric(rows, "clicks", "desc", label).map(label)).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(sortByMetric(rows, "position", "asc", label).map(label)).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
  it("breaks metric ties alphabetically regardless of direction", () => {
    expect(sortByMetric(rows, "clicks", "asc", label).map(label)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(sortByMetric(rows, "clicks", "desc", label).slice(1).map(label)).toEqual(
      ["a", "b"],
    );
  });
  it("sorts by label ascending and descending", () => {
    expect(sortByMetric(rows, "label", "asc", label).map(label)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(sortByMetric(rows, "label", "desc", label).map(label)).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
  it("handles empty and single-item lists without mutating input", () => {
    expect(sortByMetric([], "clicks", "asc", label)).toEqual([]);
    const one = [rows[0]];
    const sorted = sortByMetric(one, "clicks", "asc", label);
    expect(sorted).toEqual(one);
    expect(sorted).not.toBe(one);
  });

  it("tones", () => {
    expect(errorTone(0)).toBe("neutral");
    expect(errorTone(1)).toBe("bad");
    expect(warningTone(0)).toBe("neutral");
    expect(warningTone(3)).toBe("warn");
    expect(fileStateTone("present")).toBe("good");
    expect(fileStateTone("missing")).toBe("bad");
    expect(fileStateTone("redirected")).toBe("info");
    expect(fileStateTone("unexpected")).toBe("warn");
    expect(fileStateTone("unreachable")).toBe("warn");
  });

  it("positionBand uses inclusive upper boundaries", () => {
    expect(positionBand(0)).toBe("top");
    expect(positionBand(3)).toBe("top");
    expect(positionBand(3.01)).toBe("strong");
    expect(positionBand(10)).toBe("strong");
    expect(positionBand(10.01)).toBe("mid");
    expect(positionBand(20)).toBe("mid");
    expect(positionBand(20.01)).toBe("low");
    expect(positionBand(500)).toBe("low");
  });

  it("impressionShare avoids dividing by zero", () => {
    expect(impressionShare(5, 0)).toBe(0);
    expect(impressionShare(0, 100)).toBe(0);
    expect(impressionShare(25, 100)).toBe(25);
  });

  it("deviceName is case-insensitive and passes unknown devices through", () => {
    expect(deviceName("DESKTOP")).toBe("Desktop");
    expect(deviceName("mobile")).toBe("Mobile");
    expect(deviceName("Tablet")).toBe("Tablet");
    expect(deviceName("tv")).toBe("tv");
  });

  it("country names are case- and whitespace-insensitive with passthrough", () => {
    expect(countryName("IND")).toBe("India");
    expect(countryName(" ind ")).toBe("India");
    expect(countryLabel("usa")).toBe("United States");
    expect(countryName("ZZZ")).toBe("ZZZ");
    expect(countryName("")).toBe("");
  });
});

describe("seo types helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("pageLabel maps known paths and passes unknown ones through", () => {
    expect(pageLabel("/")).toBe("Home");
    expect(pageLabel("/terms")).toBe("Terms");
    expect(pageLabel("/nope")).toBe("/nope");
    expect(pageLabel("")).toBeNull();
    expect(pageLabel(null)).toBeNull();
    expect(pageLabel(undefined)).toBeNull();
  });

  it("pageUrl builds absolute URLs and tolerates a missing slash", () => {
    expect(pageUrl("/")).toBe("https://madhavam.ewdevelopers.com/");
    expect(pageUrl("/contact")).toBe("https://madhavam.ewdevelopers.com/contact");
    expect(pageUrl("contact")).toBe("https://madhavam.ewdevelopers.com/contact");
  });

  it("gscSiteUrl adds a trailing slash to bare origins only", () => {
    vi.stubEnv("GSC_SITE_URL", "https://example.com");
    expect(gscSiteUrl()).toBe("https://example.com/");
    vi.stubEnv("GSC_SITE_URL", "https://example.com/");
    expect(gscSiteUrl()).toBe("https://example.com/");
    vi.stubEnv("GSC_SITE_URL", "https://example.com/blog");
    expect(gscSiteUrl()).toBe("https://example.com/blog");
    vi.stubEnv("GSC_SITE_URL", "sc-domain:example.com");
    expect(gscSiteUrl()).toBe("sc-domain:example.com");
    vi.stubEnv("GSC_SITE_URL", "  https://padded.com  ");
    expect(gscSiteUrl()).toBe("https://padded.com/");
  });

  it("gscSiteUrl falls back to the default when unset or blank", () => {
    vi.stubEnv("GSC_SITE_URL", "");
    expect(gscSiteUrl()).toBe("https://madhavam.ewdevelopers.com/");
  });

  it("liveOrigin strips the slash, and falls back for domain properties", () => {
    vi.stubEnv("GSC_SITE_URL", "https://example.com");
    expect(liveOrigin()).toBe("https://example.com");
    vi.stubEnv("GSC_SITE_URL", "sc-domain:example.com");
    expect(liveOrigin()).toBe("https://madhavam.ewdevelopers.com");
  });
});
