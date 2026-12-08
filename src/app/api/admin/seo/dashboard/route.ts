import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { loadDashboard } from "@/lib/seo/report";
import {
  RANGE_PRESETS,
  SEARCH_TYPES,
  type RangePreset,
  type SearchType,
} from "@/lib/seo/types";

export const dynamic = "force-dynamic";

const presetOf = (value: string | null): RangePreset =>
  RANGE_PRESETS.includes(value as RangePreset) ? (value as RangePreset) : "28";

const typeOf = (value: string | null): SearchType =>
  SEARCH_TYPES.includes(value as SearchType) ? (value as SearchType) : "web";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);

  const refresh = request.nextUrl.searchParams.get("refresh") === "1";
  const data = await loadDashboard({
    preset: presetOf(request.nextUrl.searchParams.get("preset")),
    searchType: typeOf(request.nextUrl.searchParams.get("type")),
    mode: refresh
      ? { kind: "background", force: request.nextUrl.searchParams.get("force") === "1" }
      : { kind: "view" },
  });

  return jsonOk(data, { headers: { "Cache-Control": "no-store" } });
}
