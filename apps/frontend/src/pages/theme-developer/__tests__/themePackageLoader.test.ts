// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseThemePackageFile } from "../themePackageLoader";

const toJsdomU8 = (text: string) => new Uint8Array(strToU8(text));

describe("themePackageLoader", () => {
  it("extracts theme.json, theme.css, blocks/*.html|.css|.json, and rewrites asset URLs", async () => {
    const uploadImage = vi.fn().mockResolvedValue({
      url: "https://cdn.example.com/uploads/hero-converted.webp",
    });

    const zipBytes = zipSync({
      "my-theme/theme.json": toJsdomU8(
        JSON.stringify({
          id: "zip-bundle-qa",
          name: "Zip Bundle QA",
          direction: "rtl",
          tokens: {},
          pages: {
            home: { sections: [{ type: "declarative-block", variant: "promo-card" }] },
            shop: { sections: ["product-grid"] },
            pdp: { sections: ["product-info"] },
            cart: { sections: ["cart-items"] },
          },
        }),
      ),
      "my-theme/theme.css": toJsdomU8(".hero-bg { background-image: url('assets/hero.png'); }"),
      "my-theme/blocks/promo-card.html": toJsdomU8(
        '<div class="promo"><img src="assets/hero.png" /><h3>{{settings.title}}</h3></div>',
      ),
      "my-theme/blocks/promo-card.css": toJsdomU8(".promo { border: 1px solid #ccc; }"),
      "my-theme/blocks/promo-card.json": toJsdomU8(
        JSON.stringify({
          label: "بطاقة ترويج",
          fields: [{ key: "title", label: "العنوان", type: "text" }],
        }),
      ),
      "my-theme/assets/hero.png": new Uint8Array([137, 80, 78, 71]),
    });

    const fakeZipFile = {
      name: "zip-bundle-qa.zip",
      arrayBuffer: async () =>
        zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
    } as unknown as File;

    const result = await parseThemePackageFile(fakeZipFile, uploadImage);
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(result.blocksImportedCount).toBe(1);
    expect(result.customCssText).toBe(
      ".hero-bg { background-image: url('https://cdn.example.com/uploads/hero-converted.webp'); }",
    );
    const blocks = result.json["customBlocks"] as Array<Record<string, unknown>>;
    expect(blocks).toHaveLength(1);
    expect(blocks[0]["id"]).toBe("promo-card");
    expect(blocks[0]["label"]).toBe("بطاقة ترويج");
    expect(blocks[0]["template"]).toContain(
      "https://cdn.example.com/uploads/hero-converted.webp",
    );
  });
});
