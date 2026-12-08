import { afterEach, describe, expect, it, vi } from "vitest";
import { OutreachInput, toOutreachRow } from "@/lib/seo/outreach";
import {
  isSectionKey,
  parseFileCheck,
  parsePageCheck,
  readRefreshToken,
  sectionVisibility,
  toPublicSettings,
  type SettingsRecord,
} from "@/lib/seo/settings";
import { encryptSecret } from "@/lib/seo/crypto";
import { SECTION_KEYS } from "@/lib/seo/types";

const base = {
  platform: "linkedin",
  date: "2026-12-01",
  postedUrl: "https://example.com/post",
};

describe("OutreachInput", () => {
  it("accepts a minimal valid entry and fills defaults", () => {
    const parsed = OutreachInput.parse(base);
    expect(parsed).toMatchObject({
      pagePath: "",
      shortTitle: "",
      ourPage: "",
      notes: "",
    });
  });

  it("trims text fields", () => {
    const parsed = OutreachInput.parse({
      ...base,
      postedUrl: "  https://example.com/x  ",
      shortTitle: "  Title  ",
      notes: "  note  ",
    });
    expect(parsed.postedUrl).toBe("https://example.com/x");
    expect(parsed.shortTitle).toBe("Title");
    expect(parsed.notes).toBe("note");
  });

  it("rejects an unknown platform", () => {
    expect(OutreachInput.safeParse({ ...base, platform: "myspace" }).success).toBe(false);
    expect(OutreachInput.safeParse({ ...base, platform: "" }).success).toBe(false);
  });

  it.each(["2026-1-1", "01-12-2026", "2026/12/01", "", "tomorrow", "2026-12-01T00:00"])(
    "rejects malformed date %j",
    (date) => {
      expect(OutreachInput.safeParse({ ...base, date }).success).toBe(false);
    },
  );

  it.each(["2026-02-30", "2026-13-01", "2026-00-10", "2026-04-31"])(
    "rejects an impossible calendar date %j",
    (date) => {
      expect(OutreachInput.safeParse({ ...base, date }).success).toBe(false);
    },
  );

  it("accepts a real leap-day and rejects a non-leap one", () => {
    expect(OutreachInput.safeParse({ ...base, date: "2024-02-29" }).success).toBe(true);
    expect(OutreachInput.safeParse({ ...base, date: "2026-02-29" }).success).toBe(false);
  });

  it.each([
    "ftp://example.com/x",
    "javascript:alert(1)",
    "example.com/post",
    "",
    "   ",
    "//example.com",
    "data:text/html,hi",
  ])("rejects non-http postedUrl %j", (postedUrl) => {
    expect(OutreachInput.safeParse({ ...base, postedUrl }).success).toBe(false);
  });

  it("requires postedUrl", () => {
    expect(
      OutreachInput.safeParse({
        platform: base.platform,
        date: base.date,
      }).success,
    ).toBe(false);
  });

  it("allows an empty ourPage but rejects an invalid one", () => {
    expect(OutreachInput.safeParse({ ...base, ourPage: "" }).success).toBe(true);
    expect(OutreachInput.safeParse({ ...base, ourPage: "nope" }).success).toBe(false);
    expect(
      OutreachInput.safeParse({ ...base, ourPage: "https://madhavam.ewdevelopers.com/" })
        .success,
    ).toBe(true);
  });

  it("only allows known site pages for pagePath", () => {
    expect(OutreachInput.safeParse({ ...base, pagePath: "/contact" }).success).toBe(true);
    expect(OutreachInput.safeParse({ ...base, pagePath: "" }).success).toBe(true);
    const bad = OutreachInput.safeParse({ ...base, pagePath: "/admin" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].path).toEqual(["pagePath"]);
  });

  it("enforces title and notes length limits at the boundary", () => {
    expect(OutreachInput.safeParse({ ...base, shortTitle: "x".repeat(160) }).success).toBe(true);
    expect(OutreachInput.safeParse({ ...base, shortTitle: "x".repeat(161) }).success).toBe(false);
    expect(OutreachInput.safeParse({ ...base, notes: "x".repeat(2000) }).success).toBe(true);
    expect(OutreachInput.safeParse({ ...base, notes: "x".repeat(2001) }).success).toBe(false);
  });

  it("rejects non-string field types", () => {
    expect(OutreachInput.safeParse({ ...base, notes: 5 }).success).toBe(false);
    expect(OutreachInput.safeParse(null).success).toBe(false);
    expect(OutreachInput.safeParse(undefined).success).toBe(false);
  });
});

