import { connectDb } from "@/lib/db";
import { SeoSettings } from "@/models";
import { decryptSecret } from "./crypto";
import { googleConfigured } from "./google";
import {
  gscSiteUrl,
  SECTION_KEYS,
  type FileCheck,
  type PageCheckSnapshot,
  type PageIssue,
  type PublicSettings,
  type SectionKey,
  type SectionVisibility,
} from "./types";

export type SettingsRecord = {
  googleRefreshTokenEnc: string;
  googleConnected: boolean;
  googleConnectedAt: string | null;
  propertyAccess: boolean;
  lastFetchAt: string | null;
  lastFinalDate: string | null;
  lastConnectionError: string | null;
  sections: SectionVisibility;
  fileCheck: unknown;
  pageCheck: unknown;
};

function asIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === "string") {
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : new Date(value).toISOString();
  }
  return null;
}

export function sectionVisibility(doc: {
  sections?: Partial<SectionVisibility> | null;
}): SectionVisibility {
  const sections = doc.sections ?? {};
  const visibility = {} as SectionVisibility;
  for (const key of SECTION_KEYS) {
    visibility[key] = sections[key] !== false;
  }
  return visibility;
}

function normalize(raw: Record<string, unknown> | null): SettingsRecord {
  return {
    googleRefreshTokenEnc:
      typeof raw?.googleRefreshTokenEnc === "string"
        ? raw.googleRefreshTokenEnc
        : "",
    googleConnected: Boolean(raw?.googleConnected),
    googleConnectedAt: asIso(raw?.googleConnectedAt),
    propertyAccess: Boolean(raw?.propertyAccess),
    lastFetchAt: asIso(raw?.lastFetchAt),
    lastFinalDate:
      typeof raw?.lastFinalDate === "string" ? raw.lastFinalDate : "",
    lastConnectionError:
      typeof raw?.lastConnectionError === "string"
        ? raw.lastConnectionError
        : "",
    sections: sectionVisibility({
      sections: (raw?.sections as Partial<SectionVisibility> | null) ?? null,
    }),
    fileCheck: raw?.fileCheck ?? null,
    pageCheck: raw?.pageCheck ?? null,
  };
}

export async function loadSettings(): Promise<SettingsRecord> {
  await connectDb();
  let existing = await SeoSettings.findOne({ key: "default" })
    .select("+googleRefreshTokenEnc")
    .lean();
  if (!existing) {
    await SeoSettings.create({ key: "default" });
    existing = await SeoSettings.findOne({ key: "default" })
      .select("+googleRefreshTokenEnc")
      .lean();
  }
  return normalize((existing as Record<string, unknown> | null) ?? null);
}

export async function saveSettings(data: Record<string, unknown>) {
  await connectDb();
  await SeoSettings.findOneAndUpdate(
    { key: "default" },
    { $set: data, $setOnInsert: { key: "default" } },
    { upsert: true, setDefaultsOnInsert: true },
  );
}

export function readRefreshToken(settings: SettingsRecord): {
  token: string | null;
  unreadable: boolean;
} {
  if (!settings.googleRefreshTokenEnc) {
    return { token: null, unreadable: false };
  }
  try {
    return {
      token: decryptSecret(settings.googleRefreshTokenEnc),
      unreadable: false,
    };
  } catch {
    return { token: null, unreadable: true };
  }
}

export function toPublicSettings(doc: SettingsRecord): PublicSettings {
  const hasToken = Boolean(doc.googleRefreshTokenEnc);
  return {
    configured: googleConfigured(),
    connected: Boolean(doc.googleConnected && hasToken),
    connectedAt: doc.googleConnectedAt,
    property: gscSiteUrl(),
    propertyReady: Boolean(
      doc.googleConnected && hasToken && doc.propertyAccess,
    ),
    lastFetchAt: doc.lastFetchAt,
    lastFinalDate: doc.lastFinalDate || null,
    lastConnectionError: doc.lastConnectionError || null,
    sections: doc.sections,
  };
}

const FILE_STATES = new Set([
  "present",
  "redirected",
  "missing",
  "unexpected",
  "unreachable",
]);

export function parseFileCheck(
  value: unknown,
): { checkedAt: string; results: FileCheck[] } | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { checkedAt?: unknown; results?: unknown };
  if (typeof row.checkedAt !== "string" || !Array.isArray(row.results)) {
    return null;
  }
  const results = row.results.filter((entry): entry is FileCheck => {
    if (!entry || typeof entry !== "object") return false;
    const file = entry as FileCheck;
    return (
      typeof file.path === "string" &&
      typeof file.url === "string" &&
      typeof file.detail === "string" &&
      FILE_STATES.has(file.state)
    );
  });
  return { checkedAt: row.checkedAt, results };
}

export function parsePageCheck(value: unknown): PageCheckSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const row = value as {
    checkedAt?: unknown;
    error?: unknown;
    checked?: unknown;
    rows?: unknown;
  };
  if (typeof row.checkedAt !== "string" || !Array.isArray(row.rows)) return null;
  const rows = row.rows.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const page = entry as {
      url?: unknown;
      path?: unknown;
      title?: unknown;
      issues?: unknown;
    };
    if (typeof page.url !== "string" || typeof page.path !== "string") return [];
    const issues = Array.isArray(page.issues)
      ? page.issues.filter((issue): issue is PageIssue => {
          if (!issue || typeof issue !== "object") return false;
          const item = issue as PageIssue;
          return typeof item.code === "string" && typeof item.note === "string";
        })
      : [];
    return [
      {
        url: page.url,
        path: page.path,
        title: typeof page.title === "string" ? page.title : null,
        issues,
      },
    ];
  });
  return {
    checkedAt: row.checkedAt,
    error: typeof row.error === "string" ? row.error : null,
    checked: typeof row.checked === "number" ? row.checked : rows.length,
    rows,
  };
}

export function isSectionKey(value: string): value is SectionKey {
  return (SECTION_KEYS as readonly string[]).includes(value);
}
