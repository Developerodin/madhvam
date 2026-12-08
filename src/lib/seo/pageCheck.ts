import { liveOrigin, type PageCheckRow, type PageCheckSnapshot, type PageIssue } from "./types";

const TITLE_MIN = 30;
const TITLE_MAX = 60;
const DESCRIPTION_MIN = 70;
const DESCRIPTION_MAX = 160;

export type PageSignals = {
  title: string | null;
  description: string | null;
  canonical: string | null;
  ogImage: string | null;
  hasJsonLd: boolean;
  noindex: boolean;
};

export function decodeEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, digits: string) => {
      const code = Number(digits);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function attrValue(tag: string, name: string) {
  const match = new RegExp(
    `${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'=<>]+))`,
    "i",
  ).exec(tag);
  const raw = match?.[2] ?? match?.[3] ?? match?.[4];
  return raw == null ? null : decodeEntities(raw);
}

function metaContent(html: string, attribute: "name" | "property", key: string) {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const found = attrValue(tag, attribute);
    if (!found || found.toLowerCase() !== key.toLowerCase()) continue;
    return attrValue(tag, "content");
  }
  return null;
}

export function extractPageSignals(html: string, robotsHeader = ""): PageSignals {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, "")) : null;
  const description =
    metaContent(html, "name", "description") ||
    metaContent(html, "property", "og:description");
  const canonicalTag = (html.match(/<link\b[^>]*>/gi) ?? []).find((tag) => {
    const rel = attrValue(tag, "rel");
    return rel?.toLowerCase().split(/\s+/).includes("canonical");
  });
  const canonical = canonicalTag ? attrValue(canonicalTag, "href") : null;
  const ogImage =
    metaContent(html, "property", "og:image") || metaContent(html, "name", "og:image");
  const robots = [
    metaContent(html, "name", "robots") || "",
    metaContent(html, "name", "googlebot") || "",
    robotsHeader,
  ]
    .join(" ")
    .toLowerCase();
  return {
    title: title || null,
    description: description || null,
    canonical: canonical || null,
    ogImage: ogImage || null,
    hasJsonLd: /type\s*=\s*["']application\/ld\+json["']/i.test(html),
    noindex: /\bnoindex\b/.test(robots),
  };
}

export function urlsMatch(left: string, right: string) {
  const normalize = (value: string, base?: string) => {
    const url = new URL(value, base);
    url.hash = "";
    let path = url.pathname.replace(/\/+$/, "");
    if (!path) path = "/";
    return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
  };
  try {
    return normalize(left) === normalize(right);
  } catch {
    return left.trim() === right.trim();
  }
}

export function pageIssues(signals: PageSignals, pageUrl: string): PageIssue[] {
  const issues: PageIssue[] = [];
  const title = signals.title?.trim() ?? "";
  if (!title) {
    issues.push({
      code: "title-missing",
      note: "No title, so the search result has nothing to name the page.",
    });
  } else if (title.length < TITLE_MIN) {
    issues.push({
      code: "title-short",
      note: `Title is ${title.length} characters. Search results usually show ${TITLE_MIN}–${TITLE_MAX}.`,
    });
  } else if (title.length > TITLE_MAX) {
    issues.push({
      code: "title-long",
      note: `Title is ${title.length} characters. Search results usually shorten it after ${TITLE_MAX}.`,
    });
  }

  const description = signals.description?.trim() ?? "";
  if (!description) {
    issues.push({
      code: "description-missing",
      note: "No description, so the search result has nothing to summarize.",
    });
  } else if (description.length < DESCRIPTION_MIN) {
    issues.push({
      code: "description-short",
      note: `Description is ${description.length} characters. Search results usually show ${DESCRIPTION_MIN}–${DESCRIPTION_MAX}.`,
    });
  } else if (description.length > DESCRIPTION_MAX) {
    issues.push({
      code: "description-long",
      note: `Description is ${description.length} characters. Search results usually shorten it after ${DESCRIPTION_MAX}.`,
    });
  }

  if (!signals.canonical) {
    issues.push({
      code: "canonical-missing",
      note: "No canonical link.",
    });
  } else {
    const canonical = (() => {
      try {
        return new URL(signals.canonical, pageUrl).toString();
      } catch {
        return signals.canonical;
      }
    })();
    if (!urlsMatch(canonical, pageUrl)) {
      issues.push({
        code: "canonical-mismatch",
        note: `Canonical points to ${canonical}, not this page.`,
      });
    }
  }

  if (!signals.ogImage) {
    issues.push({
      code: "og-image-missing",
      note: "No social image (og:image).",
    });
  }
  if (!signals.hasJsonLd) {
    issues.push({
      code: "jsonld-missing",
      note: "No structured data (JSON-LD).",
    });
  }
  if (signals.noindex) {
    issues.push({
      code: "noindex-in-sitemap",
      note: "This page is marked noindex but is listed in the sitemap.",
    });
  }
  return issues;
}

