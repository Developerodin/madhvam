import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SeoDashboardClient } from "@/components/admin/seo/SeoDashboardClient";
import { ADMIN_COOKIE, verifyAdminToken } from "@/lib/auth/jwt";

export const dynamic = "force-dynamic";

export default async function SeoDashboardPage() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (!token || !(await verifyAdminToken(token))) redirect("/admin/login");

  return (
    <Suspense fallback={<p className="seo-loading">Loading the report…</p>}>
      <SeoDashboardClient />
    </Suspense>
  );
}
