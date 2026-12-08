import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadGsc } from "@/lib/seo/report";
import { loadSettings, toPublicSettings } from "@/lib/seo/settings";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);

  await loadGsc({
    preset: "28",
    searchType: "web",
    mode: { kind: "background", force: true },
  });
  const settings = await loadSettings();
  return jsonOk(toPublicSettings(settings), {
    headers: { "Cache-Control": "no-store" },
  });
}
