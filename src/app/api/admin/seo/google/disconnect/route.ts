import { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { revokeRefreshToken } from "@/lib/seo/google";
import {
  loadSettings,
  readRefreshToken,
  saveSettings,
  toPublicSettings,
} from "@/lib/seo/settings";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return jsonError("Unauthorized", 401);

  const current = await loadSettings();
  const stored = readRefreshToken(current);
  if (stored.token) {
    try {
      await revokeRefreshToken(stored.token);
    } catch {
      // The local connection is cleared either way.
    }
  }

  await saveSettings({
    googleRefreshTokenEnc: "",
    googleConnected: false,
    googleConnectedAt: null,
    propertyAccess: false,
    lastConnectionError: "",
  });
  const settings = await loadSettings();
  return jsonOk(toPublicSettings(settings), {
    headers: { "Cache-Control": "no-store" },
  });
}
