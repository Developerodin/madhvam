import { beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { requireAdmin, requireAdminOrThrow } from "@/lib/auth/requireAdmin";
import { ADMIN_COOKIE, signAdminToken } from "@/lib/auth/jwt";

let token: string;

beforeAll(async () => {
  token = await signAdminToken({ sub: "id-1", email: "a@b.com" });
});

const req = (headers: Record<string, string> = {}) =>
  new NextRequest("http://localhost/api/admin/x", { headers });

describe("requireAdmin", () => {
  it("accepts a valid Bearer token", async () => {
    const admin = await requireAdmin(req({ authorization: `Bearer ${token}` }));
    expect(admin).toEqual({ sub: "id-1", email: "a@b.com" });
  });

  it("accepts a valid cookie", async () => {
    const admin = await requireAdmin(
      req({ cookie: `${ADMIN_COOKIE}=${token}` }),
    );
    expect(admin?.sub).toBe("id-1");
  });

  it("trims whitespace around the Bearer token", async () => {
    const admin = await requireAdmin(
      req({ authorization: `Bearer   ${token}  ` }),
    );
    expect(admin?.sub).toBe("id-1");
  });

  it("returns null when there are no credentials", async () => {
    expect(await requireAdmin(req())).toBeNull();
  });

  it("returns null with no request and no cookie store", async () => {
    expect(await requireAdmin()).toBeNull();
  });

  it("returns null for 'Bearer ' with an empty token", async () => {
    expect(await requireAdmin(req({ authorization: "Bearer " }))).toBeNull();
  });

  it("does not accept a non-Bearer scheme", async () => {
    expect(await requireAdmin(req({ authorization: `Basic ${token}` }))).toBeNull();
    expect(await requireAdmin(req({ authorization: token }))).toBeNull();
  });

  it("is case sensitive on the Bearer scheme", async () => {
    expect(await requireAdmin(req({ authorization: `bearer ${token}` }))).toBeNull();
  });

  it("returns null for an invalid Bearer token", async () => {
    expect(await requireAdmin(req({ authorization: "Bearer nope" }))).toBeNull();
  });

  it("prefers the Bearer header over the cookie", async () => {
    // An invalid header must not silently fall through to a valid cookie
    const admin = await requireAdmin(
      req({
        authorization: "Bearer invalid",
        cookie: `${ADMIN_COOKIE}=${token}`,
      }),
    );
    expect(admin).toBeNull();
  });

  it("uses the cookie when the Authorization header is not Bearer", async () => {
    const admin = await requireAdmin(
      req({
        authorization: "Basic abc",
        cookie: `${ADMIN_COOKIE}=${token}`,
      }),
    );
    expect(admin?.sub).toBe("id-1");
  });
});

describe("requireAdminOrThrow", () => {
  it("returns the admin when authorised", async () => {
    const admin = await requireAdminOrThrow(
      req({ authorization: `Bearer ${token}` }),
    );
    expect(admin.email).toBe("a@b.com");
  });

  it("throws a 401 JSON Response when unauthorised", async () => {
    let thrown: unknown;
    try {
      await requireAdminOrThrow(req());
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Response);
    const res = thrown as Response;
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });
});
