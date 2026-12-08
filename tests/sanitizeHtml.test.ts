import { describe, expect, it } from "vitest";
import { sanitizeRichHtml } from "@/lib/security/sanitizeHtml";

describe("sanitizeRichHtml", () => {
  it("removes script tags and their contents", () => {
    const out = sanitizeRichHtml('<p>Hi</p><script>alert(1)</script>');
    expect(out).toBe("<p>Hi</p>");
  });

  it("strips inline event handlers", () => {
    const out = sanitizeRichHtml('<p onclick="x()" class="c">Hi</p>');
    expect(out).not.toMatch(/onclick/i);
    expect(out).toContain('class="c"');
  });

  it("drops javascript: hrefs but keeps the link text", () => {
    const out = sanitizeRichHtml('<a href="javascript:alert(1)">click</a>');
    expect(out).not.toMatch(/javascript:/i);
    expect(out).toContain("click");
  });

  it("drops mixed-case and whitespace-obfuscated javascript: schemes", () => {
    const out = sanitizeRichHtml('<a href="JaVaScRiPt:alert(1)">x</a>');
    expect(out).not.toMatch(/javascript:/i);
  });

  it("drops data: URLs in links", () => {
    const out = sanitizeRichHtml(
      '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>',
    );
    expect(out).not.toMatch(/data:/i);
  });

  it("forces rel=noopener noreferrer on links, overriding user rel", () => {
    const out = sanitizeRichHtml(
      '<a href="https://example.com" target="_blank" rel="me">x</a>',
    );
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('rel="me"');
    expect(out).toContain('target="_blank"');
  });

  it("keeps http, https, mailto and tel links", () => {
    for (const href of [
      "http://a.com",
      "https://a.com",
      "mailto:a@b.com",
      "tel:+919999999999",
    ]) {
      expect(sanitizeRichHtml(`<a href="${href}">x</a>`)).toContain(
        `href="${href}"`,
      );
    }
  });

  it("removes disallowed tags such as iframe, img, style, object", () => {
    const out = sanitizeRichHtml(
      '<iframe src="https://evil"></iframe><img src=x onerror=alert(1)><style>p{}</style><object data="x"></object><p>ok</p>',
    );
    expect(out).toBe("<p>ok</p>");
  });

  it("keeps the allowlisted formatting tags", () => {
    const html =
      "<p><strong>a</strong><em>b</em><u>c</u></p><ul><li>d</li></ul><ol><li>e</li></ol><h3>f</h3><h4>g</h4><blockquote>h</blockquote>";
    expect(sanitizeRichHtml(html)).toBe(html);
  });

  it("removes disallowed attributes such as style and id", () => {
    const out = sanitizeRichHtml('<p style="color:red" id="x">a</p>');
    expect(out).toBe("<p>a</p>");
  });

  it("returns an empty string for empty, null and undefined input", () => {
    expect(sanitizeRichHtml("")).toBe("");
    expect(sanitizeRichHtml(null as unknown as string)).toBe("");
    expect(sanitizeRichHtml(undefined as unknown as string)).toBe("");
  });

  it("escapes stray angle brackets in text", () => {
    const out = sanitizeRichHtml("1 < 2 & 3 > 2");
    expect(out).toContain("&lt;");
    expect(out).toContain("&amp;");
  });

  it("neutralises broken or nested markup tricks", () => {
    const out = sanitizeRichHtml("<scr<script>ipt>alert(1)</scr</script>ipt>");
    expect(out).not.toMatch(/<script/i);
  });
});