describe("toOutreachRow", () => {
  const id = { toString: () => "abc123" };

  it("maps a full entry", () => {
    expect(
      toOutreachRow({
        _id: id,
        platform: "quora",
        date: "2026-12-01T00:00:00.000Z",
        shortTitle: "T",
        pagePath: "/terms",
        ourPage: "https://a.com/",
        postedUrl: "https://b.com/",
        notes: "n",
      }),
    ).toEqual({
      id: "abc123",
      platform: "quora",
      platformLabel: "Quora",
      date: "2026-12-01",
      shortTitle: "T",
      pagePath: "/terms",
      pageLabel: "Terms",
      ourPage: "https://a.com/",
      postedUrl: "https://b.com/",
      notes: "n",
    });
  });

  it("falls back for missing or null fields", () => {
    expect(toOutreachRow({ _id: id })).toEqual({
      id: "abc123",
      platform: "other",
      platformLabel: "Other",
      date: null,
      shortTitle: null,
      pagePath: null,
      pageLabel: null,
      ourPage: null,
      postedUrl: "",
      notes: null,
    });
  });

  it("uses the raw platform for an unrecognised value", () => {
    const row = toOutreachRow({ _id: id, platform: "mastodon" });
    expect(row.platformLabel).toBe("mastodon");
  });

  it("treats empty strings as missing", () => {
    const row = toOutreachRow({
      _id: id,
      shortTitle: "",
      notes: "",
      ourPage: "",
      pagePath: "",
      date: "",
    });
    expect(row).toMatchObject({
      shortTitle: null,
      notes: null,
      ourPage: null,
      pagePath: null,
      date: null,
    });
  });
});

describe("sectionVisibility", () => {
  it("shows every section by default", () => {
    for (const doc of [{}, { sections: null }, { sections: {} }]) {
      const vis = sectionVisibility(doc);
      expect(Object.keys(vis).sort()).toEqual([...SECTION_KEYS].sort());
      expect(Object.values(vis).every(Boolean)).toBe(true);
    }
  });

  it("hides only sections that are explicitly false", () => {
    const vis = sectionVisibility({
      sections: { topPages: false, files: undefined, outreach: true },
    });
    expect(vis.topPages).toBe(false);
    expect(vis.files).toBe(true);
    expect(vis.outreach).toBe(true);
  });

  it("ignores unknown keys", () => {
    const vis = sectionVisibility({ sections: { bogus: false } as never });
    expect("bogus" in vis).toBe(false);
  });
});

describe("isSectionKey", () => {
  it("accepts known keys only", () => {
    expect(isSectionKey("topPages")).toBe(true);
    expect(isSectionKey("TOPPAGES")).toBe(false);
    expect(isSectionKey("")).toBe(false);
    expect(isSectionKey("__proto__")).toBe(false);
    expect(isSectionKey("constructor")).toBe(false);
  });
});

describe("toPublicSettings", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const record = (over: Partial<SettingsRecord> = {}): SettingsRecord => ({
    googleRefreshTokenEnc: "",
    googleConnected: false,
    googleConnectedAt: null,
    propertyAccess: false,
    lastFetchAt: null,
    lastFinalDate: null,
    lastConnectionError: null,
    sections: sectionVisibility({}),
    fileCheck: null,
    pageCheck: null,
    ...over,
  });

  it("never exposes the encrypted token", () => {
    const out = toPublicSettings(
      record({ googleRefreshTokenEnc: "v1.secret", googleConnected: true }),
    );
    expect(JSON.stringify(out)).not.toContain("secret");
  });

  it("is not connected without a stored token even if flagged connected", () => {
    const out = toPublicSettings(record({ googleConnected: true, propertyAccess: true }));
    expect(out.connected).toBe(false);
    expect(out.propertyReady).toBe(false);
  });

  it("is connected but not property-ready without property access", () => {
    const out = toPublicSettings(
      record({ googleRefreshTokenEnc: "v1.x", googleConnected: true }),
    );
    expect(out.connected).toBe(true);
    expect(out.propertyReady).toBe(false);
  });

  it("is property-ready when token, connection and access are all present", () => {
    const out = toPublicSettings(
      record({
        googleRefreshTokenEnc: "v1.x",
        googleConnected: true,
        propertyAccess: true,
      }),
    );
    expect(out.propertyReady).toBe(true);
  });

  it("is not configured without Google env vars", () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    vi.stubEnv("GOOGLE_REDIRECT_URI", "");
    expect(toPublicSettings(record()).configured).toBe(false);
  });

  it("normalises empty strings to null", () => {
    const out = toPublicSettings(record({ lastFinalDate: "", lastConnectionError: "" }));
    expect(out.lastFinalDate).toBeNull();
    expect(out.lastConnectionError).toBeNull();
  });
});

