import { afterEach, describe, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import {
  adminCookieOptions,
  signAdminToken,
  verifyAdminToken,
} from "@/lib/auth/jwt";
import { DEFAULT_JWT_EXPIRES_IN } from "@/lib/auth/constants";

const payload = { sub: "admin-1", email: "a@b.com" };
const secretBytes = (s: string) => new TextEncoder().encode(s);

function decodePayload(token: string) {
  return JSON.parse(
    Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
  );
}

describe("jwt", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("round-trips a signed token", async () => {
    const token = await signAdminToken(payload);
    expect(await verifyAdminToken(token)).toEqual(payload);
  });

  it("throws when signing without JWT_SECRET", async () => {
    vi.stubEnv("JWT_SECRET", "");
    await expect(signAdminToken(payload)).rejects.toThrow(/JWT_SECRET/);
  });

  it("returns null (not throw) when verifying without JWT_SECRET", async () => {
    const token = await signAdminToken(payload);
    vi.stubEnv("JWT_SECRET", "");
    expect(await verifyAdminToken(token)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const expired = await new SignJWT({ email: payload.email })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(payload.sub)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secretBytes(process.env.JWT_SECRET!));
    expect(await verifyAdminToken(expired)).toBeNull();
  });

  it("rejects a token signed with a different secret", async () => {
    const forged = await new SignJWT({ email: payload.email })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(payload.sub)
      .setExpirationTime("1h")
      .sign(secretBytes("some-other-secret"));
    expect(await verifyAdminToken(forged)).toBeNull();
  });

  it("rejects a tampered payload", async () => {
    const token = await signAdminToken(payload);
    const [h, , s] = token.split(".");
    const evil = Buffer.from(
      JSON.stringify({ sub: "attacker", email: "x@y.com", exp: 9999999999 }),
    ).toString("base64url");
    expect(await verifyAdminToken(`${h}.${evil}.${s}`)).toBeNull();
  });

  it("rejects alg=none tokens", async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    expect(await verifyAdminToken(`${header}.${body}.`)).toBeNull();
  });

  it.each(["", "garbage", "a.b", "....", " "])(
    "returns null for malformed input %j",
    async (bad) => {
      expect(await verifyAdminToken(bad)).toBeNull();
    },
  );

  it("returns null when sub is missing", async () => {
    const token = await new SignJWT({ email: "a@b.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(secretBytes(process.env.JWT_SECRET!));
    expect(await verifyAdminToken(token)).toBeNull();
  });

  it("returns null when email is missing or not a string", async () => {
    const noEmail = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("x")
      .setExpirationTime("1h")
      .sign(secretBytes(process.env.JWT_SECRET!));
    expect(await verifyAdminToken(noEmail)).toBeNull();

    const numericEmail = await new SignJWT({ email: 123 })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("x")
      .setExpirationTime("1h")
      .sign(secretBytes(process.env.JWT_SECRET!));
    expect(await verifyAdminToken(numericEmail)).toBeNull();
  });

  describe("expiry configuration", () => {
    const lifetime = async () => {
      const decoded = decodePayload(await signAdminToken(payload));
      return decoded.exp - decoded.iat;
    };

    it("defaults to 8 hours when JWT_EXPIRES_IN is unset", async () => {
      vi.stubEnv("JWT_EXPIRES_IN", "");
      expect(await lifetime()).toBe(DEFAULT_JWT_EXPIRES_IN);
    });

    it("honours a valid JWT_EXPIRES_IN", async () => {
      vi.stubEnv("JWT_EXPIRES_IN", "120");
      expect(await lifetime()).toBe(120);
    });

    it.each(["abc", "-5", "0", "NaN", "Infinity"])(
      "falls back to the default for invalid JWT_EXPIRES_IN %j",
      async (value) => {
        vi.stubEnv("JWT_EXPIRES_IN", value);
        expect(await lifetime()).toBe(DEFAULT_JWT_EXPIRES_IN);
      },
    );
  });

  describe("adminCookieOptions", () => {
    it("is httpOnly, lax, path=/ with the default max age", () => {
      vi.stubEnv("JWT_EXPIRES_IN", "");
      expect(adminCookieOptions()).toMatchObject({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: DEFAULT_JWT_EXPIRES_IN,
      });
    });

    it("is not secure outside production", () => {
      vi.stubEnv("NODE_ENV", "development");
      expect(adminCookieOptions().secure).toBe(false);
    });

    it("is secure in production", () => {
      vi.stubEnv("NODE_ENV", "production");
      expect(adminCookieOptions().secure).toBe(true);
    });

    it("accepts an explicit max age, including 0 to clear", () => {
      expect(adminCookieOptions(0).maxAge).toBe(0);
      expect(adminCookieOptions(42).maxAge).toBe(42);
    });
  });
});
