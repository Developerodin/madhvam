import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/requireAdmin";
import { googleAuthUrl, googleConfigured, googleRedirectUri } from "@/lib/seo/google";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "gsc_oauth_state";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  if (!googleConfigured()) {
    return NextResponse.redirect(
      new URL("/admin/seo-management?google=not_configured", request.url),
    );
  }

  const state = randomBytes(24).toString("hex");
  const response = NextResponse.redirect(googleAuthUrl(state));
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: googleRedirectUri().startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
  return response;
}
