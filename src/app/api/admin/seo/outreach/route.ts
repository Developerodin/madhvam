import { NextRequest } from "next/server";
import { jsonError, jsonOk, parseJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { connectDb } from "@/lib/db";
import { OutreachEntry } from "@/models";
import { loadOutreach, OutreachInput, toOutreachRow } from "@/lib/seo/outreach";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);
  const limitRaw = Number(request.nextUrl.searchParams.get("limit") || "100");
  const limit = Number.isFinite(limitRaw)
    ? Math.min(200, Math.max(1, Math.floor(limitRaw)))
    : 100;
  const outreach = await loadOutreach(limit);
  return jsonOk(outreach, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);

  const body = await parseJson<unknown>(request);
  const parsed = OutreachInput.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || "Check the outreach entry.", 400);
  }

  await connectDb();
  const created = await OutreachEntry.create(parsed.data);
  return jsonOk(
    { entry: toOutreachRow(created) },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
