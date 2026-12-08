import { GscReport as GscReportModel } from "@/models";
import { connectDb } from "@/lib/db";
import { addDays, eachDate, newestDate, requestedRange } from "./dates";
import { checkLiveFiles } from "./files";
import {
  GoogleApiError,
  googleConfigured,
  listSitemaps,
  refreshAccessToken,
  searchAnalytics,
  type AnalyticsRow,
} from "./google";
import { loadOutreach } from "./outreach";
import { checkLivePages } from "./pageCheck";
import { fileRefreshPlan, gscRefreshPlan, pageRefreshPlan } from "./refreshPlan";
import {
  loadSettings,
  parseFileCheck,
  parsePageCheck,
  readRefreshToken,
  saveSettings,
  sectionVisibility,
  type SettingsRecord,
} from "./settings";
import {
  gscSiteUrl,
  PAGE_ROW_LIMIT,
  TOP_ROW_LIMIT,
  type DashboardData,
  type DashboardRefresh,
  type DatePoint,
  type DimensionNotes,
  type FileCheck,
  type GscReport,
  type MetricRow,
  type PageCheckSnapshot,
  type RangePreset,
  type SearchType,
  type SitemapRow,
  type Totals,
} from "./types";

type StoredReport = Omit<
  GscReport,
  "status" | "message" | "fetchedAt" | "fromCache" | "stale"
>;

const emptyNotes = (): DimensionNotes => ({
  queries: null,
  countries: null,
  devices: null,
  pages: null,
});

const metric = (row: AnalyticsRow, label: string): MetricRow => ({
  label,
  clicks: row.clicks || 0,
  impressions: row.impressions || 0,
  ctr: row.ctr || 0,
  position: row.position || 0,
});

const datePoints = (rows: AnalyticsRow[]): DatePoint[] =>
  rows
    .filter((row) => row.keys?.[0])
    .map((row) => ({
      date: row.keys![0],
      clicks: row.clicks || 0,
      impressions: row.impressions || 0,
      ctr: row.impressions ? row.ctr || 0 : null,
      position: row.impressions ? (row.position ?? null) : null,
    }));

const fillDates = (start: string, end: string, rows: DatePoint[]): DatePoint[] => {
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return eachDate(start, end).map((date) => {
    const row = byDate.get(date);
    if (row) return row;
    return { date, clicks: 0, impressions: 0, ctr: null, position: null };
  });
};

const totalsFrom = (rows: AnalyticsRow[]): Totals | null => {
  const row = rows[0];
  if (!row) return null;
  const impressions = row.impressions || 0;
  return {
    clicks: row.clicks || 0,
    impressions,
    ctr: impressions ? row.ctr || 0 : 0,
    position: impressions ? row.position || 0 : 0,
  };
};

const totalsFromSeries = (points: DatePoint[]): Totals | null => {
  let clicks = 0;
  let impressions = 0;
  let weighted = 0;
  for (const point of points) {
    clicks += point.clicks;
    impressions += point.impressions;
    if (point.position != null && point.impressions) {
      weighted += point.position * point.impressions;
    }
  }
  if (!clicks && !impressions) return null;
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    position: impressions ? weighted / impressions : 0,
  };
};

const cacheKeyFor = (
  property: string,
  searchType: SearchType,
  start: string,
  end: string,
) => `${property}|${searchType}|${start}|${end}`;

const inflightGsc = new Map<string, Promise<GscReport>>();

export type DashboardMode =
  | { kind: "view" }
  | { kind: "background"; force: boolean }
  | { kind: "export" };

const noRefresh: DashboardRefresh = { gsc: false, files: false, pages: false };

type CachedDoc = {
  fetchedAt?: Date | string;
  report?: StoredReport;
  searchType?: string;
};

const asIso = (value: Date | string | null | undefined) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const readCache = async (cacheKey: string) => {
  await connectDb();
  return GscReportModel.findOne({ cacheKey }).lean<CachedDoc | null>();
};

