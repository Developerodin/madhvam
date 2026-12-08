import { z } from "zod";
import { connectDb } from "@/lib/db";
import { OutreachEntry } from "@/models";
import { dateLabel } from "./dates";
import {
  OUTREACH_PLATFORMS,
  PLATFORM_LABELS,
  SITE_PAGES,
  pageLabel,
  type OutreachPlatform,
  type OutreachRow,
} from "./types";

const httpUrl = z
  .string()
  .trim()
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a full http or https address.");

const platformEnum = z.enum(
  OUTREACH_PLATFORMS as unknown as [OutreachPlatform, ...OutreachPlatform[]],
);

export const OutreachInput = z
  .object({
    platform: platformEnum,
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")
      .refine((value) => {
        const [year, month, day] = value.split("-").map(Number);
        const parsed = new Date(Date.UTC(year, month - 1, day));
        return (
          parsed.getUTCFullYear() === year &&
          parsed.getUTCMonth() === month - 1 &&
          parsed.getUTCDate() === day
        );
      }, "Choose a real date."),
    pagePath: z.string().trim().optional().default(""),
    shortTitle: z.string().trim().max(160).optional().default(""),
    ourPage: z.union([httpUrl, z.literal("")]).optional().default(""),
    postedUrl: httpUrl,
    notes: z.string().trim().max(2000).optional().default(""),
  })
  .superRefine((value, ctx) => {
    if (
      value.pagePath &&
      !SITE_PAGES.some((page) => page.path === value.pagePath)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Choose a page on this site.",
        path: ["pagePath"],
      });
    }
  });

export type OutreachInputData = z.infer<typeof OutreachInput>;

type OutreachLean = {
  _id: { toString(): string };
  platform?: string | null;
  date?: string | null;
  shortTitle?: string | null;
  pagePath?: string | null;
  ourPage?: string | null;
  postedUrl?: string | null;
  notes?: string | null;
};

export function toOutreachRow(entry: OutreachLean): OutreachRow {
  const platform = (entry.platform || "other") as OutreachPlatform;
  const pagePath = entry.pagePath || null;
  return {
    id: entry._id.toString(),
    platform,
    platformLabel: PLATFORM_LABELS[platform] || platform,
    date: entry.date ? dateLabel(entry.date) : null,
    shortTitle: entry.shortTitle || null,
    pagePath,
    pageLabel: pageLabel(pagePath),
    ourPage: entry.ourPage || null,
    postedUrl: entry.postedUrl || "",
    notes: entry.notes || null,
  };
}

export async function loadOutreach(limit = 20) {
  await connectDb();
  const [docs, total] = await Promise.all([
    OutreachEntry.find({})
      .sort({ date: -1, createdAt: -1 })
      .limit(limit)
      .lean(),
    OutreachEntry.countDocuments({}),
  ]);
  return {
    total,
    rows: docs.map((doc) => toOutreachRow(doc as OutreachLean)),
  };
}
