import fs from "node:fs";
import path from "node:path";

interface GraphNode {
  "@type"?: string;
  "@id"?: string;
  url?: string;
  name?: string;
  publisher?: { "@id"?: string };
  potentialAction?: unknown;
  logo?: {
    "@type"?: string;
    url?: string;
    width?: number;
    height?: number;
  };
  sameAs?: string[];
}

interface JsonLdGraph {
  "@context"?: string;
  "@graph"?: GraphNode[];
}

describe("index.html JSON-LD schema (SITE-SCHEMA-DUP-1)", () => {
  const indexHtmlPath = path.resolve(__dirname, "../../../index.html");
  const html = fs.readFileSync(indexHtmlPath, "utf8");
  const scriptMatches = [
    ...html.matchAll(
      /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];

  it("contains exactly one application/ld+json block", () => {
    const typeOccurrences = html.match(/application\/ld\+json/g) ?? [];
    expect(typeOccurrences).toHaveLength(1);
    expect(scriptMatches).toHaveLength(1);
  });

  it("parses cleanly as valid JSON with exactly one Organization and one WebSite in @graph", () => {
    const parsed = JSON.parse(scriptMatches[0][1]) as JsonLdGraph;
    expect(parsed["@context"]).toBe("https://schema.org");
    expect(Array.isArray(parsed["@graph"])).toBe(true);

    const graph = parsed["@graph"] ?? [];
    const organizations = graph.filter((node) => node["@type"] === "Organization");
    const websites = graph.filter((node) => node["@type"] === "WebSite");

    expect(organizations).toHaveLength(1);
    expect(websites).toHaveLength(1);
    expect(websites[0].url).toBe("https://maxp.online");
    expect(websites[0].name).toBe("MaxP");
    expect(websites[0].publisher).toEqual({
      "@id": "https://maxp.online/#organization",
    });
    expect(websites[0].potentialAction).toBeUndefined();
  });

  it("contains zero SearchAction references across index.html", () => {
    expect(html.match(/SearchAction/g) ?? []).toHaveLength(0);
  });

  it("defines Organization logo as ImageObject with url/width/height and Twitter sameAs", () => {
    const parsed = JSON.parse(scriptMatches[0][1]) as JsonLdGraph;
    const org = (parsed["@graph"] ?? []).find(
      (node) => node["@type"] === "Organization",
    );

    expect(org).toBeDefined();
    expect(org?.logo).toEqual(
      expect.objectContaining({
        "@type": "ImageObject",
        url: expect.stringMatching(/^https:\/\/maxp\.online\//),
        width: expect.any(Number),
        height: expect.any(Number),
      }),
    );
    expect(org?.logo?.width).toBeGreaterThan(0);
    expect(org?.logo?.height).toBeGreaterThan(0);
    expect(Array.isArray(org?.sameAs)).toBe(true);
    expect(org?.sameAs).toContain("https://twitter.com/maxponline");
  });
});
