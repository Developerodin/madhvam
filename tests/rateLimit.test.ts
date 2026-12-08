import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientIp, rateLimit } from "@/lib/security/rateLimit";

let seq = 0;
const uniqueKey = (name: string) => `${name}:${Date.now()}:${seq++}`;

describe("rateLimit", () => {
  describe("under the test environment", () => {
    it("never blocks (bypassed for VITEST)", () => {
      const key = uniqueKey("bypass");
      for (let i = 0; i < 50; i += 1) {
        expect(rateLimit(key, 1, 1000).ok).toBe(true);
      }
    });
  });

  describe("real limiter", () => {
    beforeEach(() => {
      vi.stubEnv("VITEST", "");
      vi.stubEnv("NODE_ENV", "development");
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    });

    it("allows requests up to the limit and reports remaining", () => {
      const key = uniqueKey("limit");
      expect(rateLimit(key, 3, 60_000)).toEqual({
        ok: true,
        remaining: 2,
        retryAfterSec: 0,
      });
      expect(rateLimit(key, 3, 60_000).remaining).toBe(1);
      expect(rateLimit(key, 3, 60_000).remaining).toBe(0);
    });

    it("blocks once the limit is hit and reports retryAfterSec", () => {
      const key = uniqueKey("block");
      for (let i = 0; i < 2; i += 1) rateLimit(key, 2, 60_000);
      vi.advanceTimersByTime(10_000);
      const blocked = rateLimit(key, 2, 60_000);
      expect(blocked.ok).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.retryAfterSec).toBe(50);
    });

    it("rounds retryAfterSec up and never returns less than 1", () => {
      const key = uniqueKey("round");
      rateLimit(key, 1, 60_000);
      vi.advanceTimersByTime(59_999);
      expect(rateLimit(key, 1, 60_000).retryAfterSec).toBe(1);
    });

    it("resets after the window expires", () => {
      const key = uniqueKey("reset");
      rateLimit(key, 1, 1000);
      expect(rateLimit(key, 1, 1000).ok).toBe(false);
      vi.advanceTimersByTime(1000);
      const after = rateLimit(key, 1, 1000);
      expect(after.ok).toBe(true);
      expect(after.remaining).toBe(0);
    });

    it("tracks different keys independently", () => {
      const a = uniqueKey("a");
      const b = uniqueKey("b");
      rateLimit(a, 1, 60_000);
      expect(rateLimit(a, 1, 60_000).ok).toBe(false);
      expect(rateLimit(b, 1, 60_000).ok).toBe(true);
    });

    it("with limit 1 allows exactly one request per window", () => {
      const key = uniqueKey("one");
      expect(rateLimit(key, 1, 5000).ok).toBe(true);
      expect(rateLimit(key, 1, 5000).ok).toBe(false);
    });
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost/", { headers });

  it("uses the first address from x-forwarded-for", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.1.1.1, 2.2.2.2, 3.3.3.3" }))).toBe(
      "1.1.1.1",
    );
  });

  it("trims whitespace around the forwarded address", () => {
    expect(clientIp(req({ "x-forwarded-for": "  9.9.9.9  ,8.8.8.8" }))).toBe(
      "9.9.9.9",
    );
  });

  it("falls back to x-real-ip when x-forwarded-for has no usable value", () => {
    expect(
      clientIp(req({ "x-forwarded-for": " , 2.2.2.2", "x-real-ip": "4.4.4.4" })),
    ).toBe("4.4.4.4");
  });

  it("uses x-real-ip when there is no forwarded header", () => {
    expect(clientIp(req({ "x-real-ip": " 5.5.5.5 " }))).toBe("5.5.5.5");
  });

  it("returns unknown when no headers are present or they are blank", () => {
    expect(clientIp(req({}))).toBe("unknown");
    expect(clientIp(req({ "x-real-ip": "   " }))).toBe("unknown");
  });
});