const readLatestCache = async (property: string, searchType: SearchType) => {
  await connectDb();
  const docs = await GscReportModel.find({ property })
    .sort({ fetchedAt: -1 })
    .limit(8)
    .lean<CachedDoc[]>();
  return docs.find((doc) => doc.report?.searchType === searchType) || docs[0];
};

const writeCache = async (
  cacheKey: string,
  property: string,
  searchType: SearchType,
  report: StoredReport,
) => {
  await connectDb();
  const fetchedAt = new Date();
  await GscReportModel.findOneAndUpdate(
    { cacheKey },
    { $set: { property, searchType, fetchedAt, report } },
    { upsert: true },
  );
  return fetchedAt.toISOString();
};

const emptyReport = (
  property: string,
  searchType: SearchType,
  start: string,
  end: string,
  historyClamped: boolean,
): StoredReport => ({
  property,
  searchType,
  requestedStart: start,
  requestedEnd: end,
  finalThrough: null,
  unpublished: null,
  historyClamped,
  totals: null,
  byDate: [],
  queries: [],
  countries: [],
  devices: [],
  sitemaps: [],
  sitemapError: null,
  topPages: [],
  dimensionNotes: emptyNotes(),
  pageRowLimit: PAGE_ROW_LIMIT,
});

const queryRows = (
  token: string,
  property: string,
  searchType: SearchType,
  start: string,
  end: string,
  dimensions: string[] | undefined,
  rowLimit: number,
) =>
  searchAnalytics(token, property, {
    startDate: start,
    endDate: end,
    type: searchType,
    dimensions,
    rowLimit,
  });

const dimensionNote = (label: string, error: unknown) => {
  if (error instanceof GoogleApiError && error.status === 400) {
    return `${label} is not available for this search type.`;
  }
  if (error instanceof GoogleApiError) {
    return `${label} could not be loaded (${error.message}).`;
  }
  return `${label} could not be loaded.`;
};

const settle = async (label: string, run: () => Promise<AnalyticsRow[]>) => {
  try {
    return { rows: await run(), note: null as string | null };
  } catch (error) {
    return { rows: [] as AnalyticsRow[], note: dimensionNote(label, error) };
  }
};

const buildFresh = async (
  token: string,
  property: string,
  searchType: SearchType,
  start: string,
  end: string,
  historyClamped: boolean,
): Promise<StoredReport> => {
  const report = emptyReport(property, searchType, start, end, historyClamped);

  const [dateRows, sitemapResult] = await Promise.all([
    queryRows(token, property, searchType, start, end, ["date"], 1000),
    listSitemaps(token, property).then(
      (rows) => ({ rows: rows as SitemapRow[], error: null as string | null }),
      (error: unknown) => ({
        rows: [] as SitemapRow[],
        error:
          error instanceof GoogleApiError
            ? `Search Console did not return the sitemap list (${error.status}). This is not the same as the file being missing.`
            : "Search Console did not return the sitemap list. This is not the same as the file being missing.",
      }),
    ),
  ]);

  report.sitemaps = sitemapResult.rows.filter((row) => row.path);
  report.sitemapError = sitemapResult.error;

  const inRange = datePoints(dateRows).filter(
    (row) => row.date >= start && row.date <= end,
  );
  const finalThrough = newestDate(inRange.map((row) => row.date));

  if (!finalThrough) {
    const earliest = requestedRange("16m").requestedStart;
    if (start > earliest) {
      const history = await queryRows(
        token,
        property,
        searchType,
        earliest,
        end,
        ["date"],
        1000,
      );
      report.finalThrough = newestDate(datePoints(history).map((row) => row.date));
    }
    return report;
  }

  report.finalThrough = finalThrough;
  report.unpublished =
    end > finalThrough ? { from: addDays(finalThrough, 1), to: end } : null;
  report.byDate = fillDates(
    start,
    finalThrough,
    inRange.filter((row) => row.date <= finalThrough),
  );

  const [totals, queries, countries, devices, pages] = await Promise.all([
    settle("Totals", () =>
      queryRows(token, property, searchType, start, finalThrough, undefined, 1),
    ),
    settle("Queries", () =>
      queryRows(
        token,
        property,
        searchType,
        start,
        finalThrough,
        ["query"],
        TOP_ROW_LIMIT,
      ),
    ),
    settle("Countries", () =>
      queryRows(
        token,
        property,
        searchType,
        start,
        finalThrough,
        ["country"],
        TOP_ROW_LIMIT,
      ),
    ),
    settle("Devices", () =>
      queryRows(token, property, searchType, start, finalThrough, ["device"], 10),
    ),
    settle("Pages", () =>
      queryRows(
        token,
        property,
        searchType,
        start,
        finalThrough,
        ["page"],
        PAGE_ROW_LIMIT,
      ),
    ),
  ]);

  report.totals = totalsFrom(totals.rows) ?? totalsFromSeries(report.byDate);
  report.queries = queries.rows.map((row) => metric(row, row.keys?.[0] || ""));
  report.countries = countries.rows.map((row) => metric(row, row.keys?.[0] || ""));
  report.devices = devices.rows.map((row) => metric(row, row.keys?.[0] || ""));
  report.topPages = pages.rows.map((row) => metric(row, row.keys?.[0] || ""));
  report.dimensionNotes = {
    queries: queries.note,
    countries: countries.note,
    devices: devices.note,
    pages: pages.note,
  };
  return report;
};

