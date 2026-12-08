import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";

describe("password", () => {
  it("hashes and verifies a password", async () => {
    const hash = await hashPassword("s3cret!");
    expect(hash).not.toBe("s3cret!");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await verifyPassword("s3cret!", hash)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword("right");
    expect(await verifyPassword("wrong", hash)).toBe(false);
    expect(await verifyPassword("Right", hash)).toBe(false);
    expect(await verifyPassword("right ", hash)).toBe(false);
  });

  it("produces a different salt (hash) each time", async () => {
    const [a, b] = await Promise.all([hashPassword("same"), hashPassword("same")]);
    expect(a).not.toBe(b);
    expect(await verifyPassword("same", a)).toBe(true);
    expect(await verifyPassword("same", b)).toBe(true);
  });

  it("handles an empty password without matching non-empty input", async () => {
    const hash = await hashPassword("");
    expect(await verifyPassword("", hash)).toBe(true);
    expect(await verifyPassword("x", hash)).toBe(false);
  });

  it("handles unicode passwords", async () => {
    const hash = await hashPassword("पासवर्ड-🔐");
    expect(await verifyPassword("पासवर्ड-🔐", hash)).toBe(true);
    expect(await verifyPassword("पासवर्ड", hash)).toBe(false);
  });

  it("returns false (does not throw) for a malformed hash", async () => {
    expect(await verifyPassword("x", "not-a-bcrypt-hash")).toBe(false);
    expect(await verifyPassword("x", "")).toBe(false);
  });
});
