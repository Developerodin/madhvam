import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { seedTestDb } from "./helpers/seedTestDb";
import { POST as createEnquiry } from "@/app/api/public/enquiries/route";
import { Enquiry } from "@/models";

describe("Enquiry API", () => {
  beforeEach(async () => {
    await seedTestDb();
  });

  it("rejects short phone numbers", async () => {
    const res = await createEnquiry(
      new NextRequest("http://localhost/api/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test Buyer",
          phone: "12345",
        }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("stores a valid enquiry", async () => {
    const res = await createEnquiry(
      new NextRequest("http://localhost/api/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test Buyer",
          phone: "+91 98765 43210",
          email: "buyer@example.com",
          message: "Site visit please",
        }),
      }),
    );
    expect(res.status).toBe(201);
    const count = await Enquiry.countDocuments({ name: "Test Buyer" });
    expect(count).toBe(1);
  });

  it("ignores honeypot-filled submissions without storing", async () => {
    const before = await Enquiry.countDocuments();
    const res = await createEnquiry(
      new NextRequest("http://localhost/api/public/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Bot Buyer",
          phone: "+91 98765 43210",
          company: "Spam Corp",
        }),
      }),
    );
    expect(res.status).toBe(201);
    const after = await Enquiry.countDocuments();
    expect(after).toBe(before);
  });

  describe("edge cases", () => {
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      createEnquiry(
        new NextRequest("http://localhost/api/public/enquiries", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: typeof body === "string" ? body : JSON.stringify(body),
        }),
      );

    it("rejects malformed JSON", async () => {
      const res = await post("{not json");
      expect(res.status).toBe(400);
    });

    it("rejects an empty body", async () => {
      const res = await createEnquiry(
        new NextRequest("http://localhost/api/public/enquiries", {
          method: "POST",
        }),
      );
      expect(res.status).toBe(400);
    });

    it.each([null, [], "text", 42])("rejects a non-object payload %j", async (body) => {
      expect((await post(body)).status).toBe(400);
    });

    it("rejects a missing name", async () => {
      expect((await post({ phone: "9876543210" })).status).toBe(400);
    });

    it("rejects a one-character or whitespace-padded short name", async () => {
      expect((await post({ name: "A", phone: "9876543210" })).status).toBe(400);
      expect((await post({ name: "  A  ", phone: "9876543210" })).status).toBe(400);
    });

    it("accepts a two-character name and trims it", async () => {
      const res = await post({ name: "  Jo  ", phone: "9876543210" });
      expect(res.status).toBe(201);
      expect(await Enquiry.countDocuments({ name: "Jo" })).toBe(1);
    });

    it("rejects a missing or blank phone", async () => {
      expect((await post({ name: "Test Buyer" })).status).toBe(400);
      expect((await post({ name: "Test Buyer", phone: "   " })).status).toBe(400);
    });

    it("rejects an invalid email but allows an empty one", async () => {
      expect(
        (await post({ name: "Test Buyer", phone: "9876543210", email: "nope" }))
          .status,
      ).toBe(400);
      expect(
        (await post({ name: "Test Buyer", phone: "9876543210", email: "" }))
          .status,
      ).toBe(201);
    });

    it("accepts a 10-digit phone written with punctuation", async () => {
      const res = await post({ name: "Test Buyer", phone: "(+91) 98-765-43210" });
      expect(res.status).toBe(201);
    });

    it("rejects a 9-digit phone and a phone made only of symbols", async () => {
      expect((await post({ name: "Test Buyer", phone: "987654321" })).status).toBe(400);
      expect((await post({ name: "Test Buyer", phone: "+-()- " })).status).toBe(400);
      expect((await post({ name: "Test Buyer", phone: "abcdefghijkl" })).status).toBe(400);
    });

    it("accepts exactly 10 digits", async () => {
      expect((await post({ name: "Test Buyer", phone: "1234567890" })).status).toBe(201);
    });

    it("treats a whitespace-only honeypot as empty and stores the enquiry", async () => {
      const res = await post({
        name: "Real Person",
        phone: "9876543210",
        company: "   ",
      });
      expect(res.status).toBe(201);
      expect(await Enquiry.countDocuments({ name: "Real Person" })).toBe(1);
    });

    it("silently succeeds for honeypot bots before phone-digit validation", async () => {
      // Honeypot is checked after schema validation but before phone-digit validation
      const res = await post({ name: "Bot", phone: "1", company: "x" });
      expect(res.status).toBe(201);
      expect(await Enquiry.countDocuments({ name: "Bot" })).toBe(0);
    });

    it("stores an extra-long message and unicode names", async () => {
      const message = "x".repeat(20000);
      const res = await post({
        name: "रवि कुमार",
        phone: "9876543210",
        message,
      });
      expect(res.status).toBe(201);
      const saved = await Enquiry.findOne({ name: "रवि कुमार" }).lean();
      expect(saved?.message).toHaveLength(20000);
      expect(saved?.status).toBe("new");
    });

    it("stores HTML in the message verbatim without executing or failing", async () => {
      const res = await post({
        name: "Test Buyer",
        phone: "9876543210",
        message: "<script>alert(1)</script>",
      });
      expect(res.status).toBe(201);
    });

    it("ignores unknown fields such as status (no mass assignment)", async () => {
      const res = await post({
        name: "Mass Assign",
        phone: "9876543210",
        status: "closed",
        _id: "abc",
      });
      expect(res.status).toBe(201);
      const saved = await Enquiry.findOne({ name: "Mass Assign" }).lean();
      expect(saved?.status).toBe("new");
    });
  });

  describe("rate limiting", () => {
    beforeEach(() => {
      vi.stubEnv("VITEST", "");
      vi.stubEnv("NODE_ENV", "development");
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("returns 429 after 8 enquiries from one IP and isolates other IPs", async () => {
      const send = (ip: string) =>
        createEnquiry(
          new NextRequest("http://localhost/api/public/enquiries", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-forwarded-for": ip,
            },
            body: JSON.stringify({ name: "Rate Test", phone: "9876543210" }),
          }),
        );
      const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
      for (let i = 0; i < 8; i += 1) {
        expect((await send(ip)).status).toBe(201);
      }
      const blocked = await send(ip);
      expect(blocked.status).toBe(429);
      expect(await blocked.json()).toEqual({
        error: "Too many enquiries. Please try again later.",
      });
      expect((await send("198.51.100.250")).status).toBe(201);
    });
  });
});
