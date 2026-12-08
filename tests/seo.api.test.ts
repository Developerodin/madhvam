import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { seedTestDb } from "./helpers/seedTestDb";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as dashboard } from "@/app/api/admin/seo/dashboard/route";
import { GET as exportReport } from "@/app/api/admin/seo/export/route";
import { GET as settingsGet, POST as settingsPost } from "@/app/api/admin/seo/settings/route";
import { GET as outreachGet, POST as outreachPost } from "@/app/api/admin/seo/outreach/route";
import {
  PATCH as outreachPatch,
  DELETE as outreachDelete,
} from "@/app/api/admin/seo/outreach/[id]/route";
import { ADMIN_COOKIE } from "@/lib/auth/constants";

function jsonRequest(url: string, body: unknown, token?: string, method = "POST") {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest(url, { method, headers, body: JSON.stringify(body) });
}

function authed(url: string, token?: string, method = "GET") {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest(url, { method, headers });
}

async function adminToken() {
  const res = await login(
    jsonRequest("http://localhost/api/auth/login", {
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    }),
  );
  const setCookie = res.headers.get("set-cookie") || "";
  const match = setCookie.match(new RegExp(`${ADMIN_COOKIE}=([^;]+)`));
  if (!match?.[1]) throw new Error("Expected admin cookie");
  return match[1];
}

describe("SEO admin API", () => {
  beforeEach(async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;
    delete process.env.GSC_TOKEN_KEY;
    await seedTestDb();
  });

  it("blocks the dashboard, settings, and outreach without a token", async () => {
    expect((await dashboard(authed("http://localhost/api/admin/seo/dashboard"))).status).toBe(401);
    expect((await settingsGet(authed("http://localhost/api/admin/seo/settings"))).status).toBe(401);
    expect((await outreachGet(authed("http://localhost/api/admin/seo/outreach"))).status).toBe(401);
  });

  it("reports that Google is not configured and ignores unknown section keys", async () => {
    const token = await adminToken();
    const saved = await settingsPost(
      jsonRequest(
        "http://localhost/api/admin/seo/settings",
        {
          sections: {
            searchConsole: true,
            files: false,
            pageSeo: false,
            topPages: false,
            outreach: false,
            notASection: true,
          },
        },
        token,
      ),
    );
    expect(saved.status).toBe(200);
    const settings = await saved.json();
    expect(settings.configured).toBe(false);
    expect(settings.connected).toBe(false);
    expect(settings.property).toBe("https://madhavam.ewdevelopers.com/");
    expect(settings.sections.searchConsole).toBe(true);
    expect(settings.sections.topPages).toBe(false);
    expect(settings.sections).not.toHaveProperty("notASection");

    const report = await dashboard(
      authed("http://localhost/api/admin/seo/dashboard?preset=28&type=web", token),
    );
    expect(report.status).toBe(200);
    const body = await report.json();
    expect(body.gsc.status).toBe("not_configured");
    expect(body.files).toBeNull();
    expect(body.pageSeo).toBeNull();
  });

  it("creates, updates, and deletes outreach entries", async () => {
    const token = await adminToken();
    const bad = await outreachPost(
      jsonRequest(
        "http://localhost/api/admin/seo/outreach",
        {
          platform: "linkedin",
          date: "2026-12-01",
          postedUrl: "not-a-url",
        },
        token,
      ),
    );
    expect(bad.status).toBe(400);

    const created = await outreachPost(
      jsonRequest(
        "http://localhost/api/admin/seo/outreach",
        {
          platform: "linkedin",
          date: "2026-12-01",
          pagePath: "/",
          shortTitle: "Plot walkthrough",
          ourPage: "https://madhavam.ewdevelopers.com/",
          postedUrl: "https://www.linkedin.com/posts/example",
          notes: "Shared with buyers",
        },
        token,
      ),
    );
    expect(created.status).toBe(201);
    const { entry } = await created.json();
    expect(entry.platformLabel).toBe("LinkedIn");
    expect(entry.pageLabel).toBe("Home");

    const updated = await outreachPatch(
      jsonRequest(
        `http://localhost/api/admin/seo/outreach/${entry.id}`,
        {
          platform: "quora",
          date: "2026-12-02",
          pagePath: "/contact",
          shortTitle: "Updated",
          ourPage: "https://madhavam.ewdevelopers.com/contact",
          postedUrl: "https://www.quora.com/example",
          notes: "",
        },
        token,
        "PATCH",
      ),
      { params: Promise.resolve({ id: entry.id }) },
    );
    expect(updated.status).toBe(200);
    expect((await updated.json()).entry.platformLabel).toBe("Quora");

    const removed = await outreachDelete(
      authed(`http://localhost/api/admin/seo/outreach/${entry.id}`, token, "DELETE"),
      { params: Promise.resolve({ id: entry.id }) },
    );
    expect(removed.status).toBe(200);
    const list = await outreachGet(
      authed("http://localhost/api/admin/seo/outreach", token),
    );
    expect((await list.json()).total).toBe(0);
  });

  it("downloads only the sections that are turned on", async () => {
    const token = await adminToken();
    await settingsPost(
      jsonRequest(
        "http://localhost/api/admin/seo/settings",
        {
          sections: {
            searchConsole: false,
            topPages: false,
            pageSeo: false,
            files: false,
            outreach: true,
          },
        },
        token,
      ),
    );
    await outreachPost(
      jsonRequest(
        "http://localhost/api/admin/seo/outreach",
        {
          platform: "x",
          date: "2026-12-03",
          postedUrl: "https://x.com/example/status/1",
          shortTitle: "Note",
        },
        token,
      ),
    );

    const xlsx = await exportReport(
      authed("http://localhost/api/admin/seo/export?format=xlsx&preset=28&type=web", token),
    );
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get("Content-Type")).toContain("spreadsheet");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ExcelJS.Buffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Summary",
      "Outreach",
    ]);

    await settingsPost(
      jsonRequest(
        "http://localhost/api/admin/seo/settings",
        {
          sections: {
            searchConsole: false,
            topPages: false,
            pageSeo: false,
            files: false,
            outreach: false,
          },
        },
        token,
      ),
    );
    const pdf = await exportReport(
      authed("http://localhost/api/admin/seo/export?format=pdf", token),
    );
    expect(pdf.headers.get("Content-Type")).toContain("pdf");
    const bytes = Buffer.from(await pdf.arrayBuffer());
    expect(bytes.subarray(0, 4).toString()).toBe("%PDF");
  });
});
