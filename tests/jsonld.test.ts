import { describe, expect, it } from "vitest";
import { buildWebPageJsonLd } from "@/lib/jsonld-page";
import { buildHomeJsonLd } from "@/lib/jsonld-home";
import { SITE } from "@/lib/site";
import type { PublicSiteSettings } from "@/lib/content/getters";
import type { FaqItem } from "@/components/home/Faq";

const graphOf = (ld: { "@graph": Record<string, unknown>[] }) => ld["@graph"];

describe("buildWebPageJsonLd", () => {
  const input = { path: "/contact", name: "Contact", description: "d" };

  it("builds an absolute URL and graph ids", () => {
    const [page, crumbs] = graphOf(buildWebPageJsonLd(input));
    expect(page.url).toBe(`${SITE.canonical}/contact`);
    expect(page["@id"]).toBe(`${SITE.canonical}/contact#webpage`);
    expect(crumbs["@id"]).toBe(`${SITE.canonical}/contact#breadcrumb`);
  });

  it("uses a trailing slash for the home page", () => {
    const [page] = graphOf(buildWebPageJsonLd({ ...input, path: "/" }));
    expect(page.url).toBe(`${SITE.canonical}/`);
  });

  it("uses a plain WebPage type by default and merges additional types", () => {
    expect(graphOf(buildWebPageJsonLd(input))[0]["@type"]).toBe("WebPage");
    expect(
      graphOf(buildWebPageJsonLd({ ...input, additionalTypes: ["ContactPage"] }))[0]["@type"],
    ).toEqual(["WebPage", "ContactPage"]);
  });

  it("adds a ContactPoint only for the contact page", () => {
    expect(graphOf(buildWebPageJsonLd(input))[0].mainEntity).toMatchObject({
      "@type": "ContactPoint",
      telephone: SITE.phoneTel,
      email: SITE.enquiryEmail,
    });
    expect(graphOf(buildWebPageJsonLd({ ...input, path: "/terms" }))[0].mainEntity).toBeUndefined();
  });

  it.each([
    ["/contact", "Contact"],
    ["/terms", "Terms"],
    ["/disclaimer-privacy", "Disclaimer & Privacy"],
    ["/", "Home"],
    ["/unknown", "Home"],
  ])("labels the breadcrumb for %s as %s", (path, label) => {
    const crumbs = graphOf(buildWebPageJsonLd({ ...input, path }))[1] as {
      itemListElement: { name: string; position: number }[];
    };
    expect(crumbs.itemListElement).toHaveLength(2);
    expect(crumbs.itemListElement[0]).toMatchObject({ position: 1, name: "Home" });
    expect(crumbs.itemListElement[1]).toMatchObject({ position: 2, name: label });
  });

  it("honours a custom dateModified and defaults otherwise", () => {
    expect(graphOf(buildWebPageJsonLd({ ...input, dateModified: "2027-01-01" }))[0].dateModified).toBe(
      "2027-01-01",
    );
    expect(graphOf(buildWebPageJsonLd(input))[0].dateModified).toBe("2026-10-22");
  });

  it("is JSON-serialisable", () => {
    expect(() => JSON.stringify(buildWebPageJsonLd(input))).not.toThrow();
  });
});

describe("buildHomeJsonLd", () => {
  const site = {
    ...SITE,
    hero: {},
    seo: { homeTitle: "Home title", homeDescription: "Home desc" },
  } as unknown as PublicSiteSettings;

  const typesOf = (ld: ReturnType<typeof buildHomeJsonLd>) =>
    graphOf(ld as never).map((n) => n["@type"]);

  it("emits the core entities without an FAQ when there are no FAQs", () => {
    const ld = buildHomeJsonLd(site);
    expect(ld["@context"]).toBe("https://schema.org");
    expect(typesOf(ld)).toEqual(["Organization", "WebSite", "WebPage", "Residence"]);
  });

  it("falls back to the site name when seo.homeTitle is missing", () => {
    const noSeo = { ...site, seo: undefined } as unknown as PublicSiteSettings;
    const page = graphOf(buildHomeJsonLd(noSeo) as never).find((n) => n["@type"] === "WebPage");
    expect(page?.name).toBe(SITE.name);
    expect(page?.description).toBeUndefined();
  });

  it("appends an FAQPage with HTML stripped and whitespace collapsed", () => {
    const faqs = [
      { question: "Q1?", answerHtml: "<p>Hello   <strong>world</strong></p>\n<p>two</p>" },
      { question: "Q2?", answerHtml: "" },
    ] as unknown as FaqItem[];
    const ld = buildHomeJsonLd(site, faqs);
    const faq = graphOf(ld as never).find((n) => n["@type"] === "FAQPage") as {
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };
    expect(faq.mainEntity).toHaveLength(2);
    expect(faq.mainEntity[0].acceptedAnswer.text).toBe("Hello world two");
    expect(faq.mainEntity[1].acceptedAnswer.text).toBe("");
  });

  it("references ids consistently with the canonical origin", () => {
    const nodes = graphOf(buildHomeJsonLd(site) as never);
    const ids = nodes.map((n) => n["@id"]);
    expect(ids).toEqual([
      `${SITE.canonical}/#organization`,
      `${SITE.canonical}/#website`,
      `${SITE.canonical}/#webpage`,
      `${SITE.canonical}/#residence`,
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is JSON-serialisable", () => {
    expect(() => JSON.stringify(buildHomeJsonLd(site))).not.toThrow();
  });
});
