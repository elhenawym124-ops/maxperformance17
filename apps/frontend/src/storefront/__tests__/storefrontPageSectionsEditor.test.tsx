// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import StorefrontPageSectionsEditor from "../../components/store/StorefrontPageSectionsEditor";
import { getStorefrontThemePreset } from "../themes";
import { getStorefrontPageOverridesFromDesignTokens } from "../utils/pageOverrides";
import { validateStorefrontPageOverrides } from "../utils/pageOverrideValidation";
import {
  getButton,
  getField,
  getFields,
  getPageTab,
  getSectionCard,
} from "./sectionsEditorQueries";

vi.mock("../../services/imageGalleryService", () => ({
  default: {
    listImages: vi.fn().mockResolvedValue([
      {
        id: "gallery-1",
        url: "https://cdn.example.com/gallery/lookbook-card.jpg",
        filename: "lookbook-card.jpg",
      },
    ]),
    uploadImage: vi.fn(),
  },
  imageGalleryService: {
    listImages: vi.fn().mockResolvedValue([
      {
        id: "gallery-1",
        url: "https://cdn.example.com/gallery/lookbook-card.jpg",
        filename: "lookbook-card.jpg",
      },
    ]),
    uploadImage: vi.fn(),
  },
}));

// Every change re-renders the whole editor, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30000 });

afterEach(() => {
  cleanup();
});