const present = (
  stored: StoredReport,
  fetchedAt: string | null,
  extras: {
    fromCache: boolean;
    stale: boolean;
    message: string | null;
    status?: GscReport["status"];
  },
): GscReport => {
  const hasSeries = Boolean(stored.finalThrough && stored.byDate.length);
  let status: GscReport["status"] = extras.status || (hasSeries ? "ready" : "empty");
  if (extras.stale && hasSeries) status = "stale";
  if (extras.stale && !hasSeries) status = "error";

  let message = extras.message;
  if (!message && status === "empty") {
    message = stored.finalThrough
      ? `No final data from ${stored.requestedStart} to ${stored.requestedEnd}. The newest final date Search Console has returned is ${stored.finalThrough}.`
      : "Search Console has not published performance data for this property yet. A new property can take about a week. This is not a report of zero clicks.";
  }
  if (!message && stored.unpublished && status !== "error") {
    message = `Final data through ${stored.finalThrough} (Pacific Time). Google has not published final data for ${stored.unpublished.from} through ${stored.unpublished.to}. Those days are left off the chart.`;
  } else if (
    !message &&
    stored.finalThrough &&
    (status === "ready" || status === "stale")
  ) {
    message = `Final data through ${stored.finalThrough} (Pacific Time).`;
  }
  if (stored.historyClamped) {
    const limitNote = `Search Console keeps about 16 months. This range starts at ${stored.requestedStart}.`;
    message = message ? `${message} ${limitNote}` : limitNote;
  }

  return {
    ...stored,
    dimensionNotes: stored.dimensionNotes ?? emptyNotes(),
    status,
    message,
    fetchedAt,
    fromCache: extras.fromCache,
    stale: extras.stale,
  };
};

const cachedReport = (cached: CachedDoc): GscReport =>
  present(cached.report as StoredReport, asIso(cached.fetchedAt), {
    fromCache: true,
    stale: false,
    message: null,
  });

const failureReport = async (
  property: string,
  searchType: SearchType,
  base: StoredReport,
  cached: CachedDoc | null | undefined,
  error: unknown,
): Promise<GscReport> => {
  const message =
    error instanceof GoogleApiError
      ? error.message
      : "Search Console could not be reached. No new numbers were saved.";
  await saveSettings({ lastConnectionError: message });
  const fallback = cached?.report
    ? cached
    : await readLatestCache(property, searchType);
  if (fallback?.report) {
    const hasData = fallback.report.byDate.length > 0;
    const staleMessage = hasData
      ? `${message} Numbers below are from the last successful fetch (${fallback.report.requestedStart} to ${fallback.report.requestedEnd}, ${fallback.report.searchType}) and are not updating.`
      : `${message} There is no stored performance data to show.`;
    return present(fallback.report, asIso(fallback.fetchedAt), {
      fromCache: true,
      stale: true,
      message: staleMessage,
    });
  }
  return present(base, null, {
    fromCache: false,
    stale: true,
    status: "error",
    message: `${message} There is no stored performance data to show.`,
  });
};

