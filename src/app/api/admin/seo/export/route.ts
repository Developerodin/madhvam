import { NextRequest, NextResponse } from "next/server";
import { jsonError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { todayPt } from "@/lib/seo/dates";
import { buildPdf, buildXlsx } from "@/lib/seo/exportReport";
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

  const format = request.nextUrl.searchParams.get("format");
  if (format !== "pdf" && format !== "xlsx") {
    return jsonError("Choose pdf or xlsx.", 400);
  }

  const data = await loadDashboard({
    preset: presetOf(request.nextUrl.searchParams.get("preset")),
    searchType: typeOf(request.nextUrl.searchParams.get("type")),
    mode: { kind: "export" },
  });
  const body = format === "pdf" ? await buildPdf(data) : await buildXlsx(data);
  const filename = `madhavam-seo-${todayPt()}.${format}`;
  const type =
    format === "pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
