import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { encryptSecret, safeEqual } from "@/lib/seo/crypto";
import {
  accountCanReadProperty,
  exchangeCode,
  GoogleApiError,
  refreshAccessToken,
} from "@/lib/seo/google";
import { saveSettings } from "@/lib/seo/settings";
import { gscSiteUrl } from "@/lib/seo/types";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "gsc_oauth_state";

const finish = (request: NextRequest, code: string) => {
  const response = NextResponse.redirect(
    new URL(`/admin/seo-management?google=${code}`, request.url),
  );
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
  });
  return response;
};

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) return finish(request, "unauthorized");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const cookie = request.cookies.get(STATE_COOKIE)?.value;
  if (request.nextUrl.searchParams.get("error")) return finish(request, "exchange");
  if (!code || !state || !cookie || !safeEqual(cookie, state)) {
    return finish(request, "state");
  }

  try {
    const refreshToken = await exchangeCode(code);
    const accessToken = await refreshAccessToken(refreshToken);
    const propertyAccess = await accountCanReadProperty(accessToken);
    const property = gscSiteUrl();
    await saveSettings({
      googleRefreshTokenEnc: encryptSecret(refreshToken),
      googleConnected: true,
      googleConnectedAt: new Date(),
      propertyAccess,
      lastConnectionError: propertyAccess
        ? ""
        : `The connected Google account cannot read ${property}. Connect an account that has it. Nothing is queried until then.`,
    });
    return finish(request, propertyAccess ? "connected" : "property");
  } catch (error) {
    const reason = error instanceof GoogleApiError ? error.code : "exchange";
    const safe = ["no_refresh", "invalid_grant", "not_configured"].includes(reason)
      ? reason
      : "exchange";
    return finish(request, safe);
  }
}
