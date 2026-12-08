import {
  STOREFRONT_SECTION_MANIFEST,
  type StorefrontSectionFieldDefinition,
  type StorefrontSectionManifestEntry,
} from "../sections/manifest";
import type {
  StorefrontCustomBlockDefinition,
  StorefrontTheme,
} from "../types/theme.types";

export interface DynamicCatalogSectionItem {
  id: string;
  type: string;
  label: string;
  note: string;
  icon: string;
  category: string;
  initialSettings: Record<string, unknown>;
  variant?: string;
}

const mapFieldType = (
  rawType?: string,
): StorefrontSectionFieldDefinition["type"] => {
  switch (rawType) {
    case "textarea":
    case "number":
    case "url":
    case "select":
    case "checkbox":
      return rawType;
    default:
      return "text";
  }
};

export const customBlockToManifestEntry = (
  block: StorefrontCustomBlockDefinition,
): StorefrontSectionManifestEntry => ({
  label: block.label || block.id,
  component: "declarative-block",
  note: `بلوك مخصص من القالب (${block.id})`,
  pages: block.allowedPages,
  fields: (block.fields || []).map((field) => ({
    key: field.key,
    label: field.label,
    type: mapFieldType(field.type),
    placeholder: field.placeholder,
    helperText: field.helperText,
    options: field.options,
  })),
});

export const resolveDynamicSectionManifestEntry = (
  sectionType: string,
  settings?: Record<string, unknown>,
  theme?: StorefrontTheme | null,
): StorefrontSectionManifestEntry | undefined => {
  const normalizedType = String(sectionType || "").trim();
  if (normalizedType === "declarative-block" && theme?.customBlocks?.length) {
    const blockId = String(settings?.blockId || settings?.variant || "").trim();
    const matchedBlock = theme.customBlocks.find((b) => b.id === blockId);
    if (matchedBlock) {
      return customBlockToManifestEntry(matchedBlock);
    }
  }

  return (
    STOREFRONT_SECTION_MANIFEST[normalizedType] ||
    STOREFRONT_SECTION_MANIFEST[normalizedType.toLowerCase()] ||
    Object.values(STOREFRONT_SECTION_MANIFEST).find(
      (entry) => entry.component?.toLowerCase() === normalizedType.toLowerCase(),
    )
  );
};

export const listDynamicCatalogSections = (
  theme?: StorefrontTheme | null,
): DynamicCatalogSectionItem[] => {
  const customBlocks = theme?.customBlocks;
  if (!Array.isArray(customBlocks) || customBlocks.length === 0) {
    return [];
  }

  return customBlocks.map((block) => ({
    id: `declarative-block:${block.id}`,
    type: "declarative-block",
    variant: block.id,
    label: block.label || block.id,
    note: `بلوك مخصص من القالب (${block.id})`,
    icon: "🧩",
    category: block.category || "promotions",
    initialSettings: { blockId: block.id },
  }));
};