describe("readRefreshToken", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const settings = (enc: string) => ({ googleRefreshTokenEnc: enc }) as SettingsRecord;

  it("returns no token and not unreadable when nothing is stored", () => {
    expect(readRefreshToken(settings(""))).toEqual({ token: null, unreadable: false });
  });

  it("decrypts a stored token", () => {
    vi.stubEnv("GSC_TOKEN_KEY", Buffer.alloc(32, 3).toString("base64"));
    expect(readRefreshToken(settings(encryptSecret("rt-123")))).toEqual({
      token: "rt-123",
      unreadable: false,
    });
  });

  it("reports unreadable for corrupt payloads or a rotated key", () => {
    vi.stubEnv("GSC_TOKEN_KEY", Buffer.alloc(32, 3).toString("base64"));
    const enc = encryptSecret("rt-123");
    expect(readRefreshToken(settings("garbage"))).toEqual({
      token: null,
      unreadable: true,
    });
    vi.stubEnv("GSC_TOKEN_KEY", Buffer.alloc(32, 4).toString("base64"));
    expect(readRefreshToken(settings(enc))).toEqual({ token: null, unreadable: true });
  });

  it("reports unreadable when the key is missing", () => {
    vi.stubEnv("GSC_TOKEN_KEY", Buffer.alloc(32, 3).toString("base64"));
    const enc = encryptSecret("rt");
    vi.stubEnv("GSC_TOKEN_KEY", "");
    expect(readRefreshToken(settings(enc)).unreadable).toBe(true);
  });
});

describe("parseFileCheck", () => {
  const good = {
    path: "/robots.txt",
    url: "https://x/robots.txt",
    detail: "ok",
    state: "present",
  };

  it.each([null, undefined, "str", 5, [], {}, { checkedAt: 1, results: [] }, { checkedAt: "t" }])(
    "returns null for invalid input %j",
    (value) => {
      expect(parseFileCheck(value)).toBeNull();
    },
  );

  it("keeps valid results and drops malformed ones", () => {
    const parsed = parseFileCheck({
      checkedAt: "2026-01-01T00:00:00Z",
      results: [
        good,
        null,
        "x",
        { ...good, state: "weird" },
        { ...good, path: 5 },
        { path: "/a" },
      ],
    });
    expect(parsed).toEqual({ checkedAt: "2026-01-01T00:00:00Z", results: [good] });
  });

  it("accepts an empty results list", () => {
    expect(parseFileCheck({ checkedAt: "t", results: [] })).toEqual({
      checkedAt: "t",
      results: [],
    });
  });

  it("accepts every valid state", () => {
    for (const state of ["present", "redirected", "missing", "unexpected", "unreachable"]) {
      expect(parseFileCheck({ checkedAt: "t", results: [{ ...good, state }] })?.results).toHaveLength(1);
    }
  });
});

describe("parsePageCheck", () => {
  it.each([null, undefined, "x", 1, {}, { checkedAt: "t" }, { rows: [] }, { checkedAt: "t", rows: "no" }])(
    "returns null for invalid input %j",
    (value) => {
      expect(parsePageCheck(value)).toBeNull();
    },
  );

  it("parses rows, dropping bad rows and issues, and defaults checked and error", () => {
    const parsed = parsePageCheck({
      checkedAt: "t",
      rows: [
        {
          url: "https://x/",
          path: "/",
          title: "Home",
          issues: [{ code: "a", note: "n" }, { code: 1, note: "n" }, null, "x"],
        },
        { url: "https://x/c", path: "/c", title: 5, issues: "bad" },
        { url: 5, path: "/z" },
        null,
        "str",
      ],
    });
    expect(parsed).toEqual({
      checkedAt: "t",
      error: null,
      checked: 2,
      rows: [
        { url: "https://x/", path: "/", title: "Home", issues: [{ code: "a", note: "n" }] },
        { url: "https://x/c", path: "/c", title: null, issues: [] },
      ],
    });
  });

  it("keeps a numeric checked count and a string error", () => {
    const parsed = parsePageCheck({ checkedAt: "t", rows: [], checked: 7, error: "boom" });
    expect(parsed).toMatchObject({ checked: 7, error: "boom" });
  });

  it("ignores a non-numeric checked and non-string error", () => {
    const parsed = parsePageCheck({ checkedAt: "t", rows: [], checked: "7", error: 5 });
    expect(parsed).toMatchObject({ checked: 0, error: null });
  });
});