const fetchGsc = (
  cacheKey: string,
  property: string,
  searchType: SearchType,
  start: string,
  end: string,
  historyClamped: boolean,
  refreshToken: string,
  previousFinal: string,
) => {
  const current = inflightGsc.get(cacheKey);
  if (current) return current;
  const promise = (async () => {
    const token = await refreshAccessToken(refreshToken);
    const stored = await buildFresh(
      token,
      property,
      searchType,
      start,
      end,
      historyClamped,
    );
    const fetchedAt = await writeCache(cacheKey, property, searchType, stored);
    const knownFinal = stored.finalThrough;
    await saveSettings({
      lastFetchAt: new Date(fetchedAt),
      lastFinalDate:
        knownFinal && knownFinal > previousFinal
          ? knownFinal
          : previousFinal || knownFinal || "",
      lastConnectionError: "",
    });
    return present(stored, fetchedAt, {
      fromCache: false,
      stale: false,
      message: null,
    });
  })().finally(() => {
    if (inflightGsc.get(cacheKey) === promise) inflightGsc.delete(cacheKey);
  });
  inflightGsc.set(cacheKey, promise);
  return promise;
};

const blocked = (
  base: StoredReport,
  fetchedAt: string | null,
  status: GscReport["status"],
  message: string,
) => ({
  report: present(base, fetchedAt, {
    fromCache: false,
    stale: false,
    status,
    message,
  }),
  shouldRefresh: false,
});

export const loadGsc = async (options: {
  preset: RangePreset;
  searchType: SearchType;
  mode: DashboardMode;
  settings?: SettingsRecord;
}): Promise<{ report: GscReport; shouldRefresh: boolean }> => {
  const range = requestedRange(options.preset);
  const settings = options.settings ?? (await loadSettings());
  const property = gscSiteUrl();
  const base = emptyReport(
    property,
    options.searchType,
    range.requestedStart,
    range.requestedEnd,
    range.historyClamped,
  );

  if (!googleConfigured()) {
    return blocked(
      base,
      null,
      "not_configured",
      "Google Search Console is not configured yet. Add the client id, secret, redirect address, and token key, then connect Google on SEO management.",
    );
  }

  const storedToken = readRefreshToken(settings);
  if (!settings.googleConnected || !storedToken.token) {
    return blocked(
      base,
      settings.lastFetchAt,
      "not_connected",
      storedToken.unreadable
        ? "The stored Google connection could not be read. Connect again on SEO management."
        : "Google Search Console is not connected. Connect it on SEO management. No performance numbers are shown until then.",
    );
  }

  if (!settings.propertyAccess) {
    return blocked(
      base,
      settings.lastFetchAt,
      "property_unavailable",
      settings.lastConnectionError ||
        `The connected account cannot read ${property}. Connect an account that has it. Nothing is queried until then.`,
    );
  }

  const cacheKey = cacheKeyFor(
    property,
    options.searchType,
    range.requestedStart,
    range.requestedEnd,
  );
  const cached = await readCache(cacheKey);
  const force =
    options.mode.kind === "export" ||
    (options.mode.kind === "background" && options.mode.force);
  const plan = gscRefreshPlan(asIso(cached?.fetchedAt), Date.now(), force);
  const pull = () =>
    fetchGsc(
      cacheKey,
      property,
      options.searchType,
      range.requestedStart,
      range.requestedEnd,
      range.historyClamped,
      storedToken.token as string,
      settings.lastFinalDate || "",
    );

  if (options.mode.kind === "view" && cached?.report) {
    return { report: cachedReport(cached), shouldRefresh: plan !== "fresh" };
  }
  if (options.mode.kind === "background" && plan === "fresh" && cached?.report) {
    return { report: cachedReport(cached), shouldRefresh: false };
  }

  try {
    return { report: await pull(), shouldRefresh: false };
  } catch (error) {
    return {
      report: await failureReport(
        property,
        options.searchType,
        base,
        cached,
        error,
      ),
      shouldRefresh: false,
    };
  }
};

