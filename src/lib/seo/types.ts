import { SITE } from "@/lib/site";

export const SITE_ORIGIN = SITE.canonical.replace(/\/$/, "");
export const DEFAULT_GSC_SITE_URL = "https://madhavam.ewdevelopers.com/";
export const PACIFIC = "America/Los_Angeles";
export const IST = "Asia/Kolkata";
export const GSC_REFRESH_MIN_MS = 2 * 60 * 1000;
export const FILE_CACHE_MS = 60 * 60 * 1000;
export const PAGE_CACHE_MS = 60 * 60 * 1000;
export const PAGE_ROW_LIMIT = 50;
export const TOP_ROW_LIMIT = 25;
export const GSC_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;

export const SEARCH_TYPES = [
  "web",
  "image",
  "video",
  "news",
  "discover",
  "googleNews",
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const RANGE_PRESETS = ["7", "28", "90", "16m"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export const SECTION_KEYS = [
  "searchConsole",
  "topPages",
  "pageSeo",
  "files",
  "outreach",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export type SectionVisibility = Record<SectionKey, boolean>;

export const SECTION_LABELS: Record<SectionKey, string> = {
  searchConsole: "Search performance, queries, countries, devices, and sitemaps",
  topPages: "Top performing pages",
  pageSeo: "Page SEO check",
  files: "robots.txt, sitemap, llms.txt, and agents.md",
  outreach: "Outreach",
};

export type MetricRow = {
  label: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type DatePoint = {
  date: string;
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
};

export type Totals = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type SitemapRow = {
  path: string;
  lastDownloaded: string | null;
  errors: number;
  warnings: number;
  pending: boolean;
};

export type DimensionNotes = {
  queries: string | null;
  countries: string | null;
  devices: string | null;
  pages: string | null;
};

export type GscStatus =
  | "not_configured"
  | "not_connected"
  | "property_unavailable"
  | "empty"
  | "ready"
  | "stale"
  | "error";

export type GscReport = {
  status: GscStatus;
  message: string | null;
  property: string;
  searchType: SearchType;
  requestedStart: string;
  requestedEnd: string;
  finalThrough: string | null;
  unpublished: { from: string; to: string } | null;
  historyClamped: boolean;
  fetchedAt: string | null;
  fromCache: boolean;
  stale: boolean;
  totals: Totals | null;
  byDate: DatePoint[];
  queries: MetricRow[];
  countries: MetricRow[];
  devices: MetricRow[];
  sitemaps: SitemapRow[];
  sitemapError: string | null;
  topPages: MetricRow[];
  dimensionNotes: DimensionNotes;
  pageRowLimit: number;
};

export type FileState =
  | "present"
  | "redirected"
  | "missing"
  | "unexpected"
  | "unreachable";

export type FileCheck = {
  path: string;
  url: string;
  state: FileState;
  detail: string;
};

export type PageIssueCode =
  | "title-missing"
  | "title-short"
  | "title-long"
  | "description-missing"
  | "description-short"
  | "description-long"
  | "canonical-missing"
  | "canonical-mismatch"
  | "og-image-missing"
  | "jsonld-missing"
  | "noindex-in-sitemap"
  | "unreachable";

export type PageIssue = {
  code: PageIssueCode;
  note: string;
};

export type PageCheckRow = {
  url: string;
  path: string;
  title: string | null;
  issues: PageIssue[];
};

export type PageCheckSnapshot = {
  checkedAt: string;
  error: string | null;
  checked: number;
  rows: PageCheckRow[];
};

export type OutreachRow = {
  id: string;
  platform: string;
  platformLabel: string;
  date: string | null;
  shortTitle: string | null;
  pagePath: string | null;
  pageLabel: string | null;
  ourPage: string | null;
  postedUrl: string;
  notes: string | null;
};

export type DashboardRefresh = {
  gsc: boolean;
  files: boolean;
  pages: boolean;
};

export type DashboardData = {
  generatedAt: string;
  refresh: DashboardRefresh;
  sections: SectionVisibility;
  gsc: GscReport | null;
  pageSeo: PageCheckSnapshot | null;
  files: { checkedAt: string; results: FileCheck[] } | null;
  outreach: { total: number; rows: OutreachRow[] } | null;
};

export type PublicSettings = {
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  property: string;
  propertyReady: boolean;
  lastFetchAt: string | null;
  lastFinalDate: string | null;
  lastConnectionError: string | null;
  sections: SectionVisibility;
};

export const SEARCH_TYPE_LABELS: Record<SearchType, string> = {
  web: "Web",
  image: "Image",
  video: "Video",
  news: "News",
  discover: "Discover",
  googleNews: "Google News",
};

export const PRESET_LABELS: Record<RangePreset, string> = {
  "7": "Last 7 days",
  "28": "Last 28 days",
  "90": "Last 90 days",
  "16m": "Last 16 months",
};

export const OUTREACH_PLATFORMS = [
  "tumblr",
  "forum",
  "pinterest",
  "linkedin",
  "facebook",
  "instagram",
  "youtube",
  "google_business",
  "acres99",
  "magicbricks",
  "housing",
  "quora",
  "x",
  "other",
] as const;

export type OutreachPlatform = (typeof OUTREACH_PLATFORMS)[number];

export const PLATFORM_LABELS: Record<OutreachPlatform, string> = {
  tumblr: "Tumblr",
  forum: "Forum discussion",
  pinterest: "Pinterest",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  google_business: "Google Business Profile",
  acres99: "99acres",
  magicbricks: "MagicBricks",
  housing: "Housing.com",
  quora: "Quora",
  x: "X",
  other: "Other",
};

export const SITE_PAGES = [
  { path: "/", label: "Home" },
  { path: "/contact", label: "Contact" },
  { path: "/brochure", label: "Brochure" },
  { path: "/terms", label: "Terms" },
  { path: "/disclaimer-privacy", label: "Privacy" },
] as const;

export type SitePagePath = (typeof SITE_PAGES)[number]["path"];

export function pageUrl(path: string) {
  if (path === "/") return `${SITE_ORIGIN}/`;
  return `${SITE_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

export function pageLabel(path: string | null | undefined) {
  if (!path) return null;
  return SITE_PAGES.find((page) => page.path === path)?.label ?? path;
}

/** URL-prefix properties keep a trailing slash. Domain properties are left as written. */
export function gscSiteUrl() {
  const raw = (process.env.GSC_SITE_URL || DEFAULT_GSC_SITE_URL).trim();
  if (raw.startsWith("sc-domain:")) return raw;
  if (/^https?:\/\/[^/]+$/i.test(raw)) return `${raw}/`;
  return raw;
}

export function liveOrigin() {
  const site = gscSiteUrl();
  if (site.startsWith("http")) return site.replace(/\/$/, "");
  return SITE_ORIGIN;
}
