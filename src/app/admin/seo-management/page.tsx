import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SeoManagementClient } from "@/components/admin/seo/SeoManagementClient";
import { ADMIN_COOKIE, verifyAdminToken } from "@/lib/auth/jwt";

export const dynamic = "force-dynamic";

export default async function SeoManagementPage() {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (!token || !(await verifyAdminToken(token))) redirect("/admin/login");

  return (
    <Suspense fallback={<p className="seo-loading">Loading SEO management…</p>}>
      <SeoManagementClient />
    </Suspense>
  );
}