describe("StorefrontPageSectionsEditor", () => {
  const availableCategories = [
    {
      id: "heels",
      name: "Heels",
      slug: "heels",
      image: "https://cdn.example.com/categories/heels.jpg",
      description: "Sharp heels for polished looks.",
    },
    {
      id: "sandals",
      name: "Sandals",
      slug: "sandals",
      image: "https://cdn.example.com/categories/sandals.jpg",
      description: "Day-to-night sandals for lighter outfits.",
    },
    {
      id: "flats",
      name: "Flats",
      slug: "flats",
      image: "https://cdn.example.com/categories/flats.jpg",
      description: "Flats built for longer work days.",
    },
  ];

  const availableProducts = [
    {
      id: "prod-crystal-heel",
      name: "Crystal Heel",
      slug: "crystal-heel",
      categoryId: "heels",
      categoryName: "Heels",
    },
    {
      id: "prod-velvet-mule",
      name: "Velvet Mule",
      slug: "velvet-mule",
      categoryId: "flats",
      categoryName: "Flats",
    },
  ];

  const StatefulEditor = ({
    themeId = "modern-minimal",
    categories = [],
    products = [],
    catalogLoading = false,
    autoValidate = false,
  }: {
    themeId?: string;
    categories?: Array<{
      id: string;
      name: string;
      slug: string;
      image?: string;
      description?: string;
    }>;
    products?: Array<{
      id: string;
      name: string;
      slug: string;
      categoryId?: string;
      categoryName?: string;
    }>;
    catalogLoading?: boolean;
    autoValidate?: boolean;
  }) => {
    const [designTokens, setDesignTokens] = React.useState<Record<string, unknown>>({
      themeId,
    });
    const validationIssues = React.useMemo(
      () =>
        autoValidate
          ? validateStorefrontPageOverrides({
              overrides: getStorefrontPageOverridesFromDesignTokens(designTokens),
              categories,
              products,
            }).issues
          : [],
      [autoValidate, categories, designTokens, products],
    );

    return (
      <>
        <StorefrontPageSectionsEditor
          themeId={themeId}
          designTokens={designTokens}
          availableCategories={categories}
          availableProducts={products}
          catalogLoading={catalogLoading}
          validationIssues={validationIssues}
          onChange={setDesignTokens}
        />
        <pre data-testid="design-tokens">{JSON.stringify(designTokens)}</pre>
      </>
    );
  };

  const readDesignTokens = (): Record<string, unknown> =>
    JSON.parse(screen.getByTestId("design-tokens").textContent || "{}");

  const readPageOverrideSections = (pageKey: string) =>
    getStorefrontPageOverridesFromDesignTokens(readDesignTokens())[pageKey]?.sections ?? [];

  const findSectionOverride = (pageKey: string, sectionType: string) => {
    const sections = readPageOverrideSections(pageKey);

    return sections.find(
      (section): section is Record<string, unknown> =>
        typeof section === "object" &&
        section !== null &&
        !Array.isArray(section) &&
        section["type"] === sectionType,
    );
  };

  /** Theme sections of a page with one section changed, as the editor saves them. */
  const themeSectionsWith = (
    pageKey: string,
    sectionType: string,
    change: { variant?: string; settings: Record<string, unknown> },
  ) => {
    const sections = getStorefrontThemePreset("modern-minimal").pages[pageKey]!
      .sections as Array<{ type: string; settings?: Record<string, unknown> }>;
    expect(sections.map((section) => section.type)).toContain(sectionType);

    return sections.map((section) =>
      section.type === sectionType
        ? {
            ...section,
            ...change,
            settings: { ...section.settings, ...change.settings },
          }
        : section,
    );
  };

  it("writes section variants and settings into page overrides", async () => {
    const user = userEvent.setup();

    render(<StatefulEditor />);

    await user.click(getPageTab("المتجر"));
    const shopGridSection = getSectionCard("product-grid");
    await user.selectOptions(
      getField("النسخة البصرية", shopGridSection),
      "overlay-card",
    );
    await user.clear(getField("عنوان الشبكة"));
    await user.type(getField("عنوان الشبكة"), "Latest Drops");
    await user.clear(getField("العدد في الصفحة"));
    await user.type(getField("العدد في الصفحة"), "6");

    expect(
      getStorefrontPageOverridesFromDesignTokens(readDesignTokens()),
    ).toEqual({
      shop: {
        sections: themeSectionsWith("shop", "product-grid", {
          variant: "overlay-card",
          settings: { title: "Latest Drops", limit: 6 },
        }),
      },
    });
  });

  it("removes page overrides when section settings are cleared back to defaults", async () => {
    const user = userEvent.setup();

    render(<StatefulEditor />);

    await user.click(getPageTab("السلة"));
    // The theme sets no value for this field, so clearing it restores the default.
    const subtotalLabelInput = getField("نص المجموع الفرعي");
    await user.type(subtotalLabelInput, "Items total");

    expect(
      getStorefrontPageOverridesFromDesignTokens(readDesignTokens()),
    ).toEqual({
      cart: {
        sections: themeSectionsWith("cart", "order-summary", {
          settings: { subtotalLabel: "Items total" },
        }),
      },
    });

    await user.clear(subtotalLabelInput);

    expect(getStorefrontPageOverridesFromDesignTokens(readDesignTokens())).toEqual(
      {},
    );
  });

  it("shows the extra theme pages that come from Solea Femme", () => {
    render(<StatefulEditor themeId="solea-femme" />);

    expect(getPageTab("التخفيضات")).toBeInTheDocument();
    expect(getPageTab("التصنيفات")).toBeInTheDocument();
    expect(getPageTab("اللوك بوك")).toBeInTheDocument();
    expect(getPageTab("دليل المقاسات")).toBeInTheDocument();
  });

  it("persists custom pages that are created from the editor", async () => {
    const user = userEvent.setup();
    const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("about-us");

    render(<StatefulEditor />);

    await user.click(getButton(/\+ إضافة صفحة جديدة/i));

    expect(getStorefrontPageOverridesFromDesignTokens(readDesignTokens())).toEqual({
      "about-us": {
        sections: ["hero-banner", "product-grid", "newsletter"],
      },
    });
    expect(getPageTab("About Us")).toHaveTextContent("About Us (3)");

    promptSpy.mockRestore();
  });

  it("edits lookbook category cards through the structured editor UI", async () => {
    const user = userEvent.setup();

    render(<StatefulEditor themeId="solea-femme" />);

    await user.click(getButton(/\+ إضافة بطاقة Lookbook/i));

    const categoryInputs = getFields("مفتاح التصنيف");
    const titleInputs = getFields("عنوان البطاقة");
    const subtitleInputs = getFields("الوصف القصير");
    const moodInputs = getFields("الـ Mood");
    const linkInputs = getFields("رابط البطاقة");

    const lastIndex = titleInputs.length - 1;

    await user.type(categoryInputs[lastIndex]!, "mules");
    await user.type(titleInputs[lastIndex]!, "SoftMuleEdit");
    await user.click(subtitleInputs[lastIndex]!);
    await user.paste("LightEveningLook");
    await user.click(moodInputs[lastIndex]!);
    await user.paste("EveningMood");
    await user.click(linkInputs[lastIndex]!);
    await user.paste("/shop?category=mules");

    expect(findSectionOverride("home", "lookbook-showcase")).toEqual(
      expect.objectContaining({
        type: "lookbook-showcase",
        settings: expect.objectContaining({
          categoryCards: expect.stringContaining(
            "mules|SoftMuleEdit|LightEveningLook|EveningMood||/shop?category=mules",
          ),
        }),
      }),
    );
  });

  it("edits dynamic size guide rows through the structured editor UI", async () => {
    const user = userEvent.setup();

    render(<StatefulEditor themeId="solea-femme" />);

    await user.click(getPageTab("صفحة المنتج"));

    await user.click(getButton(/\+ إضافة صف مقاس/i));

    const cmInputs = getFields("CM");

    const lastIndex = cmInputs.length - 1;
    const rowCard = screen
      .getByText(`صف مقاس #${lastIndex + 1}`)
      .closest("div.rounded-xl");

    expect(rowCard).not.toBeNull();

    await user.selectOptions(getField("نوع Target", rowCard!), "product");
    await user.type(getField("المنتج المستهدف", rowCard!), "velvet-mule");
    await user.type(getField("EU", rowCard!), "40");
    await user.type(getField("UK", rowCard!), "7");
    await user.type(getField("US", rowCard!), "9");
    await user.type(getField("CM", rowCard!), "25.1");

    expect(findSectionOverride("pdp", "size-guide")).toEqual(
      expect.objectContaining({
        type: "size-guide",
        settings: expect.objectContaining({
          guideRows: expect.stringContaining("product:velvet-mule|40|7|9|25.1"),
        }),
      }),
    );
  });

  it("shows an explicit PDP checkout visibility status and toggles the section", async () => {
    const user = userEvent.setup();

    render(<StatefulEditor />);

    await user.click(getPageTab("صفحة المنتج"));

    expect(
      screen.getByText("حالة الشيك أوت داخل صفحة المنتج"),
    ).toBeInTheDocument();
    expect(screen.getByText("غير ظاهر حاليًا")).toBeInTheDocument();

    await user.click(getButton("إظهار الشيك أوت"));

    expect(readPageOverrideSections("pdp")).toContain("pdp-checkout");
    expect(screen.getByText("ظاهر الآن")).toBeInTheDocument();
    expect(getButton("الانتقال للقسم")).toBeInTheDocument();

    await user.click(getButton("إخفاء الشيك أوت"));

    expect(readPageOverrideSections("pdp")).not.toContain("pdp-checkout");
    expect(screen.getByText("غير ظاهر حاليًا")).toBeInTheDocument();
  });

  it("selects lookbook categories from loaded storefront data", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
      />,
    );

    const categorySelects = getFields("التصنيف");
    await user.selectOptions(categorySelects[0]!, "sandals");

    expect(findSectionOverride("home", "lookbook-showcase")).toEqual(
      expect.objectContaining({
        type: "lookbook-showcase",
        settings: expect.objectContaining({
          categoryCards: expect.stringContaining("sandals|من المكتب إلى العشاء|"),
        }),
      }),
    );
  });

  it("autofills a new lookbook card and replaces its image from the media picker", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
      />,
    );

    await user.click(getButton(/\+ إضافة بطاقة Lookbook/i));

    const categorySelects = getFields("التصنيف");
    await user.selectOptions(categorySelects[categorySelects.length - 1]!, "sandals");

    await user.click(
      getFields(/اختيار صورة البطاقة/i).slice(-1)[0]!,
    );

    const galleryImage = await screen.findByText("lookbook-card.jpg");
    await user.click(galleryImage.closest("button")!);

    expect(findSectionOverride("home", "lookbook-showcase")).toEqual(
      expect.objectContaining({
        type: "lookbook-showcase",
        settings: expect.objectContaining({
          categoryCards: expect.stringContaining(
            "sandals|Sandals|Day-to-night sandals for lighter outfits.|Category Edit|https://cdn.example.com/gallery/lookbook-card.jpg|/shop?category=sandals",
          ),
        }),
      }),
    );
  });

  it("duplicates and reorders lookbook cards through structured actions", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
      />,
    );

    await user.click(getButton(/\+ إضافة بطاقة Lookbook/i));

    const categorySelects = getFields("التصنيف");
    await user.selectOptions(categorySelects[categorySelects.length - 1]!, "flats");

    await user.click(getField("نسخ البطاقة 5"));

    const titleInputs = getFields("عنوان البطاقة");
    await user.clear(titleInputs[titleInputs.length - 1]!);
    await user.type(titleInputs[titleInputs.length - 1]!, "FlatsCopy");

    await user.click(getField("تحريك البطاقة 6 لأعلى"));

    const lookbookSection = findSectionOverride("home", "lookbook-showcase");
    const categoryCards = String(
      (lookbookSection?.settings as Record<string, unknown>)?.categoryCards || "",
    )
      .split("\n")
      .slice(-2);

    expect(categoryCards[0]).toContain("flats|FlatsCopy|");
    expect(categoryCards[1]).toContain("flats|Flats|");
  });

  it("selects size guide targets from loaded storefront products", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
        products={availableProducts}
      />,
    );

    await user.click(getPageTab("صفحة المنتج"));
    await user.click(getButton(/\+ إضافة صف مقاس/i));

    const cmInputs = getFields("CM");
    const lastIndex = cmInputs.length - 1;
    const rowCard = screen
      .getByText(`صف مقاس #${lastIndex + 1}`)
      .closest("div.rounded-xl");

    expect(rowCard).not.toBeNull();

    await user.selectOptions(getField("نوع Target", rowCard!), "product");
    await user.selectOptions(getField("المنتج المستهدف", rowCard!), "velvet-mule");
    await user.type(getField("EU", rowCard!), "40");
    await user.type(getField("UK", rowCard!), "7");
    await user.type(getField("US", rowCard!), "9");
    await user.type(getField("CM", rowCard!), "25.1");

    expect(findSectionOverride("pdp", "size-guide")).toEqual(
      expect.objectContaining({
        type: "size-guide",
        settings: expect.objectContaining({
          guideRows: expect.stringContaining("product:velvet-mule|40|7|9|25.1"),
        }),
      }),
    );
  });

  it("autofills size guide override copy from selected product targets", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
        products={availableProducts}
      />,
    );

    await user.click(getPageTab("صفحة المنتج"));
    await user.click(getButton(/\+ إضافة تخصيص عنوان/i));

    const overrideCard = screen
      .getByText("تخصيص عنوان #4")
      .closest("div.rounded-xl");

    expect(overrideCard).not.toBeNull();

    const overrideScope = within(overrideCard as HTMLElement);

    await user.selectOptions(getField("نوع Target", overrideCard!), "product");
    await user.selectOptions(
      getField("المنتج المستهدف", overrideCard!),
      "velvet-mule",
    );

    expect(overrideScope.getByDisplayValue("Velvet Mule Fit")).toBeInTheDocument();
    expect(findSectionOverride("pdp", "size-guide")).toEqual(
      expect.objectContaining({
        type: "size-guide",
        settings: expect.objectContaining({
          guideOverrides: expect.stringContaining("product:velvet-mule|Velvet Mule Fit|"),
        }),
      }),
    );
  });

  it("shows validation summaries for incomplete dynamic rows", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
        products={availableProducts}
        autoValidate
      />,
    );

    await user.click(getPageTab("صفحة المنتج"));
    await user.click(getButton(/\+ إضافة صف مقاس/i));

    expect(
      screen.getByText(/مراجعة صفحة صفحة المنتج/i),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/كل صف مقاس يجب أن يحتوي على Target وEU وUK وUS وCM قبل الحفظ/i)
        .length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("أخطاء: 1")).toBeInTheDocument();
  });

  it("removes incomplete size guide rows through quick-fix actions", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
        products={availableProducts}
        autoValidate
      />,
    );

    await user.click(getPageTab("صفحة المنتج"));
    await user.click(getButton(/\+ إضافة صف مقاس/i));

    await user.click(getButton(/إزالة الصف غير المكتمل/i));

    expect(
      screen.queryByText(/كل صف مقاس يجب أن يحتوي على Target وEU وUK وUS وCM قبل الحفظ/i),
    ).not.toBeInTheDocument();
    expect(getStorefrontPageOverridesFromDesignTokens(readDesignTokens())).toEqual({});
  });

  it("restores incomplete lookbook cards from category quick fixes", async () => {
    const user = userEvent.setup();

    render(
      <StatefulEditor
        themeId="solea-femme"
        categories={availableCategories}
        products={availableProducts}
        autoValidate
      />,
    );

    await user.click(getButton(/\+ إضافة بطاقة Lookbook/i));

    const categorySelects = getFields("التصنيف");
    const lastCategorySelect = categorySelects[categorySelects.length - 1]!;
    await user.selectOptions(lastCategorySelect, "sandals");

    const titleInputs = getFields("عنوان البطاقة");
    const lastTitleInput = titleInputs[titleInputs.length - 1]!;
    await user.clear(lastTitleInput);

    expect(
      screen.getAllByText(/بطاقة الـ Lookbook يجب أن تحتوي على التصنيف والعنوان والوصف والمود قبل الحفظ/i)
        .length,
    ).toBeGreaterThan(0);

    await user.click(getButton(/إكمال تلقائي من التصنيف/i));

    expect(screen.queryByText(/بطاقة الـ Lookbook يجب أن تحتوي على التصنيف والعنوان والوصف والمود قبل الحفظ/i)).not.toBeInTheDocument();
    expect(findSectionOverride("home", "lookbook-showcase")).toEqual(
      expect.objectContaining({
        type: "lookbook-showcase",
        settings: expect.objectContaining({
          categoryCards: expect.stringContaining(
            "sandals|Sandals|Day-to-night sandals for lighter outfits.|Category Edit|https://cdn.example.com/categories/sandals.jpg|/shop?category=sandals",
          ),
        }),
      }),
    );
  });
});
