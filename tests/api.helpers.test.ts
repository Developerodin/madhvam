import { describe, expect, it } from "vitest";
import { jsonError, jsonOk, parseJson } from "@/lib/api";

const post = (body: BodyInit | null) =>
  new Request("http://localhost/", { method: "POST", body });

describe("api helpers", () => {
  describe("parseJson", () => {
    it("parses a valid JSON body", async () => {
      expect(await parseJson(post('{"a":1}'))).toEqual({ a: 1 });
    });

    it("returns null for malformed JSON", async () => {
      expect(await parseJson(post("{not json"))).toBeNull();
    });

    it("returns null for an empty body", async () => {
      expect(await parseJson(post(""))).toBeNull();
      expect(await parseJson(post(null))).toBeNull();
    });

    it("returns null if the body was already consumed", async () => {
      const r = post('{"a":1}');
      await r.text();
      expect(await parseJson(r)).toBeNull();
    });

    it("passes through valid non-object JSON", async () => {
      expect(await parseJson(post("null"))).toBeNull();
      expect(await parseJson(post("[1,2]"))).toEqual([1, 2]);
      expect(await parseJson(post('"hi"'))).toBe("hi");
    });
  });

  describe("jsonError", () => {
    it("defaults to status 400", async () => {
      const res = jsonError("bad");
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "bad" });
    });

    it("uses a custom status", () => {
      expect(jsonError("nope", 404).status).toBe(404);
      expect(jsonError("busy", 429).status).toBe(429);
    });
  });

  describe("jsonOk", () => {
    it("returns 200 with the data by default", async () => {
      const res = jsonOk({ ok: true });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    });

    it("respects ResponseInit", async () => {
      const res = jsonOk({ id: 1 }, { status: 201, headers: { "x-a": "b" } });
      expect(res.status).toBe(201);
      expect(res.headers.get("x-a")).toBe("b");
    });
  });
});
