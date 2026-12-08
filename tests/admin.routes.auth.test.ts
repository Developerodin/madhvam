import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { middleware } from "@/middleware";
import { signAdminToken } from "@/lib/auth/jwt";
import { ADMIN_COOKIE } from "@/lib/auth/constants";

type Handler = (req: NextRequest, ctx: unknown) => Promise<Response> | Response;
type RouteModule = Partial<Record<string, Handler>>;

const modules = import.meta.glob<RouteModule>(
  "../src/app/api/admin/**/route.ts",
  { eager: true },
);

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** Routes that redirect instead of returning 401 JSON. */
const REDIRECTS: Record<string, string> = {
  "seo/google/start": "/admin/login",
  "seo/google/callback": "google=unauthorized",
};

const cases = Object.entries(modules).flatMap(([file, mod]) => {
  const route = file
    .replace("../src/app/api/admin/", "")
    .replace("/route.ts", "");
  return METHODS.filter((m) => typeof mod[m] === "function").map((method) => ({
    route,
    method,
    handler: mod[method] as Handler,
  }));
});

const ctx = {
  params: Promise.resolve({ id: "000000000000000000000000", number: "1" }),
};

function request(method: string, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/admin/test", {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: method === "GET" || method === "DELETE" ? undefined : "{}",
  });
}

describe("admin API route discovery", () => {
  it("finds every admin route handler", () => {
    expect(Object.keys(modules).length).toBeGreaterThanOrEqual(22);
    expect(cases.length).toBeGreaterThanOrEqual(30);
  });
});

describe("every admin route rejects unauthenticated callers", () => {
  const expectBlocked = async (res: Response, route: string) => {
    const redirect = REDIRECTS[route];
    if (redirect) {
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toContain(redirect);
    } else {
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized" });
    }
  };

  it.each(cases.map((c) => [`${c.method} ${c.route}`, c] as const))(
    "%s without a token",
    async (_name, { route, method, handler }) => {
      await expectBlocked(await handler(request(method), ctx), route);
    },
  );

  it.each(cases.map((c) => [`${c.method} ${c.route}`, c] as const))(
    "%s with a garbage Bearer token",
    async (_name, { route, method, handler }) => {
      const res = await handler(
        request(method, { authorization: "Bearer not.a.jwt" }),
        ctx,
      );
      await expectBlocked(res, route);
    },
  );

  it.each(cases.map((c) => [`${c.method} ${c.route}`, c] as const))(
    "%s with a token signed by another secret",
    async (_name, { route, method, handler }) => {
      const forged = await new SignJWT({ email: "a@b.com" })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("x")
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode("attacker-secret"));
      const res = await handler(
        request(method, { cookie: `${ADMIN_COOKIE}=${forged}` }),
        ctx,
      );
      await expectBlocked(res, route);
    },
  );
});

describe("middleware", () => {
  const mw = (path: string, headers: Record<string, string> = {}) =>
    middleware(new NextRequest(`http://localhost${path}`, { headers }));

  it("returns 401 JSON for /api/admin without a token", async () => {
    const res = await mw("/api/admin/faqs");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("returns 401 for /api/admin with an invalid token", async () => {
    const res = await mw("/api/admin/faqs", { authorization: "Bearer bad" });
    expect(res.status).toBe(401);
  });

  it("passes /api/admin through with a valid Bearer token", async () => {
    const token = await signAdminToken({ sub: "1", email: "a@b.com" });
    const res = await mw("/api/admin/faqs", { authorization: `Bearer ${token}` });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("passes /api/admin through with a valid cookie", async () => {
    const token = await signAdminToken({ sub: "1", email: "a@b.com" });
    const res = await mw("/api/admin/faqs", {
      cookie: `${ADMIN_COOKIE}=${token}`,
    });
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("redirects /admin pages to the login page without a token, with noindex", async () => {
    const res = await mw("/admin/plots");
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/admin/login");
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
  });

  it("lets the login page render without a token, with noindex", async () => {
    const res = await mw("/admin/login");
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
  });

  it("lets a signed-in admin view /admin pages", async () => {
    const token = await signAdminToken({ sub: "1", email: "a@b.com" });
    const res = await mw("/admin", { cookie: `${ADMIN_COOKIE}=${token}` });
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("denies when JWT_SECRET is not configured", async () => {
    const token = await signAdminToken({ sub: "1", email: "a@b.com" });
    const original = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "";
    try {
      const res = await mw("/api/admin/faqs", {
        authorization: `Bearer ${token}`,
      });
      expect(res.status).toBe(401);
    } finally {
      process.env.JWT_SECRET = original;
    }
  });

  it("does not interfere with public paths", async () => {
    const res = await mw("/contact");
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});