export function sitemapLocs(xml: string) {
  const locs: string[] = [];
  const pattern = /<loc>\s*([^<]+)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml))) {
    const loc = decodeEntities(match[1]);
    if (loc && !locs.includes(loc)) locs.push(loc);
    if (locs.length >= 100) break;
  }
  return locs;
}

function pathOf(url: string) {
  try {
    const path = new URL(url).pathname || "/";
    return path === "" ? "/" : path;
  } catch {
    return url;
  }
}

async function fetchText(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "madhavam-seo-dashboard" },
    });
    const text = (await response.text()).slice(0, 1_500_000);
    return {
      ok: response.ok,
      status: response.status,
      text,
      robots: response.headers.get("x-robots-tag") || "",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkOne(url: string): Promise<PageCheckRow | null> {
  try {
    const response = await fetchText(url);
    if (!response.ok) {
      return {
        url,
        path: pathOf(url),
        title: null,
        issues: [
          {
            code: "unreachable",
            note: `HTTP ${response.status}. The page could not be read. This is not the same as a missing page.`,
          },
        ],
      };
    }
    const signals = extractPageSignals(response.text, response.robots);
    const issues = pageIssues(signals, url);
    if (!issues.length) return null;
    return {
      url,
      path: pathOf(url),
      title: signals.title,
      issues,
    };
  } catch {
    return {
      url,
      path: pathOf(url),
      title: null,
      issues: [
        {
          code: "unreachable",
          note: "The page could not be reached. This is not the same as a missing page.",
        },
      ],
    };
  }
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
) {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        out[index] = await fn(items[index]);
      }
    },
  );
  await Promise.all(workers);
  return out;
}

export async function checkLivePages(): Promise<PageCheckSnapshot> {
  const sitemapUrl = `${liveOrigin()}/sitemap.xml`;
  let locs: string[] = [];
  try {
    const sitemap = await fetchText(sitemapUrl);
    if (!sitemap.ok) {
      return {
        checkedAt: new Date().toISOString(),
        error: `The sitemap returned HTTP ${sitemap.status}, so pages were not checked.`,
        checked: 0,
        rows: [],
      };
    }
    locs = sitemapLocs(sitemap.text);
  } catch {
    return {
      checkedAt: new Date().toISOString(),
      error: "The sitemap could not be reached, so pages were not checked.",
      checked: 0,
      rows: [],
    };
  }

  if (!locs.length) {
    return {
      checkedAt: new Date().toISOString(),
      error: "The sitemap did not list any pages.",
      checked: 0,
      rows: [],
    };
  }

  const checked = await mapPool(locs, 4, checkOne);
  return {
    checkedAt: new Date().toISOString(),
    error: null,
    checked: locs.length,
    rows: checked.filter((row): row is PageCheckRow => row !== null),
  };
}
