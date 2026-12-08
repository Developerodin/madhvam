import { liveOrigin, type FileCheck, type FileState } from "./types";

export type FileRule = {
  path: string;
  accept: (body: string, contentType: string) => boolean;
};

export const FILE_CHECKS: FileRule[] = [
  {
    path: "/robots.txt",
    accept: (body) => /user-agent\s*:/i.test(body) || /sitemap\s*:/i.test(body),
  },
  {
    path: "/sitemap.xml",
    accept: (body) => body.includes("<urlset") || body.includes("<sitemapindex"),
  },
  {
    path: "/llms.txt",
    accept: (body, contentType) =>
      body.trim().length > 20 &&
      !/text\/html/i.test(contentType) &&
      !/^\s*</.test(body),
  },
  {
    path: "/agents.md",
    accept: (body, contentType) =>
      body.trim().length > 20 &&
      !/text\/html/i.test(contentType) &&
      !/^\s*</.test(body),
  },
];

export function classifyFileResponse(
  status: number,
  location: string | null,
  body: string,
  contentType: string,
  accept: (body: string, contentType: string) => boolean,
): { state: FileState; detail: string } {
  if (status >= 300 && status < 400) {
    return {
      state: "redirected",
      detail: location
        ? `HTTP ${status} to ${location}. A redirect is not counted as present.`
        : `HTTP ${status}. A redirect is not counted as present.`,
    };
  }
  if (status === 404) {
    return { state: "missing", detail: "HTTP 404." };
  }
  if (status !== 200) {
    return { state: "unexpected", detail: `HTTP ${status}.` };
  }
  if (accept(body, contentType)) {
    return { state: "present", detail: "HTTP 200." };
  }
  return {
    state: "unexpected",
    detail: "HTTP 200, but the body is not the expected file.",
  };
}

const checkFile = async (rule: FileRule): Promise<FileCheck> => {
  const url = `${liveOrigin()}${rule.path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: controller.signal,
      headers: { "User-Agent": "madhavam-seo-dashboard" },
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400) {
      const classified = classifyFileResponse(
        response.status,
        location,
        "",
        "",
        rule.accept,
      );
      return { path: rule.path, url, ...classified };
    }
    if (response.status === 404 || response.status !== 200) {
      const classified = classifyFileResponse(
        response.status,
        location,
        "",
        "",
        rule.accept,
      );
      return { path: rule.path, url, ...classified };
    }
    const body = (await response.text()).slice(0, 20000);
    const contentType = response.headers.get("content-type") || "";
    const classified = classifyFileResponse(
      response.status,
      location,
      body,
      contentType,
      rule.accept,
    );
    return { path: rule.path, url, ...classified };
  } catch {
    return {
      path: rule.path,
      url,
      state: "unreachable",
      detail:
        "The request did not complete. This is not the same as the file being missing.",
    };
  } finally {
    clearTimeout(timer);
  }
};

export const checkLiveFiles = async (): Promise<FileCheck[]> => {
  return Promise.all(FILE_CHECKS.map((file) => checkFile(file)));
};
