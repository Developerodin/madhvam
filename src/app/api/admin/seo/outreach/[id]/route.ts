import { NextRequest } from "next/server";
import { jsonError, jsonOk, parseJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { connectDb } from "@/lib/db";
import { OutreachEntry } from "@/models";
import { OutreachInput, toOutreachRow } from "@/lib/seo/outreach";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function validId(id: string) {
  return /^[a-f\d]{24}$/i.test(id);
}

export async function PATCH(request: NextRequest, context: Ctx) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);
  const { id } = await context.params;
  if (!validId(id)) return jsonError("Outreach entry not found.", 404);

  const body = await parseJson<unknown>(request);
  const parsed = OutreachInput.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message || "Check the outreach entry.", 400);
  }

  await connectDb();
  const updated = await OutreachEntry.findByIdAndUpdate(id, parsed.data, {
    returnDocument: "after",
  });
  if (!updated) return jsonError("Outreach entry not found.", 404);
  return jsonOk(
    { entry: toOutreachRow(updated) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: NextRequest, context: Ctx) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);
  const { id } = await context.params;
  if (!validId(id)) return jsonError("Outreach entry not found.", 404);

  await connectDb();
  const deleted = await OutreachEntry.findByIdAndDelete(id);
  if (!deleted) return jsonError("Outreach entry not found.", 404);
  return jsonOk({ ok: true });
}
