import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/seo/crypto";
import { formatIst, todayPt } from "@/lib/seo/dates";
import {
  countryLabel,
  errorTone,
  fileStateTone,
  positionBand,
  sortByMetric,
  warningTone,
} from "@/lib/seo/display";
import { reportSheets } from "@/lib/seo/exportReport";
import { classifyFileResponse, FILE_CHECKS, checkLiveFiles } from "@/lib/seo/files";
import { formatInt } from "@/lib/seo/format";
import {
  extractPageSignals,
  pageIssues,
  sitemapLocs,
  urlsMatch,
} from "@/lib/seo/pageCheck";
import { fileRefreshPlan, gscRefreshPlan, pageRefreshPlan } from "@/lib/seo/refreshPlan";
import { FILE_CACHE_MS, GSC_REFRESH_MIN_MS, type DashboardData } from "@/lib/seo/types";

const row = (
  label: string,
  clicks: number,
  impressions = 10,
  ctr = 0.1,
  position = 4,
) => ({ label, clicks, impressions, ctr, position });

describe("SEO helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GSC_TOKEN_KEY;
  });

  it("plans Search Console and file refreshes", () => {
    const now = 1_000_000;
    expect(gscRefreshPlan(null, now, false)).toBe("missing");
    expect(gscRefreshPlan("nope", now, false)).toBe("missing");
    expect(gscRefreshPlan(new Date(now - 1000).toISOString(), now, false)).toBe("fresh");
    expect(
      gscRefreshPlan(new Date(now - GSC_REFRESH_MIN_MS).toISOString(), now, false),
    ).toBe("refresh");
    expect(gscRefreshPlan(new Date(now).toISOString(), now, true)).toBe("refresh");
    expect(fileRefreshPlan(null, now)).toBe("refresh");
    expect(fileRefreshPlan(new Date(now - 1000).toISOString(), now)).toBe("fresh");
    expect(fileRefreshPlan(new Date(now - FILE_CACHE_MS).toISOString(), now)).toBe(
      "refresh",
    );
    expect(pageRefreshPlan(new Date(now - 1000).toISOString(), now)).toBe("fresh");
  });

  it("sorts metric rows without changing the input", () => {
    const rows = [row("b", 1, 5, 0.2, 8), row("a", 3, 9, 0.1, 2)];
    const before = rows.map((item) => item.clicks);
    const byClicks = sortByMetric(rows, "clicks", "desc", (item) => item.label);
    expect(byClicks.map((item) => item.label)).toEqual(["a", "b"]);
    expect(rows.map((item) => item.clicks)).toEqual(before);
    const byLabel = sortByMetric(rows, "label", "asc", (item) => item.label);
    expect(byLabel.map((item) => item.label)).toEqual(["a", "b"]);
    const byPosition = sortByMetric(rows, "position", "asc", (item) => item.label);
    expect(byPosition.map((item) => item.label)).toEqual(["a", "b"]);
  });

  it("maps tones, position bands, countries, and Indian numbers", () => {
    expect(errorTone(0)).toBe("neutral");
    expect(errorTone(2)).toBe("bad");
    expect(warningTone(1)).toBe("warn");
    expect(fileStateTone("present")).toBe("good");
    expect(fileStateTone("missing")).toBe("bad");
    expect(fileStateTone("redirected")).toBe("info");
    expect(fileStateTone("unexpected")).toBe("warn");
    expect(positionBand(1)).toBe("top");
    expect(positionBand(3)).toBe("top");
    expect(positionBand(4)).toBe("strong");
    expect(positionBand(10)).toBe("strong");
    expect(positionBand(11)).toBe("mid");
    expect(positionBand(20)).toBe("mid");
    expect(positionBand(21)).toBe("low");
    expect(countryLabel("usa")).toBe("United States");
    expect(countryLabel("ind")).toBe("India");
    expect(countryLabel("zzz")).toBe("zzz");
    expect(formatInt(1234567)).toBe("12,34,567");
  });

  it("keeps Search Console dates in Pacific Time and our timestamps in IST", () => {
    expect(todayPt(new Date("2026-12-05T07:30:00Z"))).toBe("2026-12-04");
    expect(todayPt(new Date("2026-12-05T08:30:00Z"))).toBe("2026-12-05");
    expect(formatIst("2026-12-04T18:30:00.000Z")).toMatch(/IST$/);
    expect(formatIst("2026-12-04T18:30:00.000Z")).toContain("2026");
  });

  it("encrypts the refresh token and rejects a bad key", () => {
    process.env.GSC_TOKEN_KEY = Buffer.alloc(32, 7).toString("base64");
    const cipher = encryptSecret("refresh-token");
    expect(cipher).not.toContain("refresh-token");
    expect(decryptSecret(cipher)).toBe("refresh-token");
    process.env.GSC_TOKEN_KEY = Buffer.alloc(32, 9).toString("base64");
    expect(() => decryptSecret(cipher)).toThrow();
    process.env.GSC_TOKEN_KEY = "too-short";
    expect(() => encryptSecret("x")).toThrow(/32 bytes/);
  });

  it("classifies live file responses", () => {
    const robots = FILE_CHECKS[0].accept;
    const llms = FILE_CHECKS[2].accept;
    expect(classifyFileResponse(404, null, "", "", robots).state).toBe("missing");
    expect(classifyFileResponse(301, "/home", "", "", robots).state).toBe("redirected");
    expect(
      classifyFileResponse(200, null, "User-agent: *\n", "text/plain", robots).state,
    ).toBe("present");
    expect(classifyFileResponse(500, null, "", "", robots).state).toBe("unexpected");
    expect(
      classifyFileResponse(200, null, "<html></html>", "text/html", llms).state,
    ).toBe("unexpected");
  });

  it("checks the four live files through a mocked fetch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = String(input);
        if (url.endsWith("/robots.txt")) {
          return new Response("User-agent: *\nSitemap: /sitemap.xml\n", {
            status: 200,
            headers: { "content-type": "text/plain" },
          });
        }
        if (url.endsWith("/sitemap.xml")) {
          return new Response("<urlset></urlset>", { status: 200 });
        }
        if (url.endsWith("/llms.txt")) {
          return new Response("", { status: 404 });
        }
        return new Response(null, { status: 302, headers: { location: "/gone" } });
      }),
    );
    const results = await checkLiveFiles();
    expect(results.map((file) => [file.path, file.state])).toEqual([
      ["/robots.txt", "present"],
      ["/sitemap.xml", "present"],
      ["/llms.txt", "missing"],
      ["/agents.md", "redirected"],
    ]);
  });

  it("flags page SEO issues and reads sitemap addresses", () => {
    const healthyTitle = "Madhavam gated plots in Ghaziabad NCR";
    const healthyDescription = "B".repeat(90);
    const healthy = `<title>${healthyTitle}</title>
      <meta name="description" content="${healthyDescription}">
      <link rel="canonical" href="https://madhavam.ewdevelopers.com/contact">
      <meta property="og:image" content="https://madhavam.ewdevelopers.com/og.png">
      <script type="application/ld+json">{"@type":"WebPage"}</script>`;
    expect(
      pageIssues(
        extractPageSignals(healthy),
        "https://madhavam.ewdevelopers.com/contact",
      ),
    ).toEqual([]);
    expect(healthyTitle.length).toBeGreaterThanOrEqual(30);
    expect(healthyTitle.length).toBeLessThanOrEqual(60);

    const weak = `<title>Hi</title>
      <meta name="description" content="Too short">
      <meta name="robots" content="noindex, nofollow">
      <link rel="canonical" href="https://example.com/other">`;
    const codes = pageIssues(
      extractPageSignals(weak),
      "https://madhavam.ewdevelopers.com/",
    ).map((issue) => issue.code);
    expect(codes).toEqual([
      "title-short",
      "description-short",
      "canonical-mismatch",
      "og-image-missing",
      "jsonld-missing",
      "noindex-in-sitemap",
    ]);

    const long = `<title>${"T".repeat(70)}</title>
      <meta name="description" content="${"D".repeat(170)}">
      <link rel="canonical" href="/contact">
      <meta property="og:image" content="/og.png">
      <script type="application/ld+json">{}</script>`;
    expect(
      pageIssues(
        extractPageSignals(long),
        "https://madhavam.ewdevelopers.com/contact",
      ).map((issue) => issue.code),
    ).toEqual(["title-long", "description-long"]);

    expect(urlsMatch("https://Madhavam.ewdevelopers.com/contact/", "https://madhavam.ewdevelopers.com/contact")).toBe(true);
    expect(
      sitemapLocs("<urlset><loc>https://madhavam.ewdevelopers.com/</loc><loc> https://madhavam.ewdevelopers.com/contact </loc></urlset>"),
    ).toEqual([
      "https://madhavam.ewdevelopers.com/",
      "https://madhavam.ewdevelopers.com/contact",
    ]);
  });

  it("leaves turned-off sections out of the download", () => {
    const data: DashboardData = {
      generatedAt: "2026-12-04T18:30:00.000Z",
      refresh: { gsc: false, files: false, pages: false },
      sections: {
        searchConsole: false,
        topPages: false,
        pageSeo: false,
        files: false,
        outreach: false,
      },
      gsc: null,
      pageSeo: null,
      files: null,
      outreach: null,
    };
    expect(reportSheets(data).map((sheet) => sheet.name)).toEqual(["Summary"]);
    const withOutreach: DashboardData = {
      ...data,
      sections: { ...data.sections, outreach: true },
      outreach: {
        total: 1,
        rows: [
          {
            id: "1",
            platform: "linkedin",
            platformLabel: "LinkedIn",
            date: "2026-12-01",
            shortTitle: "Walkthrough",
            pagePath: "/",
            pageLabel: "Home",
            ourPage: "https://madhavam.ewdevelopers.com/",
            postedUrl: "https://www.linkedin.com/posts/example",
            notes: null,
          },
        ],
      },
    };
    expect(reportSheets(withOutreach).map((sheet) => sheet.name)).toEqual([
      "Summary",
      "Outreach",
    ]);
  });
});