const readFiles = async (settings: SettingsRecord) => parseFileCheck(settings.fileCheck);

const writeFiles = async () => {
  const results = await checkLiveFiles();
  const checkedAt = new Date().toISOString();
  await saveSettings({ fileCheck: { checkedAt, results } });
  return { checkedAt, results };
};

const filesFor = async (
  settings: SettingsRecord,
  mode: DashboardMode,
): Promise<{
  files: { checkedAt: string; results: FileCheck[] } | null;
  shouldRefresh: boolean;
}> => {
  const stored = await readFiles(settings);
  const plan = fileRefreshPlan(stored?.checkedAt, Date.now());
  if (mode.kind === "view") {
    return { files: stored, shouldRefresh: plan === "refresh" };
  }
  if (mode.kind === "export") {
    if (stored) return { files: stored, shouldRefresh: false };
    return { files: await writeFiles(), shouldRefresh: false };
  }
  if (plan === "fresh" && stored) return { files: stored, shouldRefresh: false };
  return { files: await writeFiles(), shouldRefresh: false };
};

const pagesFor = async (
  settings: SettingsRecord,
  mode: DashboardMode,
): Promise<{ pages: PageCheckSnapshot | null; shouldRefresh: boolean }> => {
  const stored = parsePageCheck(settings.pageCheck);
  const plan = pageRefreshPlan(stored?.checkedAt, Date.now());
  if (mode.kind === "view") {
    return { pages: stored, shouldRefresh: plan === "refresh" };
  }
  if (mode.kind === "export") {
    if (stored) return { pages: stored, shouldRefresh: false };
    const fresh = await checkLivePages();
    await saveSettings({ pageCheck: fresh });
    return { pages: fresh, shouldRefresh: false };
  }
  if (plan === "fresh" && stored) return { pages: stored, shouldRefresh: false };
  const fresh = await checkLivePages();
  await saveSettings({ pageCheck: fresh });
  return { pages: fresh, shouldRefresh: false };
};

export const loadDashboard = async (options: {
  preset: RangePreset;
  searchType: SearchType;
  mode: DashboardMode;
}): Promise<DashboardData> => {
  const settings = await loadSettings();
  const sections = sectionVisibility(settings);
  const wantsGsc = sections.searchConsole || sections.topPages;

  const [gscResult, filesResult, pagesResult, outreach] = await Promise.all([
    wantsGsc
      ? loadGsc({ ...options, settings })
      : Promise.resolve({ report: null, shouldRefresh: false }),
    sections.files
      ? filesFor(settings, options.mode)
      : Promise.resolve({
          files: null as { checkedAt: string; results: FileCheck[] } | null,
          shouldRefresh: false,
        }),
    sections.pageSeo
      ? pagesFor(settings, options.mode)
      : Promise.resolve({
          pages: null as PageCheckSnapshot | null,
          shouldRefresh: false,
        }),
    sections.outreach ? loadOutreach(20) : Promise.resolve(null),
  ]);

  const refresh: DashboardRefresh =
    options.mode.kind === "view"
      ? {
          gsc: gscResult.shouldRefresh,
          files: filesResult.shouldRefresh,
          pages: pagesResult.shouldRefresh,
        }
      : noRefresh;

  return {
    generatedAt: new Date().toISOString(),
    refresh,
    sections,
    gsc: gscResult.report,
    pageSeo: pagesResult.pages,
    files: filesResult.files,
    outreach,
  };
};
