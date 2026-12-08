import { NextRequest } from "next/server";
import { jsonError, jsonOk, parseJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadSettings, saveSettings, toPublicSettings } from "@/lib/seo/settings";
import { SECTION_KEYS, type SectionKey } from "@/lib/seo/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);
  const settings = await loadSettings();
  return jsonOk(toPublicSettings(settings), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);

  const body = await parseJson<{
    sections?: Partial<Record<SectionKey, boolean>>;
  }>(request);
  if (!body) return jsonError("Invalid request.", 400);

  const data: Record<string, boolean> = {};
  if (body.sections) {
    for (const key of SECTION_KEYS) {
      if (typeof body.sections[key] === "boolean") {
        data[`sections.${key}`] = body.sections[key];
      }
    }
  }

  if (Object.keys(data).length) await saveSettings(data);
  const settings = await loadSettings();
  return jsonOk(toPublicSettings(settings), {
    headers: { "Cache-Control": "no-store" },
  });
}
