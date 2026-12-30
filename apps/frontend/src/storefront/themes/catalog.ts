import {
  DEFAULT_STOREFRONT_THEME_ID,
  getStorefrontThemePreset,
  getStorefrontThemePresetIds,
  STOREFRONT_THEME_PRESETS,
} from "./index";
import themesManifestRaw from "./themes-manifest.json";

export interface StorefrontThemeManifestItem {
  id: string;
  name: string;
  description?: string;
  category: string;
  categoryMeta?: StorefrontThemeCategoryMeta;
  direction?: "rtl" | "ltr";
  previewColors: string[];
  previewImage?: string;
  pageStats: {
    homeSections: number;
    shopSections: number;
    checkoutSections: number;
    pdpSections: number;
    cartSections: number;
    totalSections: number;
  };
}

const THEMES_MANIFEST: StorefrontThemeManifestItem[] = Array.isArray(
  themesManifestRaw,
)
  ? (themesManifestRaw as unknown as StorefrontThemeManifestItem[])
  : [];

const THEMES_MANIFEST_MAP = new Map<string, StorefrontThemeManifestItem>(
  THEMES_MANIFEST.map((item) => [item.id, item]),
);

export interface StorefrontThemeStylePreset {
  id: string;
  name: string;
  description?: string;
  previewImage?: string;
  colors?: string[];
  tokens?: {
    colors?: Record<string, string>;
    typography?: Record<string, string>;
    shape?: Record<string, string>;
  };
}

export interface StorefrontThemeCatalogItem {
  id: string;
  themeId: string;
  slug: string;
  appId?: string | null;
  themeReleaseId?: string | null;
  latestReleaseId?: string | null;
  hasUpdate?: boolean;
  name: string;
  description: string;
  category: StorefrontThemeCategoryMeta;
  pricingModel: "FREE" | "ONE_TIME";
  monthlyPrice: number;
  yearlyPrice: number;
  currency: string;
  isActive: boolean;
  isPublic: boolean;
  isFeatured: boolean;
  isDefaultTheme?: boolean;
  isOwned: boolean;
  isCurrentTheme?: boolean;
  canSelect: boolean;
  canActivate: boolean;
  canPurchase: boolean;
  requiresPurchase: boolean;
  requiresActivation: boolean;
  trialDays: number;
  rating?: number;
  reviewCount?: number;
  installCount?: number;
  developer?: {
    slug: string;
    displayName: string;
    status?: string;
  } | null;
  installationId?: string | null;
  installationStatus?: string | null;
  activePricingModel?: "FREE" | "ONE_TIME" | null;
  trialEndsAt?: string | null;
  validUntil?: string | null;
  nextBillingAt?: string | null;
  preview: {
    colors: string[];
    imageUrl?: string;
    galleryImages?: string[];
  };
  presets?: StorefrontThemeStylePreset[];
  highlights?: string[];
  showcaseUrls?: string[];
  pageStats: {
    homeSections: number;
    shopSections: number;
    checkoutSections: number;
    pdpSections: number;
    cartSections: number;
    totalSections: number;
  };
  usageStats?: {
    installations: number;
    activeInstallations: number;
    purchases: number;
    currentCompanies: number;
    installCount: number;
  };
  features?: Record<string, unknown>;
}

export type StorefrontThemeCategoryMeta = {
  primary: {
    id: string;
    label: string;
  };
  secondary: {
    id: string;
    label: string;
  };
};

const createThemeCategoryMeta = (
  primaryId: string,
  primaryLabel: string,
  secondaryId: string,
  secondaryLabel: string,
): StorefrontThemeCategoryMeta => ({
  primary: {
    id: primaryId,
    label: primaryLabel,
  },
  secondary: {
    id: secondaryId,
    label: secondaryLabel,
  },
});

const DEFAULT_STOREFRONT_THEME_CATEGORY = createThemeCategoryMeta(
  "general",
  "عام",
  "general-store",
  "متجر عام",
);

export const STOREFRONT_THEME_CATEGORY_PRESETS: Record<
  string,
  StorefrontThemeCategoryMeta
> = {
  "tpl-013-modest-warehouse-atelier": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "modest-fashion",
    "عبايات ومحجبات",
  ),
  "tpl-014-modest-porto-editorial": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "modest-fashion",
    "عبايات ومحجبات",
  ),
  "tpl-015-modest-souq-cod": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "modest-fashion",
    "عبايات ومحجبات",
  ),
  "tpl-016-modest-veil-story": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "modest-fashion",
    "عبايات ومحجبات",
  ),
  "tpl-017-shoes-impulse-grid": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي",
  ),
  "tpl-018-shoes-kadence-clean": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "bags",
    "حقائب",
  ),
  "tpl-019-shoes-cairo-cod": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي",
  ),
  "tpl-020-shoes-sole-atelier": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي",
  ),
  "tpl-021-bags-motion-rail": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "activewear",
    "ملابس رياضية",
  ),
  "tpl-022-bags-blocksy-mosaic": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "editorial-fashion",
    "أزياء تحريرية",
  ),
  "tpl-023-bags-souq-bazaar": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "bags",
    "شنط وحقائب",
  ),
  "tpl-024-bags-maison-story": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "bags",
    "شنط وحقائب",
  ),
  "tpl-029-beauty-expanse-editorial": createThemeCategoryMeta(
    "home",
    "المنزل",
    "furniture-decor",
    "أثاث وديكور",
  ),
  "tpl-030-beauty-neve-light": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "makeup",
    "مكياج",
  ),
  "tpl-031-beauty-ritual-cod": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "makeup",
    "مكياج",
  ),
  "tpl-032-beauty-glow-lab": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "makeup",
    "مكياج",
  ),
  "tpl-033-skincare-derme-editorial": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "skincare",
    "عناية بالبشرة",
  ),
  "tpl-034-skincare-pure-neve": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "skincare",
    "عناية بالبشرة",
  ),
  "tpl-035-skincare-ritual-cod": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "skincare",
    "عناية بالبشرة",
  ),
  "tpl-036-skincare-atelier-origin": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "skincare",
    "عناية بالبشرة",
  ),
  "tpl-037-bilateral-contrast-electronics": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "tech-store",
    "متجر تقنية",
  ),
  "tpl-038-lean-panel-electronics": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "tech-store",
    "متجر تقنية",
  ),
  "tpl-039-souq-counter-electronics": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "tech-store",
    "متجر تقنية",
  ),
  "tpl-040-circuit-atelier-electronics": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "tech-store",
    "متجر تقنية",
  ),
  "tpl-041-chroma-drop-mobiles": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-fashion",
    "أزياء فاخرة",
  ),
  "tpl-042-depot-grid-mobiles": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "mobile-store",
    "موبايلات",
  ),
  "tpl-043-gilded-boutique-mobiles": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "mobile-store",
    "موبايلات",
  ),
  "tpl-044-orbit-motion-mobiles": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "mobile-store",
    "موبايلات",
  ),
  "tpl-045-brightstage-gaming": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "gaming-store",
    "كمبيوتر وجيمنج",
  ),
  "tpl-046-forgebox-gaming": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "gaming-store",
    "كمبيوتر وجيمنج",
  ),
  "tpl-047-nocturne-gaming": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "gaming-store",
    "كمبيوتر وجيمنج",
  ),
  "tpl-048-loadout-arena-gaming": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "gaming-store",
    "كمبيوتر وجيمنج",
  ),
  "tpl-049-oakline-furniture": createThemeCategoryMeta(
    "home",
    "المنزل",
    "furniture-decor",
    "أثاث وديكور",
  ),
  "tpl-050-marlin-furniture": createThemeCategoryMeta(
    "home",
    "المنزل",
    "furniture-decor",
    "أثاث وديكور",
  ),
  "tpl-051-sadou-furniture": createThemeCategoryMeta(
    "beauty",
    "تجميل وعناية",
    "makeup",
    "مكياج وعطور",
  ),
  "tpl-052-riwaq-furniture": createThemeCategoryMeta(
    "home",
    "المنزل",
    "furniture-decor",
    "أثاث وديكور",
  ),
  "tpl-053-haven-housewares": createThemeCategoryMeta(
    "home",
    "المنزل",
    "housewares",
    "أدوات منزلية",
  ),
  "tpl-054-culina-housewares": createThemeCategoryMeta(
    "home",
    "المنزل",
    "housewares",
    "أدوات منزلية",
  ),
  "tpl-055-daralbait-housewares": createThemeCategoryMeta(
    "home",
    "المنزل",
    "housewares",
    "أدوات منزلية",
  ),
  "tpl-056-beit-housewares": createThemeCategoryMeta(
    "home",
    "المنزل",
    "housewares",
    "أدوات منزلية",
  ),
  "tpl-057-baqala-grocery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "grocery",
    "بقالة وسوبر ماركت",
  ),
  "tpl-058-souq-grocery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "grocery",
    "بقالة وسوبر ماركت",
  ),
  "tpl-059-khayr-grocery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "grocery",
    "بقالة وسوبر ماركت",
  ),
  "tpl-060-makhzan-grocery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "grocery",
    "بقالة وسوبر ماركت",
  ),
  "tpl-061-bustan-produce": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "produce",
    "خضار وفاكهة",
  ),
  "tpl-062-khudra-produce": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "produce",
    "خضار وفاكهة",
  ),
  "tpl-063-rawda-produce": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "produce",
    "خضار وفاكهة",
  ),
  "tpl-064-mazra3a-produce": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "produce",
    "خضار وفاكهة",
  ),
  "tpl-065-qassab-noir": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "meat-shop",
    "جزارة ولحوم",
  ),
  "tpl-066-lahma-fresh": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "meat-shop",
    "جزارة ولحوم",
  ),
  "tpl-067-dahab-meat": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "meat-shop",
    "جزارة ولحوم",
  ),
  "tpl-068-baladi-butchery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "meat-shop",
    "جزارة ولحوم",
  ),
  "tpl-069-noor-pharmacy": createThemeCategoryMeta(
    "medical",
    "طبي وصحي",
    "pharmacy",
    "صيدلية",
  ),
  "tpl-070-afia-pharmacy": createThemeCategoryMeta(
    "medical",
    "طبي وصحي",
    "pharmacy",
    "صيدلية",
  ),
  "tpl-071-salama-pharmacy": createThemeCategoryMeta(
    "medical",
    "طبي وصحي",
    "pharmacy",
    "صيدلية",
  ),
  "tpl-072-sehaty-pharmacy": createThemeCategoryMeta(
    "medical",
    "طبي وصحي",
    "pharmacy",
    "صيدلية",
  ),
  "tpl-073-bulk-warehouse-restaurants": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "restaurants",
    "مطاعم وكافيهات",
  ),
  "tpl-074-sabah-cafe": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "restaurants",
    "مطاعم وكافيهات",
  ),
  "tpl-075-layali-dining": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "skincare",
    "عناية بالبشرة",
  ),
  "tpl-076-wasla-cloud-kitchen": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "restaurants",
    "مطاعم وكافيهات",
  ),
  "tpl-077-volt-sports": createThemeCategoryMeta(
    "sports",
    "رياضة ولياقة",
    "fitness-gear",
    "معدات وأجهزة لياقة",
  ),
  "tpl-078-rafiq-pets": createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "متجر حيوانات أليفة",
  ),
  "tpl-079-hadiya-gifts": createThemeCategoryMeta(
    "gifts",
    "هدايا ومناسبات",
    "florist",
    "ورد وهدايا",
  ),
  "tpl-113-calm-clean-tools": createThemeCategoryMeta(
    "tools",
    "أدوات ومعدات",
    "tools-equipment",
    "أدوات ومعدات",
  ),
  "tpl-114-flex-store-tools": createThemeCategoryMeta(
    "tools",
    "أدوات ومعدات",
    "tools-equipment",
    "أدوات ومعدات",
  ),
  "tpl-115-gulf-market-tools": createThemeCategoryMeta(
    "tools",
    "أدوات ومعدات",
    "tools-equipment",
    "أدوات ومعدات",
  ),
  "tpl-116-original-tools": createThemeCategoryMeta(
    "tools",
    "أدوات ومعدات",
    "tools-equipment",
    "أدوات ومعدات",
  ),
  "tpl-121-classic": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "bags",
    "شنط وأحذية",
  ),
  "tpl-126-classic-clean": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "bags",
    "شنط وأحذية",
  ),
  "tpl-122-layan-beauty": createThemeCategoryMeta(
    "beauty",
    "تجميل وعناية",
    "makeup",
    "مكياج وعطور",
  ),
  "tpl-085-nileline-parts": createThemeCategoryMeta(
    "automotive",
    "سيارات وقطع غيار",
    "car-accessories",
    "قطع غيار وسيارات",
  ),
  "tpl-086-flexbay-parts": createThemeCategoryMeta(
    "automotive",
    "سيارات وقطع غيار",
    "car-accessories",
    "قطع غيار وسيارات",
  ),
  "tpl-087-souq-auto-market": createThemeCategoryMeta(
    "automotive",
    "سيارات وقطع غيار",
    "car-accessories",
    "قطع غيار وسيارات",
  ),
  "tpl-088-warsha-auto": createThemeCategoryMeta(
    "automotive",
    "سيارات وقطع غيار",
    "car-accessories",
    "قطع غيار وسيارات",
  ),
  "tpl-109-horizon-gold-jewelry": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-watches",
    "مجوهرات وساعات",
  ),
  "tpl-110-neve-jewelry": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-watches",
    "مجوهرات وساعات",
  ),
  "tpl-111-souq-jewelry": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-watches",
    "مجوهرات وساعات",
  ),
  "tpl-112-atelier-jewelry": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-watches",
    "مجوهرات وساعات",
  ),
  "mono-jewel-atelier": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-watches",
    "مجوهرات وساعات",
  ),
  "modern-minimal": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي",
  ),
  "district-market": createThemeCategoryMeta(
    "general",
    "عام",
    "general-store",
    "متجر عام",
  ),
  "shop-orbit": createThemeCategoryMeta(
    "general",
    "عام",
    "multi-category",
    "متجر متعدد الأقسام",
  ),
  "vanguard-premium": createThemeCategoryMeta(
    "general",
    "عام",
    "premium-brand",
    "براند فاخر",
  ),
  "zen-organic": createThemeCategoryMeta(
    "general",
    "عام",
    "natural-products",
    "منتجات طبيعية",
  ),
  "bold-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "fashion-store",
    "متجر أزياء",
  ),
  "elegant-luxe": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-fashion",
    "أزياء فاخرة",
  ),
  "atelier-nova": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-fashion",
    "ملابس نسائية",
  ),
  "couture-atelier-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-atelier",
    "دار أزياء وأتيليه فاخر",
  ),
  "aura-chic": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "accessories",
    "إكسسوارات",
  ),
  "solea-femme": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي",
  ),
  "elessi-carry-lane": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "bags-accessories",
    "حقائب وإكسسوارات",
  ),
  "elessi-pedal-lab": createThemeCategoryMeta(
    "sports",
    "رياضة وفيتنس",
    "bikes-outdoor",
    "دراجات وملحقات",
  ),
  "elessi-harvest-fold": createThemeCategoryMeta(
    "grocery",
    "بقالة",
    "organic-food",
    "منتجات عضوية",
  ),
  "elessi-signal-deck": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "gadgets-workstations",
    "أجهزة وملحقات عمل",
  ),
  "elessi-glow-routine": createThemeCategoryMeta(
    "beauty",
    "جمال وعناية",
    "skincare-cosmetics",
    "عناية وبشرة",
  ),
  "elessi-gem-atelier": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-gifts",
    "مجوهرات وهدايا",
  ),
  "elessi-tail-supply": createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "مستلزمات حيوانات",
  ),
  "elessi-chrono-gallery": createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "watches-accessories",
    "ساعات وإكسسوارات",
  ),
  "elessi-garage-fit": createThemeCategoryMeta(
    "automotive",
    "سيارات",
    "car-parts",
    "قطع غيار وسيارات",
  ),
  "elessi-sprout-room": createThemeCategoryMeta(
    "plants-garden",
    "نباتات وزراعة",
    "home-garden",
    "نباتات وديكور",
  ),
  "fakhama-elite": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-fashion",
    "أزياء فاخرة",
  ),
  "mystic-desert": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "heritage-fashion",
    "أزياء تراثية",
  ),
  "menswear-prime": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "mens-clothing",
    "ملابس رجالي",
  ),
  "menswear-regent": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "tailoring",
    "تايلورنج وبدل",
  ),
  "menswear-oxford": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "mens-shirts",
    "قمصان رجالي",
  ),
  "menswear-dapper": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "mens-casual",
    "كاجوال رجالي",
  ),
  "menswear-bespoke": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "mens-occasion",
    "مناسبات رجالي",
  ),
  "tpl-001-bulk-commerce-women-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "women-bulk",
    "جملة وكميات",
  ),
  "tpl-002-marketplace-multi-women-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "women-department",
    "أقسام متعددة",
  ),
  "tpl-003-local-market-women-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "women-quick-order",
    "شراء سريع",
  ),
  "tpl-004-original-women-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "women-bento",
    "بنتو تحريري",
  ),
  "tpl-009-modular-catalog-kids-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "kids-playground",
    "أطفال — لعب",
  ),
  "tpl-010-multi-department-kids-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "kids-school",
    "أطفال — مستلزمات بيبي",
  ),
  "tpl-011-local-market-kids-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "kids-cod",
    "أطفال — Lines",
  ),
  "tpl-012-original-kids-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "kids-storybook",
    "أطفال — حكاية",
  ),
  "tpl-025-cinematic-fragrance-perfume": createThemeCategoryMeta(
    "sports",
    "ملابس رياضية",
    "fitness-gear",
    "أدوات اللياقة",
  ),
  "tpl-123-luxury-fashion": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-fashion",
    "أزياء فاخرة",
  ),
  "tpl-124-oceanwp-store": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "classic-fashion",
    "أزياء كلاسيكية",
  ),
  "tpl-125-chantilly-swimwear": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-fashion",
    "أزياء فاخرة",
  ),
  "tpl-026-paper-fragrance-perfume": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "perfume",
    "عطور",
  ),
  "tpl-027-attar-market-perfume": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "perfume",
    "عطور",
  ),
  "tpl-028-ritual-apothecary-perfume": createThemeCategoryMeta(
    "beauty",
    "عطور وتجميل",
    "perfume",
    "عطور",
  ),
  "cairo-stride": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "mens-shoes",
    "أحذية رجالي",
  ),
  "closet-os": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "capsule-wardrobe",
    "خزانة أسبوعية",
  ),
  "cutline-club": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "ready-to-wear",
    "ملابس جاهزة",
  ),
  "hayah-modest-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "modest-fashion",
    "أزياء محتشمة",
  ),
  "anjella-boutique": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "modest-fashion",
    "بوتيك أزياء وعبايات محتشمة",
  ),
  "rihla-resort-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "resort-travelwear",
    "ملابس سفر ومصايف",
  ),
  "layali-edit-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "occasion-eveningwear",
    "سهرة ومناسبات",
  ),
  "legacy-default-old": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "watches-accessories",
    "ساعات وإكسسوارات",
  ),
  "style-store-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "watches-accessories",
    "ساعات وإكسسوارات",
  ),
  "men-shoes-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "mens-shoes",
    "أحذية رجالي",
  ),
  "women-fashion-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-fashion",
    "ملابس وأحذية حريمي",
  ),
  "look-atelier-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-fashion",
    "ملابس حريمي",
  ),
  "khemet-luxe-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي",
  ),
  "khemet-luxe-v2": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-shoes",
    "أحذية حريمي بريميم",
  ),
  "khemet-general-eg": createThemeCategoryMeta(
    "general",
    "متاجر عامة",
    "general-store",
    "متجر عام متنوع",
  ),
  "khemet-fashion-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-fashion",
    "ملابس حريمي",
  ),
  "perfume-eg": createThemeCategoryMeta(
    "beauty",
    "جمال وعناية",
    "perfume-store",
    "متجر برفنات",
  ),
  "pc-hub-eg": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "computer-store",
    "كمبيوتر ولابتوب",
  ),
  "rose-boutique-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "womens-fashion",
    "بوتيك حريمي",
  ),
  "vela-fashion-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "fashion-store",
    "متجر أزياء تحريري",
  ),
  "fitting-room-studio": createThemeCategoryMeta(
    "fashion",
    "Fashion",
    "mobile-fashion",
    "Mobile-first fashion store",
  ),
  "fastly-eg": createThemeCategoryMeta(
    "general",
    "عام",
    "offers-store",
    "متجر عروض مباشر",
  ),
  "nile-bistro": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "restaurants",
    "مطاعم",
  ),
  "nova-mobile": createThemeCategoryMeta(
    "electronics",
    "إلكترونيات",
    "mobile-store",
    "موبايلات",
  ),
  "kids-play": createThemeCategoryMeta("kids", "أطفال", "toys", "ألعاب أطفال"),
  "airlume-ai": createThemeCategoryMeta(
    "services",
    "خدمات",
    "travel-services",
    "سفر وحجوزات",
  ),
  "max-care-go": createThemeCategoryMeta(
    "general",
    "عام",
    "medical-fast",
    "صيدلية سريعة",
  ),
  "pharmacy-demo": createThemeCategoryMeta(
    "general",
    "عام",
    "pharmacy-care",
    "صيدلية وعناية",
  ),
  "butcher-counter-eg": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "butcher-shop",
    "جزارة Premium ولحوم Black Label",
  ),
  pawsome: createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "مستلزمات حيوانات",
  ),
  "velvet-glow": createThemeCategoryMeta(
    "beauty",
    "جمال وعناية",
    "skincare-cosmetics",
    "مستحضرات تجميل",
  ),
  "ink-paper": createThemeCategoryMeta(
    "books",
    "كتب وقرطاسية",
    "bookstore",
    "مكتبة",
  ),
  "bloom-studio": createThemeCategoryMeta(
    "gifts",
    "ورد وهدايا",
    "florist",
    "ورد وتغليف",
  ),
  "iron-forge": createThemeCategoryMeta(
    "sports",
    "رياضة وفيتنس",
    "fitness-gear",
    "معدات رياضية",
  ),
  opulence: createThemeCategoryMeta(
    "luxury",
    "فخامة",
    "jewelry-watches",
    "مجوهرات وساعات",
  ),
  "turbo-parts": createThemeCategoryMeta(
    "automotive",
    "سيارات",
    "car-parts",
    "قطع غيار",
  ),
  crafted: createThemeCategoryMeta(
    "handmade",
    "حرف يدوية",
    "artisan-crafts",
    "صناعات يدوية",
  ),
  "fresh-cart": createThemeCategoryMeta(
    "grocery",
    "بقالة",
    "online-supermarket",
    "سوبرماركت أونلاين",
  ),
  "tech-forge-academy": createThemeCategoryMeta(
    "education",
    "تعليم وتدريب",
    "tech-academy",
    "أكاديميات البرمجة والتقنية",
  ),
  "ai-nexus-institute": createThemeCategoryMeta(
    "education",
    "تعليم وتدريب",
    "ai-institute",
    "معاهد الذكاء الاصطناعي",
  ),
  "cyber-shield-academy": createThemeCategoryMeta(
    "education",
    "تعليم وتدريب",
    "cyber-security",
    "أكاديميات الأمن السيبراني",
  ),
  "code-camp-junior": createThemeCategoryMeta(
    "education",
    "تعليم وتدريب",
    "kids-coding",
    "برمجة الأطفال واليافعين",
  ),
  "frontend-craft-studio": createThemeCategoryMeta(
    "education",
    "تعليم وتدريب",
    "frontend-craft",
    "هندسة الواجهات والتفاعلات",
  ),
  "kwrsat-2026": createThemeCategoryMeta(
    "digital",
    "رقمي وإبداعي",
    "courses-digital",
    "كورسات ومسارات برمجية 2026",
  ),
  kwrsat: createThemeCategoryMeta(
    "digital",
    "رقمي وإبداعي",
    "courses-digital",
    "كورسات ومسارات برمجية 2026",
  ),
  "skill-lab": createThemeCategoryMeta(
    "digital",
    "رقمي وإبداعي",
    "courses-digital",
    "كورسات ومنتجات رقمية",
  ),
  "academy-little-coders": createThemeCategoryMeta(
    "education",
    "تعليم",
    "kids-academy",
    "أكاديمية أطفال",
  ),
  "junior-ai-lab": createThemeCategoryMeta(
    "education",
    "تعليم",
    "kids-coding-ai",
    "برمجة وذكاء اصطناعي للأطفال",
  ),
  "academy-sketchbook": createThemeCategoryMeta(
    "education",
    "تعليم",
    "kids-coding-ai",
    "أكاديمية بالقلم الألوان",
  ),
  "academy-stage-3d": createThemeCategoryMeta(
    "education",
    "تعليم",
    "kids-coding-ai",
    "مسرح الأكاديمية 3D",
  ),
  "edu-academy-pro": createThemeCategoryMeta(
    "education",
    "تعليم",
    "general-academy",
    "مؤسسة تعليمية — عام",
  ),
  "baladi-market-eg": createThemeCategoryMeta(
    "general",
    "عام",
    "direct-market",
    "متجر مباشر بدون رئيسية",
  ),
  "nile-elegance-eg": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "luxury-fashion",
    "أزياء فاخرة",
  ),
  "butcher-shop-eg": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "meat-shop",
    "جزارة ولحوم",
  ),
  "soft-graceful": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "curated-fashion",
    "أزياء منسقة ومواسم",
  ),
  "allure": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "fashion-store",
    "متجر أزياء",
  ),
  "creative-portfolio": createThemeCategoryMeta(
    "creative",
    "إبداعي وبورتفوليو",
    "portfolio-showcase",
    "معرض أعمال وخدمات",
  ),
  "dental-lab-elite": createThemeCategoryMeta(
    "medical",
    "طبي وصحي",
    "dental-lab",
    "معمل ومختبر أسنان رقمي 3D",
  ),
  "redline-auto": createThemeCategoryMeta(
    "automotive",
    "سيارات",
    "car-accessories",
    "ستائر وإكسسوارات سيارات",
  ),
  "marketplace-avenue": createThemeCategoryMeta(
    "general",
    "عام",
    "marketplace-departments",
    "ماركت بليس أقسام متعددة",
  ),
  "marketplace-avenue-ar": createThemeCategoryMeta(
    "general",
    "عام",
    "marketplace-departments",
    "ماركت بليس أقسام متعددة · عربي",
  ),
  "tpl-117-bazaar-editorial": createThemeCategoryMeta(
    "general",
    "عام",
    "multi-category",
    "ماركت متعدد الأقسام",
  ),
  "tpl-118-marsa-department": createThemeCategoryMeta(
    "general",
    "عام",
    "multi-category",
    "ماركت متعدد الأقسام",
  ),
  "tpl-119-waha-market": createThemeCategoryMeta(
    "general",
    "عام",
    "multi-category",
    "ماركت متعدد الأقسام",
  ),
  "tpl-120-plaza-market": createThemeCategoryMeta(
    "general",
    "عام",
    "multi-category",
    "ماركت متعدد الأقسام",
  ),
  "tpl-074-flex-store-restaurants": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "restaurants",
    "مطاعم وكافيهات",
  ),
  "tpl-080-furn-al-hara": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "bakery",
    "حلويات ومخبوزات",
  ),
  "tpl-079-gulf-luxurious-bakery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "bakery",
    "حلويات ومخبوزات",
  ),
  "tpl-078-lean-astra-bakery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "bakery",
    "حلويات ومخبوزات",
  ),
  "tpl-077-conversion-fashion-bakery": createThemeCategoryMeta(
    "food",
    "مطاعم وأغذية",
    "bakery",
    "حلويات ومخبوزات",
  ),
  "tpl-081-rafiq-sunroom": createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "متجر حيوانات أليفة",
  ),
  "tpl-082-miao-playhouse": createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "متجر حيوانات أليفة",
  ),
  "tpl-083-anees-supply": createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "متجر حيوانات أليفة",
  ),
  "tpl-084-kufuf-care": createThemeCategoryMeta(
    "pets",
    "حيوانات أليفة",
    "pet-store",
    "متجر حيوانات أليفة",
  ),
  "tpl-089-nafas-athletic": createThemeCategoryMeta(
    "sports",
    "رياضة ولياقة",
    "fitness-gear",
    "معدات وأجهزة لياقة",
  ),
  "tpl-090-hadid-gym": createThemeCategoryMeta(
    "sports",
    "رياضة ولياقة",
    "fitness-gear",
    "معدات وأجهزة لياقة",
  ),
  "tpl-091-midan-sports": createThemeCategoryMeta(
    "sports",
    "رياضة ولياقة",
    "fitness-gear",
    "معدات وأجهزة لياقة",
  ),
  "tpl-092-khatwa-daily": createThemeCategoryMeta(
    "sports",
    "رياضة ولياقة",
    "fitness-gear",
    "معدات وأجهزة لياقة",
  ),
  "tpl-093-waraq-books": createThemeCategoryMeta(
    "books",
    "كتب وقرطاسية",
    "stationery",
    "كتب وأدوات مكتبية",
  ),
  "tpl-094-nile-library": createThemeCategoryMeta(
    "books",
    "كتب وقرطاسية",
    "stationery",
    "كتب وأدوات مكتبية",
  ),
  "tpl-095-qalam-stationery": createThemeCategoryMeta(
    "books",
    "كتب وقرطاسية",
    "stationery",
    "كتب وأدوات مكتبية",
  ),
  "tpl-096-raff-home-library": createThemeCategoryMeta(
    "books",
    "كتب وقرطاسية",
    "stationery",
    "كتب وأدوات مكتبية",
  ),
  "tpl-097-hadiya-boxes": createThemeCategoryMeta(
    "gifts",
    "هدايا ومناسبات",
    "crafts",
    "هدايا وحرف يدوية",
  ),
  "tpl-098-sanaa-crafts": createThemeCategoryMeta(
    "gifts",
    "هدايا ومناسبات",
    "crafts",
    "هدايا وحرف يدوية",
  ),
  "tpl-099-zeina-gifts": createThemeCategoryMeta(
    "gifts",
    "هدايا ومناسبات",
    "crafts",
    "هدايا وحرف يدوية",
  ),
  "tpl-100-box-gifting": createThemeCategoryMeta(
    "gifts",
    "هدايا ومناسبات",
    "crafts",
    "هدايا وحرف يدوية",
  ),
  "tpl-101-shatla-plants": createThemeCategoryMeta(
    "plants-garden",
    "نباتات وزراعة",
    "plants",
    "نباتات وزراعة",
  ),
  "tpl-102-khadra-nursery": createThemeCategoryMeta(
    "plants-garden",
    "نباتات وزراعة",
    "plants",
    "نباتات وزراعة",
  ),
  "tpl-103-waha-plants": createThemeCategoryMeta(
    "plants-garden",
    "نباتات وزراعة",
    "plants",
    "نباتات وزراعة",
  ),
  "tpl-104-aseesa-decor": createThemeCategoryMeta(
    "plants-garden",
    "نباتات وزراعة",
    "plants",
    "نباتات وزراعة",
  ),
  "tpl-105-nazra-optical": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "eyewear",
    "نظارات",
  ),
  "tpl-106-adasa-eyewear": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "eyewear",
    "نظارات",
  ),
  "tpl-107-bareq-sunglasses": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "eyewear",
    "نظارات",
  ),
  "tpl-108-atar-daily": createThemeCategoryMeta(
    "fashion",
    "أزياء",
    "eyewear",
    "نظارات",
  ),
};

export const getStorefrontThemeCategoryMeta = (
  themeId: string,
): StorefrontThemeCategoryMeta =>
  STOREFRONT_THEME_CATEGORY_PRESETS[themeId] ||
  DEFAULT_STOREFRONT_THEME_CATEGORY;

export const STOREFRONT_THEME_DESCRIPTIONS: Record<string, string> = {
  "tpl-013-modest-warehouse-atelier":
    "قالب عبايات محتشمة بكثافة كتالوج عالية: هيرو كاسكيد، ريل فئات مربعات، شريط عروض، شبكة منتجات كثيفة، وآراء تحريرية. مبني لمنطق متجر يفتح بكتالوج كبير مش بصورة واحدة.",
  "tpl-014-modest-porto-editorial":
    "قالب عبايات بمنطق المجلة: تايبوجرافي كبير ومحاذاة يسار، هيرو هادئ، قصة خامات، مخطّط إطلالة بخطوات، وشريط يوميات. إيقاع تحريري بدل زحمة الكتالوج.",
  "tpl-015-modest-souq-cod":
    "قالب عبايات موبايل-أولًا بمنطق السوق المحلي: شريط أسود صريح، هيرو ناعم، فئات سريعة، باقات كمية، وآراء بشارات ثقة. مبني لحملات الدفع عند الاستلام والطلب من الموبايل.",
  "tpl-016-modest-veil-story":
    "قالب عبايات أصلي بحكاية: هيرو طبقات بارالاكس، مخطّط إطلالة أقراص، ريل مناسبات، شريط «شوفي اللوك كامل»، وآراء بنوتات مختلفة. هوية بصرية خاصة مش مبنية على قالب منافس.",
  "tpl-017-shoes-impulse-grid":
    "قالب أحذية بكثافة شبكة: هيرو رَنواي جريء، فئات سريعة، شبكة منتجات كثيفة، بنتو عروض يومية، وآراء مختصرة. مبني لكتالوج أحذية كبير بيتغيّر كل أسبوع.",
  "tpl-018-shoes-kadence-clean":
    "نسخة مطابقة لقالب Kadence Leather Shop: هيدر داكن شفاف بشعار خطي، هيرو فيديو، اقتباس على جلد طبيعي، منتجات مختارة، ورشة التصنيع، الفريق، قصص المنتجات، آراء العملاء، نشرة بريدية، وصفحات متجر ومنتج وسلة وشيك أوت بالعربي والإنجليزي.",
  "tpl-019-shoes-cairo-cod":
    "قالب أحذية بمنطق الدفع عند الاستلام: هيرو أمر مباشر، شريط عروض أحمر، فئات أقراص، شبكة كثيفة، باقات توفير، وشريط توصيل صريح (استلام/شحن/استبدال).",
  "tpl-020-shoes-sole-atelier":
    "قالب أحذية أصلي بليل داكن: هيرو مسرح بارز، مخطّط إطلالة، ريل فئات دوائر، شريط «اللوك كامل»، وآراء بصوت العملاء. هوية بصرية خاصة.",
  "tpl-021-bags-motion-rail":
    "نسخة مطابقة لقالب Motion المرجعي: هيدر شفاف بشريط برتقالي، هيرو سلايدر بعرض الشاشة، منتجات مزدوجة، شريط متحرك، تبويبات WEAR/CARRY، فيديو، عداد عروض، بنتو فئات، كولاج صور، صور متلاشية، يوميات ميدانية، آراء، وفوتر بنشرة برتقالية.",
  "tpl-022-bags-blocksy-mosaic":
    "نسخة تحريرية كاملة مستوحاة من قالب Garderobe: هيدر مونو، هيرو واسع، شريط ثقة داكن، وصل حديثًا، بطاقات أقسام، الأكثر شعبية، قصة المؤسِسة، يوميات، نشرة، وتخفيضات أخيرة — بدعم عربي وإنجليزي وخط IBM Plex Mono.",
  "tpl-023-bags-souq-bazaar":
    "قالب شنط بازار: هيرو سلايدر فئات، دوائر فئات، باقات توفير، شريط أسود صريح، وآراء بشارات ثقة. مبني لكتالوج كبير وأسعار واضحة ودفع عند الاستلام.",
  "tpl-024-bags-maison-story":
    "قالب شنط أصلي بمنطق البيت/الأتيليه: هيرو دروب بورد، قصة تحريرية، ريل مناسبات، «شوفي اللوك»، وآراء بصوت العملاء. هوية بصرية خاصة.",
  "tpl-029-beauty-expanse-editorial":
    "قالب Expanse Furniture: هيدر داكن ببحث وناڤ بار، هيرو سلايدر مقسوم، فئات دائرية، صفوف منتجات، Shop the look، بانرات خصم، براندات، نشرة بريدية، مجلة، صفحة منتج كاملة، سلة وصفحة دفع بستايل Expanse الأصلي.",
  "tpl-030-beauty-neve-light":
    "قالب مكياج خفيف موبايل-أولًا: هيرو ناعم، فئات أقراص، شبكة منتجات، مخطّط اختيار سريع، وآراء مختصرة. خفيف بصريًا وتقنيًا — مناسب لمتجر صغير بيبدأ.",
  "tpl-031-beauty-ritual-cod":
    "قالب مكياج بمنطق الروتين والدفع عند الاستلام: هيرو نباتي، مخطّط روتين بخطوات، فئات دوائر، باقة منتجين، وآراء بشارات ثقة. مبني لحملات السوشيال والطلب المباشر.",
  "tpl-032-beauty-glow-lab":
    "قالب مكياج أصلي بمعمل ألوان: هيرو بانر رشيق، موزاييك صور، ريل مناسبات، قصة تحريرية عن المكوّنات، وآراء بصوت العملاء. هوية بصرية خاصة.",
  "tpl-033-skincare-derme-editorial":
    "قالب Be Yours بمنطق تحريري جريء: هيرو فل-بليد، لمسات نيون ليموني، هيدر شفاف مع شريط عدّ تنازلي، أقسام منتجات وروتين وبيلد-يور-ست، صفحة منتج بتخطيط مجلة مع تايم لاين 30 يوم، وصفحة دفع متكاملة — عربي وإنجليزي.",
  "tpl-034-skincare-pure-neve":
    "قالب عناية بالبشرة نضيف موبايل-أولًا: هيرو ناعم بصورة واحدة، فئات أقراص، شبكة منتجات، مخطّط روتين سريع، وآراء مختصرة. خفيف بصريًا وتقنيًا — مناسب لمتجر صغير بيبدأ.",
  "tpl-035-skincare-ritual-cod":
    "قالب عناية بالبشرة بمنطق الروتين والدفع عند الاستلام: هيرو نباتي، مخطّط روتين بخطوات، فئات دوائر، باقة منتجين، وآراء بشارات ثقة. مبني لحملات السوشيال والطلب المباشر.",
  "tpl-036-skincare-atelier-origin":
    "قالب عناية بالبشرة أصلي بمنطق الأتيليه: هيرو بانر رشيق، موزاييك صور، ريل فئات مناسبات، قصة تحريرية عن تركيبة السيرم، وآراء بصوت العميلات. هوية بصرية خاصة.",
  "tpl-037-bilateral-contrast-electronics":
    "قالب إلكترونيات على محورين متساويين: هيرو نصّين متطابقين، فئات قرار تقنية، شبكة أجهزة، مقارنة مواصفات، وشريط مميزات رفيع. أبيض سائد وأسود حاد وعنصر لوني واحد — مبني لمتجر بيبيع بالمقارنة.",
  "tpl-038-lean-panel-electronics":
    "قالب إلكترونيات خفيف بمنطق الأساس البسيط: هيرو صورة واحدة في النص، فئات سريعة، شبكة أجهزة، شريط مميزات، وآراء مختصرة. أقل سكشنز ممكنة وأسرع فتح — مناسب لمتجر صغير أو بيبدأ.",
  "tpl-039-souq-counter-electronics":
    "قالب إلكترونيات موبايل-أولًا بمنطق السوق المحلي: هيرو سريع، فئات مربعات، شبكة أجهزة، شريط أسود للعروض، ومزايا الدفع عند الاستلام. مبني لحملات السوشيال والطلب من الموبايل.",
  "tpl-040-circuit-atelier-electronics":
    "قالب إلكترونيات أصلي بمنطق الورشة: هيرو قاعدة عرض، شبكة أجهزة بأسعار، قصة عن اختبار البطارية، شبكة منتجات، آراء تحريرية، وشريط يوميات. هوية بصرية خاصة مبنية على القياس مش على الوعد.",
  "tpl-041-chroma-drop-mobiles":
    "قالب أزياء بالأبيض والأسود: هيدر أسود، صور كبيرة بعرض الشاشة، عناوين بخط عربي كلاسيكي، شبكة منتجات بصور طولية، لوك بوك، وأسئلة شائعة. كل الصفحات بتشتغل على منتجات متجرك وسلته وطلباته.",
  "tpl-042-depot-grid-mobiles":
    "قالب إلكترونيات بستايل WoodMart: هيدر ثلاثي، سايدبار أقسام، سلايدر عروض، شبكة منتجات بتابات، عروض اليوم، منتجات مميزة، بانر جيمنج، مقالات وشركاء — لمتجر بيجمع موبايلات ولابتوبات وإكسسوارات.",
  "tpl-043-gilded-boutique-mobiles":
    "قالب موبايلات راقي بمنطق الإصدار المحدود: هيرو هادئ، فئات أعمدة معرض، موزايك لوكات، قصة حرفية، وآراء بصوت العملاء. أخضر غامق وذهبي وحدود رقيقة — مناسب للهدايا والإصدارات المحدودة.",
  "tpl-044-orbit-motion-mobiles":
    "قالب موبايلات أصلي بمنطق الحركة الخفيفة: هيرو نيون، شبكة تقنية، فئات تحريرية، موزايك لوكات، وآراء. انتقالات ناعمة عند التمرير مع احترام prefers-reduced-motion.",
  "tpl-045-brightstage-gaming":
    "قالب كمبيوتر وجيمنج على منطق القالب الأساسي النظيف: بانر صورة كبير بنص في وسط الصورة، صف مجموعات كبسولات، شبكة منتجات واسعة، عروض فئات، وشريط ثقة رفيع. أبيض بالكامل والجهاز هو البطل — مبني لمتجر بيبيع بالصورة والمواصفة.",
  "tpl-046-forgebox-gaming":
    "قالب كمبيوتر وجيمنج بمنطق بلوكات صفحة الهبوط: شريط عرض، بانر أوامر، بطاقات أقسام، حملة عروض مكدّسة، شبكة منتجات، شريط خدمة، وUGC. كحلي غامق وبرتقالي حاد — مناسب لمتجر بيجمع البيع مع الحملات.",
  "tpl-047-nocturne-gaming":
    "قالب كمبيوتر وجيمنج غامق بمنطق الفخامة الهادية: هيرو داكن بعنصر نيون واحد، شبكة أجهزة مختارة، فئات بلاطات ماركت، موزاييك بنتو، وآراء. أسود ومريدي وبنفسجي — مناسب لمتجر بيبيع أجهزة غالية بالذوق.",
  "tpl-048-loadout-arena-gaming":
    "قالب كمبيوتر وجيمنج أصلي بمنطق اللود-أوت: هيرو مسرح داكن، مخطّط اختيار حسب اللعبة والميزانية، شبكة أجهزة، عروض كومبو، وموزاييك. جرافيت وسمائي وفوشيا — مبني لمتجر بيبيع السيت-أب الكامل بسعر واحد.",
  "tpl-049-oakline-furniture":
    "قالب أزياء وموضة فاخر مستوحى من قالب مسافة 2 على زد: هيدر عائم، هيرو فيديو كامل، شريط ماركات، منتجات فيديو، تبويبات تصنيفات، عدّاد عروض، شبكات منتجات، مقالات، أسئلة شائعة، آراء عملاء، معرض فيديو، إطلالة وفروع.",
  "tpl-050-marlin-furniture":
    "قالب أثاث وديكور بمنطق الأقسام المتعددة: شريط عرض، هيرو قيادة، فئات سريعة، عروض أقسام، شبكة منتجات، شريط خدمة، وUGC. أخضر بترولي ونحاسي — مناسب لمتجر أثاث بيغطي المعيشة والنوم والسفرة والأوفيس.",
  "tpl-051-sadou-furniture":
    "قالب تجميل دافئ: هيرو مقوّس، تصنيفات دائرية، منتجات بحواف ناعمة، بانر عريض، ومكوّنات. كل الصفحات بتشتغل على منتجات متجرك وسلته وطلباته.",
  "tpl-052-riwaq-furniture":
    "قالب أثاث أصلي بمنطق الغرفة الكاملة: هيرو بانر مقسوم، مخطّط اختيار حسب الغرفة والميزانية، موزايك بنتو، باقات غرف، وآراء. فحمي ورمل ونحاس — مبني لمتجر بيبيع الغرفة جاهزة مش قطعة قطعة.",
  "tpl-053-haven-housewares":
    "قالب أدوات منزلية هادي مستوحى من سينس: بانر صورة كبيرة مع لوحة كريمي-ليموني، شبكة منتجات 4 أعمدة، اقتباس، كولاج منتجات، صف قيم، 3 أقسام، ونشرة بريد — أبيض دافئ ولمسة ليموني.",
  "tpl-054-culina-housewares":
    "قالب أدوات منزلية بمنطق بلوكات الحملات: شريط عرض، بانر إعلاني مقسوم، فئات سريعة، عروض مكدّسة، شبكة منتجات، شريط خدمة، وUGC. كحلي وعنبري — مناسب لمتجر بييجمع البيع مع عروض الأسبوع.",
  "tpl-055-daralbait-housewares":
    "قالب أدوات منزلية بلدي بمنطق السوق: هيرو بضائع جانبية، فئات بصور، شبكة منتجات، شريط ثقة بالدفع عند الاستلام، ومعرض عملاء. كريمي وزيتوني وقهوي — مناسب لمتجر بيبيع لكل بيت بالدفع عند الاستلام.",
  "tpl-056-beit-housewares":
    "قالب أدوات منزلية أصلي بمنطق الغرفة: هيرو أقسام بصور، مخطّط اختيار حسب الغرفة والميزانية، موزايك مطابخ، فئات معرض، باقات يومية، وآراء. تيراكوتا وأخضر غامق وكريمي — مبني لمتجر بيجهّز البيت غرفة غرفة.",
  "tpl-057-baqala-grocery":
    "قالب سوبر ماركت هادي بمنطق الممرات: هيرو واسع بمساحة تنفّس، تبويبات أقسام، شبكة منتجات بالشراء السريع، موزايك سلة الأسبوع، وشريط جودة ومصدر. أخضر غامق وكريمي ولمسة حمضيات — مبني لمتجر بقالة بيبيع بالصورة والتنظيم مش بالخصم.",
  "tpl-058-souq-grocery":
    "قالب سوبر ماركت كثيف بمنطق العروض: شريط خصم، هيرو بضائع جانبية، عدّاد لعرض الأسبوع، فئات كتالوج، عروض حملات متعددة، وشبكة منتجات واسعة. أحمر طوبي وكريمي وعنبري — مبني لمتجر بيحرّك بالعرض والخصم.",
  "tpl-059-khayr-grocery":
    "قالب سوبر ماركت عربي موبايل-أولًا بمنطق السوق المحلي: هيرو حصاد بصور طازة، دوائر أقسام، شبكة منتجات، شريط ثقة بالدفع عند الاستلام، وآراء عملاء، وزر واتساب للطلب السريع. زيتوني وكريمي وذهبي — مبني لمتجر بقالة بيبيع بالواتساب والدفع عند الاستلام.",
  "tpl-060-makhzan-grocery":
    "قالب بقالة أصلي بمنطق «المخزن الشهري»: هيرو لوحة إعلان، مخطّط مخزن حسب عدد الأفراد والميزانية، تبويبات أقسام، باقات يومية، مجلة وصفات تربط المنتج بالوصفة، وشبكة خدمات (تجهيز · توصيل · جملة). تيراكوتا وأخضر غامق وكريمي — مبني لبيت بيشتري مرة في الشهر مش كل يوم.",
  "tpl-061-bustan-produce":
    "قالب خضار وفاكهة بمنطق السرعة: هيرو صورة واسعة، شريط تنقّل أقسام سريع، شبكة منتجات بالكيلو، موزايك سلات جاهزة، وتقييمات مختصرة. أخضر ورقي وحمضي برتقالي وكريمي فاتح — مبني لمتجر خضار بيبيع كل يوم بالكيلو والسعر المكتوب.",
  "tpl-062-khudra-produce":
    "قالب خضار وفاكهة بمنطق الصناديق: شريط عرض، هيرو بضائع جانبية، فئات كتالوج، عروض صناديق بالجملة، شبكة منتجات كثيفة، وشريط خدمات وضمان وزن. زيتوني وطماطمي وكريمي — مبني لمتجر بيبيع صندوق الخضار مش الحبة.",
  "tpl-063-rawda-produce":
    "قالب خضار وفاكهة عربي موبايل-أولًا بمنطق السوق المحلي: هيرو حصاد، دوائر أقسام، شبكة منتجات، شريط ثقة بالدفع عند الاستلام، معرض صور عملاء، وزر واتساب للطلب السريع. رمّاني وذهبي وكريمي — مبني لمتجر خضار بيبيع بالواتساب والدفع عند الاستلام.",
  "tpl-064-mazra3a-produce":
    "قالب عضوي نظيف مطابق لـ WoodMart Organic باللغة العربية (RTL): هيدر شفاف يتحول لشريط داكن ثابت، سلايدر هيرو حيوي بـ ٣ شرائح، موزاييك باستيل ٤ بطاقات، شبكة منتجات مميزة ببطاقات Hover تفاعلية، قسم إبراز منتج بمواصفات ٢×٢، تبويبات ٥ فئات، مدونة، بانر إحصائيات، كيف نعمل، آراء العملاء، قوائم منتجات مع إنستغرام، وشريط ٤ خطوات ملون.",
  "tpl-065-qassab-noir":
    "قالب جزارة Premium داكن بهيرو سينمائي وخريطة تقطيعات ولوحة ضمانات سلسلة تبريد: عنابي ونحاسي على أسود فحمي — لجزارة بتقطع قدام العميل وتأكد الوزن قبل السكين.",
  "tpl-066-lahma-fresh":
    "قالب جزارة كلاسيكي فاخر مستوحى من Farmison & Co: شريط إعلان كحلي، هيدر كريمي مثبت بشعار متوسط، هيرو عرضي، مزايا التوصيل المبرد، شبكات تقطيعات نظيفة من ٥ أعمدة، قصة البراند، مراجعات العملاء، ووصفات طهي — وردي ترابي وكحلي على أبيض دافئ.",
  "tpl-067-dahab-meat":
    "قالب جزارة عربي للعزومات: هيرو لوحة جانبية، تبويبات تسوّق حسب الطبخة، بوكسات عزومة جاهزة وشريط ثقة — أخضر داكن وذهبي على كريمي.",
  "tpl-068-baladi-butchery":
    "قالب جزارة بلدي أصلي: هيرو صورة واسعة، فئات تحريرية، شبكة تقطيعات، بوكسات البيت، وتقييمات + واتساب للطلب السريع — طوبي وكريمي.",
  "tpl-069-noor-pharmacy":
    "قالب صيدلية بمنطق الطلب السريع: هيرو صورة واسعة بزر رفع روشتة، شريط تنقّل أقسام، شبكة أصناف، موزايك «الأكثر طلبًا»، تقييمات مختصرة وشريط توصيل. أخضر طبي وأصفر صيدلية على أبيض بارد — مبني لصيدلية بتوصّل الدوا في ساعتين.",
  "tpl-070-afia-pharmacy":
    "قالب صيدلية بمنطق كتالوج العافية: شريط عرض، هيرو نصفين بعرض الشهر، فئات كتالوج، باقات فيتامينات، شبكة أصناف كثيفة، شريط خدمات، صور عملاء، ومجلة نصائح صحية. أزرق طبي وأخضر مائي على أبيض — مبني لصيدلية بتبيع فيتامينات ومستحضرات العناية أكتر من الدوا.",
  "tpl-071-salama-pharmacy":
    "قالب صيدلية عربي موبايل-أولًا بمنطق الواتساب: هيرو صيدلية، دوائر أقسام، شبكة أصناف، شريط ثقة بالدفع عند الاستلام، صور عملاء، وتقييمات وزر واتساب لرفع الروشتة. أخضر زمردي وذهبي على كريمي — مبني لصيدلية بتستقبل الروشتة على واتساب وبتوصّل بالدفع عند الاستلام.",
  "tpl-072-sehaty-pharmacy":
    "قالب صيدلية أصلي بمنطق «اشتراك الدوا الشهري»: هيرو لوحة اشتراك، مخطّط مدة وعدد الأدوية، بوكسات شهرية، فئات تحريرية، تذكير قبل الميعاد، ودفتر نصائح للمرض المزمن. نيلي ومرجاني على أبيض بارد — مبني لصيدلية بتشتغل على الرفيل الشهري والروشتة الواحدة.",
  "tpl-073-bulk-warehouse-restaurants":
    "قالب مطاعم وقوائم وجبات كبيرة بمنطق المستودع وتخطيط Bento: هيرو غامق بصورة السفرة، شريط تنقّل سريع لخمسة أقسام، فسيفساء Bento للعروض والوجبات العائلية، شبكة أصناف كثيفة بأسعار الجملة، تقييمات موثقة وشريط توصيل خلال ٤٥ دقيقة.",
  "tpl-074-sabah-cafe":
    "قالب كافيه بمنطق الفطار الصبح: شريط عرض، هيرو نصين بعرض الشهر، فئات كتالوج، باقات فطار، شبكة أصناف، شريط خدمات، صور عملاء ومجلة قهوة. أخضر مريمية وتراكوتا على كريمي — مبني لكافيه بيبيع فطار وقهوة مختصة أكتر من الوجبات.",
  "tpl-075-layali-dining":
    "قالب لوكس للعناية بالبشرة والمكياج: هيدر رقيق، سلايدر بانرات كامل، تبويبات منتجات، نص إبداعي بصور مدمجة، بانرات صورة وفيديو، سلايدر خصومات، شريط داكن، سلايدر إنستجرام، سلايدر قبل/بعد، فيديو شوب، ومجموعة صور. وردي دافئ وعاجي مع لمسات سوداء — نسخة مطابقة لمرجع العناية والجمال.",
  "tpl-076-wasla-cloud-kitchen":
    "قالب مطبخ سحابي أصلي بمنطق «٤ مطابخ في مطبخ واحد»: هيرو سرعة، مخطّط وجبة، موزايك بوكسات، فئات ماركات، شبكة أطباق، عروض يومية، تقييمات وشريط نظام. أحمر طلب وأصفر سريع على أبيض — مبني لمطبخ سحابي بيطلّع ٤ براندات من مكان واحد.",
  "tpl-077-volt-sports":
    "نسخة مطابقة لقالب Azimuth / Workout: هيرو رياضي غامر، فئات متحركة، بانرات تحريرية، صفوف منتجات، قصة العلامة، Flex & Flow، مجلة، ونيوزليتر بهوية Inter ومساحات مفتوحة — جاهز لمتاجر الأكتيف وير واللياقة.",
  "tpl-078-rafiq-pets":
    "قالب متجر حيوانات أليفة دافئ: هيرو غرفة معيشة، أقسام طعام وألعاب وعناية، شراء سريع بلمسة ودودة، وطبقة ثقة تطمن صاحب الحيوان قبل الشراء.",
  "tpl-079-hadiya-gifts":
    "نسخة مطابقة لقالب Floril لبيوت الورد: هيرو ورد بعرض الشاشة مع سلايدر، شريط خدمات، بانرين تحريريين، شبكة بوكيهات Trending بثلاثة أعمدة، فسيفساء إنستجرام بإطار وردي، وفوتر داكن بنشرة بريدية — أبيض ووردي وأسود بخط Lato.",
  "tpl-113-calm-clean-tools":
    "قالب أدوات بمنطق «أداة واحدة تعمل سنين»: شريط شروط، هيرو صورة هادي، أقسام حسب الشغل، شبكة منتجات بمساحات واسعة، موزايك استخدامات حقيقية، تقييمات من ورش ونشرة أسعار. حبر جرافيت وأخضر مريمي على ورق كريمي — كثافة منخفضة، مبني لمتجر بيبيع بالسمعة والضمان.",
  "tpl-114-flex-store-tools":
    "قالب مرن بمنطق محل العدة اللي بيغطي كل شغل: شريط عرض، هيرو نصين، أقسام واسعة، باقات موفّرة، شبكة منتجات، شريط ثقة، صور عملاء ودليل شراء. كحلي غامق وعنبر على أبيض دافي — مبني لمحل بيبيع للورش وللبيت من نفس الرف.",
  "tpl-115-gulf-market-tools":
    "قالب سوق خليجي بمنطق المعرض: شريط عرض، هيرو عريض، فئات معرض، شبكة مواصفات، شريط خدمة، صور شركاء وتبويبات أقسام. أخضر غامق وذهبي على عاجي — مبني لسوق أدوات بيبيع للمحلات والمقاولين بالكمية وفاتورة ضريبية.",
  "tpl-116-original-tools":
    "قالب ورشة صناعي أصلي بمنطق «اختار على حسب الشغل»: هيرو سرعة، مخطّط شغل، موزايك استخدامات، فئات سريعة، شبكة مواصفات، عروض يومية، تقييمات وشريط نظام. جرافيت وبرتقالي أمان على رمادي فاتح — مبني لورشة بتبيع للمحترفين.",
  "tpl-121-classic":
    "قالب كلاسيكي أحادي اللون بمنطق «أقل تفاصيل، قرار أسرع»: شريط إعلان، هيدر كلاسيكي بشعار MONO وقوائم منسدلة، بانر صورة كامل بعنوان أبيض، نص تحريري، شبكة منتجات 4 أعمدة بشارات خصم ونفاد، كولاج «رجعت للمخزن» ببطاقة منتج وفئتين، فيديو، اقتباسين، وفوتر بنشرة بريدية ووسائل دفع. أبيض وأسود، خط Assistant، وحواف حادة — القالب العام الذي يصلح لأي متجر أزياء أو منتجات.",
  "tpl-126-classic-clean":
    "قالب كلاسيكي أبيض وأسود بمنطق «أقل تفاصيل، قرار أسرع»: شريط إعلان، هيدر بشعار BLANC وقوائم منسدلة، بانر صورة كامل، نص تحريري، شبكة منتجات 4 أعمدة بشارات خصم ونفاد، كولاج «رجعت للمخزن» ببطاقة منتج وفئتين، فيديو، اقتباسين، وفوتر بنشرة بريدية ووسائل دفع. خط Assistant وحواف حادة — القالب العام اللي يصلح لأي متجر أزياء أو منتجات.",
  "tpl-122-layan-beauty":
    "قالب تجميل دافئ: هيرو مقوّس، تصنيفات دائرية، منتجات بحواف ناعمة، بانر عريض، ومكوّنات. كل الصفحات بتشتغل على منتجات متجرك وسلته وطلباته.",
  "tpl-085-nileline-parts":
    "قالب قطع غيار بمنطق الكتالوج التقني: هيرو صورة هادي، أقسام حسب الماركة، شبكة منتجات بمواصفات وأرقام OEM، موزايك استخدامات، تقييمات من ورش ونشرة أسعار. كحلي صلب وفولاذي على أبيض بارد — مبني لمتجر قطع بيبيع بالرقم والمواصفة.",
  "tpl-086-flexbay-parts":
    "قالب مرن بمنطق مركز خدمة وقطع غيار: شريط عرض، هيرو نصين، أقسام واسعة، باقات صيانة، شبكة قطع، شريط ثقة، صور عملاء ودليل صيانة. أحمر محرك ورمادي فحمي على أبيض دافي — مبني لمركز بيبيع القطعة وبيركّبها.",
  "tpl-087-souq-auto-market":
    "نسخة سوق قطع غيار بروح Dawn: شريط إعلان، هيدر كلاسيكي بقوائم منسدلة، بانر صورة كامل، نص تحريري، شبكة منتجات 4 أعمدة بشارات خصم ونفاد، كولاج «وصل حديثًا» ببطاقة منتج وفئتين، فيديو، اقتباسين، وفوتر بنشرة بريدية ووسائل دفع. أبيض وأسود، خط Assistant، وحواف حادة — مبني لسوق قطع غيار بيبيع للمحلات والورش بالكمية.",
  "tpl-088-warsha-auto":
    "قالب ورشة سيارات أصلي بمنطق «قول العَرَض… ونجهّز القطعة»: هيرو سرعة، مخطّط عَرَض، موزايك أعطال، فئات سريعة، شبكة قطع، عروض يومية، تقييمات وشريط نظام. أسود ورشة وأصفر تحذير على رمادي فاتح — مبني لورشة بتكلّم العميل بلغة العَرَض.",
  "tpl-109-horizon-gold-jewelry":
    "قالب مجوهرات بمنطق الإصدار: هيرو صورة واحدة كبيرة، أقسام مختارة، شبكة قطع بمساحات واسعة، موزايك إطلالات، تقييمات مختصرة ونشرة. ذهبي دافئ وحبر بني على عاجي — كثافة منخفضة وزوايا حادة، مبني لعلامة بتعرض قطعة واحدة كل مرة.",
  "tpl-110-neve-jewelry":
    "قالب مجوهرات حديث بمنطق الفضة والستيل: شريط عرض، هيرو نصين، أقسام واسعة، باقات هدايا، شبكة قطع، شريط ثقة، صور عملاء ودليل عناية. فضي بارد وأزرق ليلي على أبيض — مبني لعلامة فضة بتبيع للشباب والهدايا.",
  "tpl-111-souq-jewelry":
    "قالب سوق ذهب خليجي: شريط عرض، هيرو عريض، فئات معرض، شبكة قطع بالوزن، شريط خدمة، صور شركاء وتبويبات أقسام. ذهبي غامق وأسود على عاجي — مبني لسوق ذهب بيبيع بجرام اليوم وبفاتورة وزن.",
  "tpl-112-atelier-jewelry":
    "قالب أتيليه أصلي بمنطق القطعة المفصّلة: هيرو سرعة، مخطّط اختيار، موزايك تفاصيل، فئات سريعة، شبكة قطع، عروض يومية، تقييمات وشريط نظام. أسود أتيليه وذهبي باهت على رمادي دافي — مبني لورشة بتعمل قطعة على المقاس.",
  "mono-jewel-atelier":
    "قالب مجوهرات أحادي اللون بمنطق الأتيليه: شريط إعلان رفيع، هيرو صورة واحدة كبيرة، فئات مختارة، شبكة منتجات ٤×٢، لوك بوك إصدارين، آراء ثلاثية، شريط مجلة، شبكة إنستجرام، ونشرة انضمام — حدود رقيقة وradius صغير.",
  "menswear-regent":
    "قالب أزياء رجالي بمنطق تايلورنج: هيرو سينمائي هادي، ريل فئات تحريري، لوك بوك ستوري بورد، وقسم آراء بمقاسات حقيقية. كثافة عرض مريحة ومساحات واسعة بين السكشنز.",
  "menswear-oxford":
    "قالب أزياء رجالي بكثافة تجارية عالية: ريل فئات مربعات، شريط عروض، شبكة منتجات كثيفة، وشريط خدمة واضح (شحن/استبدال/دفع عند الاستلام). مبني على منطق متجر WordPress/WooCommerce.",
  "menswear-dapper":
    "قالب أزياء رجالي بمنطق متاجر الدفع عند الاستلام: شريط عرض ثابت، كتالوج فئات سريع، شبكة كثيفة، وشريط توصيل صريح (استلام/شحن/استبدال) مع UGC متحرك.",
  "menswear-bespoke":
    "قالب أزياء رجالي أصلي: هيرو داكن، مخطّط إطلالات (planner) يمشي خطوة خطوة، ستوري بارالاكس، ريل مناسبات، بنتو عروض مزدوج، وآراء بصوت العميل. هوية بصرية خاصة مش مبنية على قالب منافس.",
  "tpl-025-cinematic-fragrance-perfume":
    "قالب أكتيف وير مستوحى من Streamline: هيدر شفاف، هيرو فيديو سينمائي، عداد عروض، صفوف منتجات أفقية، لوك بوك، قصة متداخلة الصور، كليرنس داكن، شريط متحرك، جورنال تحريري، وصفحة منتج كاملة.",
  "tpl-123-luxury-fashion":
    "قالب أزياء تحريري مستوحى من Luxury Fashion: شريط إعلانات متحرك، هيدر شفاف، هيرو ثلاثي، وصل حديثًا، فئات، قصة ONSON، شبكات رجال ونساء، مقارنة قبل/بعد، لوك بوك، ماركي، نشرة، وصفحة منتج كاملة.",
  "tpl-124-oceanwp-store":
    "قالب متجر أزياء كلاسيكي مستوحى من OceanWP Store: توب بار اجتماعي، هيدر مركزي، هيرو Season Sale، الأكثر مبيعًا، بانر صيف، وصل حديثًا، نشرة، كاتيجوري 50/25/25، بلوج، فوتر داكن، وصفحات متجر ومنتج وسلة وشيك أوت بنفس الهوية.",
  "tpl-125-chantilly-swimwear":
    "قالب سباحة تحريري مستوحى من Chantilly / Symmetry: هيدر شفاف مع عدّاد إعلان، هيرو ثلاثي، معرض أقسام، شريط فلاش سيل، فيديو بعرض كامل، Trending Styles، لوك بوك ببطاقة بولارويد، بلوكات تحريرية، تخفيضات صيف بعدّاد، آراء وصور، نقاط تفاعلية، مدونة، موزاييك إنستجرام، شريط صحافة، وفوتر داكن — بالإضافة لصفحات المتجر والمنتج والسلة والشيك أوت بالعربية والإنجليزية وعملة اليورو في المعاينة.",
  "tpl-026-paper-fragrance-perfume":
    "قالب عطور تحريري فاتح: ورق عاجي وحبر غامق ولمسة طيني، هيرو هادئ بمحاذاة يسار، فئات تحريرية بأعمدة، بانر عرض مزدوج، دفتر عطور، وشريط خدمة واضح. إيقاع المجلة الورقية بدل اللمعان المعدني.",
  "tpl-027-attar-market-perfume":
    "قالب عطور موبايل-أولًا بمنطق السوق المحلي: خلفية بنفسجي داكن وعنبري، شريط أسود صريح، هيرو موزاييك، فئات دوائر، باقات كمية، وشريط توصيل يقول الحقيقة مع UGC متحرك. مبني لحملات الدفع عند الاستلام والطلب من الموبايل.",
  "tpl-028-ritual-apothecary-perfume":
    "قالب عطور أصلي بروح الأبارتيكري الحديث: خلفية مريمية فاتحة ونحاسي دافئ، هيرو نباتي هادي، مخطّط روتين بخطوات (صباح/مساء)، قصة خامات، ريل مناسبات، وآراء بصوت العملاء. هوية بصرية خاصة مش مبنية على قالب منافس.",
  "tpl-001-bulk-commerce-women-fashion":
    "Wholesale House — قالب أزياء حريمي بمنطق الجملة: باقات كمية محسوبة، حد أدنى واضح، وشريط ثقة يجاوب سؤال الفاتورة والاستبدال قبل الشراء.",
  "tpl-002-marketplace-multi-women-fashion":
    "Multi Department — قالب أزياء حريمي بكثافة متجر أقسام: أعمدة فئات، شبكة منتجات، عداد عرض، وقصة تحريرية تربط الأقسام بلغة بصرية واحدة.",
  "tpl-003-local-market-women-fashion":
    "Quick Order — قالب أزياء حريمي موبايل-أولًا: فئات أقراص، شبكة كثيفة، دفع عند الاستلام، ولوكات عملاء تقصّر طريق القرار.",
  "tpl-004-original-women-fashion":
    "Bento Studio — قالب أزياء حريمي أصلي بهوية بنتو: مخطّط لوك بخطوات، ستوري بورد، ريل مناسبات، وبنتو عروض تحريري.",
  "tpl-009-modular-catalog-kids-fashion":
    "Playground — قالب أزياء أطفال باتجاه Dark Luxury: خلفية فحمية وذهبي/نحاسي، هيرو مقسوم، فئات فقاعات، بنتو لوكات مدرسية، وآراء أمهات.",
  "tpl-010-multi-department-kids-fashion":
    "SmartBaby — قالب مستلزمات مواليد بستايل xStore Baby Shop: ألوان باستيل مبهجة، هيرو ثلاث بانلات، خدمات، أقسام ملوّنة، تبويبات منتجات، مدونة، نشرة بريدية، آراء أمهات وبراندات.",
  "tpl-011-local-market-kids-fashion":
    "Lines Kids — نسخة مطابقة لقالب Lines / Glozin: هيدر تحريري أخضر كحلي، شريط إعلانات متحرك، بانرات مزدوجة، فئات دائرية، صفوف منتجات أفقية، فيديو ستوري، تقييمات، وفوتر كامل بالنيوزليتر.",
  "tpl-012-original-kids-fashion":
    "Storybook — قالب أزياء أطفال أصلي Dark Luxury: كحلي ونحاسي، هيرو بارالاكس ناعم، مخطّط إطلالة، قصة خامات، وبنتو عروض يومي.",
  "redline-auto":
    "Red Line Auto — قالب مخصص وفائق التحويل لستائر وإكسسوارات السيارات: تفصيل بالمللي، عزل حراري 98%، معاينة وتجربة قبل الدفع وشراء مباشر سريع.",
  "dental-lab-elite":
    "Dental Lab Elite — قالب بريميوم فائق التطور لمعامل ومختبرات الأسنان الرقمية: سرد تفاعلي ثلاثي الأبعاد 3D لمراحل CAD/CAM، ومحاكي درجات الألوان VITA، وسلايدر قبل وبعد، ومهيأ لتصدر بحث جوجل والظهور المحلي لجذب عيادات وأطباء الأسنان.",
  "creative-portfolio":
    "قالب بورتفوليو واستوديو إبداعي متكامل للمصممين، الوكالات، المستقلين، والشركات الخدمية: عرض مشاريع احترافي، مقارنة قبل وبعد، شبكة خدمات، وطلب تسعير مباشر بدون تعقيدات المتاجر التقليدية.",
  "soft-graceful":
    "Soft Graceful — قالب أزياء تحريري للعلامات العصرية بلمسة MaxP: مجموعات منسّقة، لوكات موسمية، اكتشاف ذكي بالـ Hotspot، سلّة منزلقة وQuick View، بألوان الرصيف الأصلي وأدوات Graceful.",
  "allure":
    "نسخة من ثيم Allure / Allura (ألورا) (Shopify): أناقة تلتقي بالبساطة، عرض بصري قوي وعلامة تجارية فاخرة. يدعم mega menu، تصفية بالألوان (swatch filters)، quick buy، سلة منزلقة، دليل مقاسات، lookbook، عدّاد نقص المخزون، عدّ تنازلي، تنبيهات عودة المخزون، cross-sell/بُعِد-معًا، ومراجعات العملاء.",
  "modern-minimal":
    "بوتيك أحذية حريمي هادئ يوازن بين إبراز المقاسات، وضوح المقارنة، ومسارات شراء أسرع للسنيكرز والكعب والصنادل.",
  "bold-fashion":
    "واجهة أزياء جريئة تبرز العروض السريعة والمنتجات الرائجة بإيقاع بصري أعلى ورسائل شراء أوضح.",
  "elegant-luxe":
    "دار أزياء فاخرة بطابع صالون تحريري: تشكيلات أوضح، دفتر إلهام قابل للتسوّق، وخدمة ما بعد الطلب لا تقل رقيًا عن العرض.",
  "atelier-nova":
    "بوتيك نسائي أقرب إلى غاليري هادئ: دفعات صغيرة، قطع منسقة، ومسارات شراء تحافظ على الإيقاع بدل الرفوف العامة.",
  "couture-atelier-eg":
    "كوتور أتيليه مصر — دار أزياء وأتيليه تحريري راقٍ يجمع بين الحرفية اليدوية وتنسيقات الأطقم الكاملة (Shop The Look) والسرد القصصي البانورامي والتسوق البصري التفاعلي.",
  "aura-chic":
    "قالب إكسسوارات أنثوي يركز على الحقائب والقطع اليومية والهدايا الخفيفة داخل تجربة بوتيك ناعمة.",
  "solea-femme":
    "قالب أحذية حريمي يجمع بين الإحساس الراقي، وضوح المقاسات، والعروض السريعة للمكتب والمساء.",
  "elessi-carry-lane":
    "قالب حقائب وإكسسوارات مستوحى من روح Elessi الغنية، لكن مع merchandising أوضح ومسار أسرع بين الحقائب اليومية والسفر والهدايا.",
  "elessi-pedal-lab":
    "واجهة دراجات وملحقات تستخدم كثافة Elessi في الأقسام والاختيارات، مع toolbar أوضح للمواصفات والصيانة والترقيات.",
  "elessi-harvest-fold":
    "قالب منتجات عضوية وطلبات منزلية يترجم روح Elessi إلى صناديق خضار وفاكهة وبانتري وروتين شراء أسري أخف وأوضح.",
  "elessi-signal-deck":
    "واجهة أجهزة وملحقات عمل تستفيد من منطق Elessi في discovery والبيع، مع spec surfaces أوضح للأجهزة والإكسسوارات المكتبية.",
  "elessi-glow-routine":
    "قالب beauty وعناية يعيد استخدام روح Elessi في الروتينات والمجموعات والهدايا بدل مجرد عرض منتجات عشوائي.",
  "elessi-gem-atelier":
    "بوتيك مجوهرات وهدايا يلتقط ثراء Elessi في العرض، لكن يقدمه داخل لغة أكثر رقيًا لقطع التوقيع والهدايا المناسبة.",
  "elessi-tail-supply":
    "متجر مستلزمات حيوانات غني بالاكتشاف والتصنيفات، يعيد ترتيب كثافة Elessi لخدمة الأكل واللعب والعناية والروتين اليومي.",
  "elessi-chrono-gallery":
    "واجهة ساعات وإضافات رجالية تستخدم merchandising كثيف وقوائم أوضح للحسم والمقارنة والهدايا السريعة.",
  "elessi-garage-fit":
    "قالب قطع غيار وسيارات يحول روح Elessi إلى شريط مواصفات أوضح وبنية بيع أقرب للمقارنة والشراء العملي.",
  "elessi-sprout-room":
    "واجهة نباتات وديكور مستوحاة من Elessi، تجمع بين أقسام غنية واختيار أخف للهدايا المنزلية والأصص والنباتات اليومية.",
  "fakhama-elite":
    "واجهة أحذية نسائية فاخرة تركز على الحرفية والخامات الراقية ورسائل الثقة قبل الشراء.",
  "mystic-desert":
    "واجهة دافئة مستوحاة من الصحراء مناسبة للأزياء التراثية والقطع ذات الهوية الشرقية الواضحة.",
  "airlume-ai":
    "واجهة سفر حديثة مع Hero عائم وبطاقات مزايا غير منتظمة لعرض تجربة حجز أكثر وضوحًا.",
  "district-market":
    "قالب متجر عام عربي بإيقاع أسرع وترتيب أوضح للأقسام والعروض والمنتجات الأكثر حركة داخل المتجر.",
  "shop-orbit":
    "قالب متجر عربي عام يسهّل الوصول للمنتج بسرعة: بحث أوضح، تصفية مرتبة، وعروض جانبية تدعم القرار الشرائي.",
  "menswear-prime":
    "قالب مخصص للملابس الرجالية الكلاسيكية يركز على الثقة والقصات الرسمية وتجربة شراء أكثر فخامة.",
  "cairo-stride":
    "قالب أحذية رجالية جاهز للبيع من أول يوم: المقاس واضح، العروض قريبة، والعميل يحسم بسرعة من غير لف كتير.",
  "closet-os":
    "قالب خزانة أسبوعية يبيع بروتين لبس جاهز: قمصان، طبقات خفيفة، وكابسولات يومية تقلل الحيرة وتشجع التكرار.",
  "cutline-club":
    "قالب streetwear حضري يبيع بالدروب والأطقم الجاهزة والطبقات العملية، مع قرار أسرع للوك الكامل.",
  "hayah-modest-eg":
    "قالب أزياء محتشمة يبيع باللوك الجاهز: طبقات متناسقة، مقاسات أوضح، وقطع تكمل بعض فترفع قرار الشراء أسرع.",
  "rihla-resort-eg":
    "قالب سفر ومصايف يبيع من سيناريو الرحلة: البحر والخروجة وعشا الغروب، مع كبسولات جاهزة للحقيبة والطلب السريع.",
  "layali-edit-eg":
    "قالب مناسبات يختصر الحيرة: ابدئي من نوع المناسبة وشوفي لوكات جاهزة بعروض وإكسسوارات تكمل الطلب.",
  "legacy-default-old":
    "نسخة كلاسيكية مستلهمة من متجر EasyOrders القديم: هيدر أبيض مباشر، سلايدر صور كبير، وتصنيفات دائرية تقود الزائر إلى ساعات وإكسسوارات بشكل أسرع.",
  "style-store-eg":
    "قالب ساعات وشنط وسنيكرز يبيع من القطعة المكملة: إكسسوارات يومية، هدايا جاهزة، ورف أوضح من المتجر العام.",
  "men-shoes-eg":
    "قالب أحذية رجالي جاهز للتطبيق فورًا: موديلات واضحة، دليل مقاس ظاهر، ورسائل ثقة تشجع الشراء من أول زيارة.",
  "women-fashion-eg":
    "قالب حريمي بيّاع من أول شاشة: لوكات جاهزة، عروض كمية، وطلب سريع يخلي العميلة تحسم من غير تردد.",
  "khemet-luxe-eg":
    "بوتيك أحذية حريمي فاخر للسوق المصري بطابع تحريري واضح: صور أكبر، قصة قاهرة يدوية، ومسارات شراء أنيقة بدون زحمة كروت.",
  "khemet-luxe-v2":
    "نسخة بريميم 2026 من KHEMET LUXE: دليل إيجاد الحذاء المناسب، إثبات اجتماعي حي (عدد مبيعات + توصيل متوقع)، تكملات إطلالة (look-builder + bought-together)، back-in-stock و pre-order للكبسولات المحدودة، هيرو بفيديو، لوكبوك، تيك جريد، نوايا تسوق، وجورنال قصة الحرفة. أهداف الصفحة تحويل بدل ثقة.",
  "khemet-general-eg":
    "نسخة متجر عام من عائلة KHEMET: مسارات تسوق سريعة من أول شاشة (وصل جديد، عروض الأسبوع، الأكثر مبيعًا)، عروض واضحة بمدة مصرّحة، وثقة ظاهرة — من غير زحمة كروت.",
  "khemet-fashion-eg":
    "نسخة ملابس حريمي من عائلة KHEMET: لوك بوك أولًا، فئات حسب الإطلالة، تقييمات بصور من العميلات على الرئيسية، وPDP بعدّاد مبيعات وتوصيل متوقع وتبديل مقاس — هوية تحريرية أخضر ودهبي.",
  "pc-hub-eg":
    "قالب كمبيوتر وإلكترونيات مصري جاهز للبيع: السعر والمواصفات والضمان ظاهرين، مع عروض وتقسيط يقرّبوا قرار الشراء.",
  "rose-boutique-eg":
    "بوتيك حريمي ناعم لكن بيّاع: قطع متنسقة، عروض خفيفة، وكلام يركز على الطلب والحسم مش مجرد شكل هادي.",
  "vela-fashion-eg":
    "قالب أزياء LTR بنَفَس تحريري: صور موسمية، أقسام واضحة، شبكة منتجات quick view، وفوتر غني بالمعلومات وروابط الدعم.",
  "fitting-room-studio":
    "Mobile-first fashion template with fitting-app energy: quick discovery, soft imagery, and a native-style bag/checkout card with a dark CTA.",
  "fastly-eg":
    "قالب عروض عربي سريع: بانرات مباشرة، بطاقات أقسام مرتبطة بالعروض، وشبكة منتجات واضحة تدفع للحسم السريع.",
  "nile-bistro":
    "قالب مطعم مصري يفتح النفس ويقفل الطلب: منيو واضح، كومبوهات جاهزة، وعروض توصيل تشجع الإضافة للسلة.",
  "nova-mobile":
    "قالب موبايلات وإكسسوارات جاهز للسوق المصري: مواصفات واضحة، تقسيط، وضمان ورسائل بيع تقرّب القرار.",
  "kids-play":
    "قالب ألعاب أطفال يسهّل على الأهل الشراء: حسب السن، حسب نوع اللعب، وعروض واضحة على الهدايا والنشاطات.",
  "max-care-go":
    "قالب صيدلية موبايل-أول للطلبات السريعة: رفع روشتة، إعادة طلب، وعروض يومية تشجع العميل يكمل الطلب.",
  "pharmacy-demo":
    "قالب صيدلية هادئ للأسرة والاحتياجات اليومية، يركز على الوضوح والبدائل والدعم قبل تأكيد الطلب.",
  "butcher-counter-eg":
    "قالب جزارة Premium فاخر بتقطيعات حسب الطلب، وزن مؤكد قبل التجهيز، وتوصيل مبرد يحافظ على الطزاجة.",
  pawsome:
    "ثيم مبهج ودافئ لمتاجر الحيوانات الأليفة، بألوان مرحة وتصنيف سهل حسب نوع الحيوان.",
  "velvet-glow":
    "قالب جمال وعناية بإحساس فاخر يبيع الروتينات والهدايا الجاهزة بلغة أنعم وقرار شراء أسرع.",
  "ink-paper":
    "ثيم كلاسيكي بطابع أدبي لمتاجر الكتب والقرطاسية مع ترشيحات قراءة وعرض قائمة مميز.",
  "bloom-studio":
    "ثيم ربيعي طازج لمحلات الورد والهدايا مع تصنيف حسب المناسبة وتوصيل في نفس اليوم.",
  "iron-forge":
    "قالب رياضي جريء يبيع القوة والتحفيز: أجهزة، ملابس، ومكملات بعروض تدفع العميل يكمل التجهيزة.",
  opulence:
    "ثيم فائق الفخامة بالأسود والذهبي لمتاجر المجوهرات والساعات مع شهادات أصالة.",
  "turbo-parts":
    "قالب قطع غيار يختصر القرار: بحث بالموديل، باقات صيانة، وضمان واضح يطمن العميل قبل الشراء.",
  crafted:
    "ثيم دافئ بألوان أرضية لمنصات الحرف اليدوية مع قصص الحرفيين وقطع محدودة الإنتاج.",
  "fresh-cart":
    "قالب سوبرماركت أونلاين يسرّع الطلبات اليومية: أقسام مفهومة، باقات جاهزة، وعروض تتحرك بسرعة.",
  "tech-forge-academy":
    "قالب نخبوي لمعسكرات البرمجة والتدريب التقني المتقدم (Full-Stack, Cloud Architecture, AI Agents, Systems Engineering) مع جزيئات تفاعلية 60 FPS وبطاقات تفاعلية 3D ومسارات احترافية وباقات اشتراك ديناميكية.",
  "ai-nexus-institute":
    "قالب معهد تدريب الذكاء الاصطناعي المتقدم (AI Engineering, LLM Fine-Tuning, Multi-Agent Swarms, RAG Architecture) مع محاكاة شبكات عصبية ومختبرات حوسبة A100 حية وباقات تدريب مؤسسي.",
  "cyber-shield-academy":
    "قالب أكاديمية الأمن السيبراني والاختراق الأخلاقي (Cybersecurity, Ethical Hacking, SOC Operations, Reverse Engineering) بمختبرات اختراق سحابية معزولة وتحديات CTF تفاعلية.",
  "code-camp-junior":
    "قالب أكاديمية برمجة الأطفال واليافعين (Youth Coding, Game Development, Scratch, Python for Kids, Robotics & AI) بألوان حيوية ملهمة وحجز حصص تجريبية مجانية ومتابعة أسبوعية لأولياء الأمور.",
  "frontend-craft-studio":
    "قالب استوديو هندسة الواجهات والتفاعلات المتقدمة (Frontend Architecture, 60 FPS Web Motion, Design Systems, React 19 & Next.js) مع بيئة تشغيل تفاعلية وتحسين فائق لمؤشرات أداء الويب Core Web Vitals.",
  "kwrsat-2026":
    "قالب كورسات 2026 النخبوي: تصميم سينمائي فائق السرعة بمحرك موشن 60 FPS وجزيئات كانفاس تفاعلية وبطاقات مشاريع ستاكينج وباقات اشتراك ديناميكية.",
  kwrsat:
    "قالب كورسات 2026 النخبوي: تصميم سينمائي فائق السرعة بمحرك موشن 60 FPS وجزيئات كانفاس تفاعلية وبطاقات مشاريع ستاكينج وباقات اشتراك ديناميكية.",
  "skill-lab":
    "قالب كورسات ومنتجات رقمية يبيع المسارات الجاهزة والشهادات والعروض من أول شاشة وبأسلوب واضح ومباشر.",
  "academy-little-coders":
    "قالب أكاديمية أطفال (برمجة وروبوتات): مسارات ومستويات وباقات وحجز حصة تجريبية — 6 صفحات بزنس.",
  "junior-ai-lab":
    "قالب أكاديمية أطفال يبيع مسارًا واضحًا من أساسيات البرمجة إلى مشاريع الذكاء الاصطناعي، مع مستويات مفهومة ومتابعة لولي الأمر.",
  "academy-sketchbook":
    "قالب لأكاديميات البرمجة للأطفال: يبدأ بسؤال السن، ويعرض المستويات والأسعار والفروع ومواعيد المعسكر من نظام التعليم مباشرة.",
  "academy-stage-3d":
    "قالب مسرح الأكاديمية 3D بموجة بطاقات مشاريع ثلاثية الأبعاد تفاعلية بالـ Three.js ومعمل تجربة حي للذكاء الاصطناعي والفيزياء.",
  "edu-academy-pro":
    "قالب معماري عام يناسب أي مؤسسة تعليمية أو مركز تدريب أو أكاديمية: مسارات دراسية، حجز تقييم مجاني، الفروع، والتسجيل بدون شحن.",
  "baladi-market-eg":
    "متجر مصري مباشر بدون صفحة رئيسية — الزائر يدخل على المنتجات من أول ثانية مع ألوان مصرية دافئة ورسائل بيع محلية تشجع الحسم السريع.",
  "nile-elegance-eg":
    "قالب أزياء فاخرة بروح مصرية معاصرة: ألوان دافئة مستوحاة من النيل والذهب، تشكيلات واضحة، ومسار شراء يبث الثقة والأناقة للجمهور المصري.",
  "butcher-shop-eg":
    "ثيم جزارة مصري يبيع اللحوم الطازجة بوضوح: ألوان حمراء دافئة، صور لحم طازج، وقطع مختارة جاهزة للطلب السريع.",
  "tpl-117-bazaar-editorial":
    "ماركت متعدد الأقسام بمنطق تحريري: شريط خدمة، هيرو صورة كبيرة، أقسام بصور، شبكة أصناف، حكاية الشراء، تقييمات مطوّلة ودليل توفير. عاجي دافئ وزيتوني مع طيني — كثافة منخفضة، خطوط عريضة وزوايا شبه دائرية، مبني لسوق حي بيبيع لكل البيت.",
  "tpl-118-marsa-department":
    "متجر أقسام خفيف بمنطق Astra: شريط عرض، هيرو نص وصورة، شبكة أقسام سريعة، بوكسات عروض، شبكة أصناف بيضاء، شريط خدمة وصور عملاء. أبيض وكحلي مع كهرماني — كثافة متوسطة، حواف ناعمة، مبني لمتجر بيبيع بالكمية والسرعة.",
  "tpl-119-waha-market":
    "ماركت شامل بمنطق المتاجر الخليجية: شريط خدمة، هيرو صورة كامل، أقسام بصور، شبكة أصناف، شريط توصيل، صور عملاء وموزايك إطلالات. أخضر غامق وذهبي على رملي — كثافة متوسطة، زوايا دائرية، مبني لسوق بيخدم الحي كله.",
  "tpl-120-plaza-market":
    "ماركت بمنطق المول: هيرو سريع، مخطّط احتياجات يختار منه العميل، موزايك بوكسات، أقسام بصور، شبكة أصناف، عروض يومية وتقييمات مختصرة. نيلي غامق وروز على أبيض مائل — كثافة متوسطة، زوايا كبيرة، مبني لمول صغير بيبيع كل حاجة لأسرة كاملة.",
  "tpl-074-flex-store-restaurants":
    "قالب مطاعم وكافيهات بمنطق السفرة المرنة وتخطيط شبكة بنتو: شريط عرض، هيرو صورة كبيرة، تنقّل سريع لأقسام المنيو، موزايك بنتو غير متساوي للعروض والوجبات، شبكة أطباق بأسعار محدثة، موزايك استخدامات، تقييمات مختصرة وشريط توصيل واضح. فحمي دافئ وبرتقالي كركم على كريمي — مسافات ضيقة وزوايا كبيرة، مبني لمطعم أو كافيه بيبيع توصيل وحجز في نفس الوقت.",
  "tpl-080-furn-al-hara":
    "قالب فرن مصري بمنطق «مخبوز النهاردة»: هيرو دافئ، مخطّط مناسبات، موزايك أقسام، شبكة منتجات، باقات مناسبات، تقييمات ونشرة أسعار. بني كراميل وطيني على كريمي — زوايا دائرية وخط عريض، مبني لفرن بيبيع بالقطعة وبالكيلو وبيتعامل مع المناسبات.",
  "tpl-077-conversion-fashion-bakery":
    "قالب فرن بمنطق «بيع بصري»: شريط طلب اليوم، هيرو ناعم بصورة كبيرة، أقسام تحريرية، شبكة منتجات بصور واسعة، موزايك مخبوزات، تقييمات وشريط توصيل. كاكاو داكن وفستقي على كريمي — زوايا كبيرة وخط عريض، مبني لفرن بيبيع بالصورة والطلب اليومي.",
  "tpl-078-lean-astra-bakery":
    "قالب فرن خفيف بمنطق الكتل السريعة: شريط عرض، هيرو نصين، أقسام سريعة، باقات تورت، شبكة منتجات، شريط ثقة وصور عملاء ومقالات قصيرة. وردي دافئ ومشمش على كريمي — زوايا متوسطة، بسيط وسريع، مبني لفرن بيبيع تورت وبوكسات مناسبات.",
  "tpl-079-gulf-luxurious-bakery":
    "قالب حلويات فاخر بمنطق الهدية: شريط شروط، هيرو سينمائي بمنصة، أقسام موسّعة، شبكة منتجات، شريط خدمة وصور بوكسات ومقالات قصيرة. أسود وذهبي — زوايا حادة وخط نسخي، مبني لفرن بيبيع بوكسات هدايا فاخرة.",
  "tpl-081-rafiq-sunroom":
    "قالب مستلزمات حيوانات مشمس: هيرو غرفة معيشة دافئة، أقسام كلاب وقطط، شبكة منتجات بكروت واسعة، موزايك استخدامات، تقييمات وشريط رعاية. أخضر مزرق وعنبر على رمل فاتح — زوايا كبيرة وخط ودود، مبني لبيت فيه كلب أو قطة وبيطلب كل شهر.",
  "tpl-082-miao-playhouse":
    "قالب حيوانات أليفة مرِح بمنطق «بيت فيه حيوان»: هيرو نصين، أقسام سريعة، باقات شهرية، شبكة منتجات، شريط ثقة وصور عملاء. أخضر نعناعي وكورال على أبيض — زوايا شديدة الاستدارة، مبني لمتجر بيبيع أكل وعناية بالاشتراك الشهري.",
  "tpl-083-anees-supply":
    "قالب سلة بمنطق السوق الخليجي: شريط شروط، هيرو صورة كامل، أقسام موسّعة، شبكة منتجات بعرض واسع، شريط خدمة وصور عملاء وتبويب أقسام. بنفسجي غامق وذهبي على كريمي — مبني لمتجر مستلزمات بيبيع لكل أنواع الحيوانات.",
  "tpl-084-kufuf-care":
    "قالب رعاية يومية بمنطق «الروتين أهم من المنتج»: هيرو صورة كامل، مخطّط عادات، قصة العلامة، أقسام حسب نوع الحيوان، شبكة منتجات، باقات وتقييمات صوتية. زيتوني وتراكوتا على كريمي — مبني لبيت بيهتم بالتفاصيل الصغيرة.",
  "tpl-089-nafas-athletic":
    "قالب رياضي عالي التباين: هيرو حركة، أقسام تحريرية، شبكة منتجات واسعة، موزايك تدريب، تقييمات وشريط خدمة. أسود وليموني — تباعد ضيق وخط عريض، مبني لمتجر ملابس ومعدات رياضية بيبيع بالدفعة والموضة.",
  "tpl-090-hadid-gym":
    "قالب جيم داكن بمنطق «تجهيز مش مظهر»: شريط عرض، هيرو نيون، أقسام أجهزة، باقات تجهيز، شبكة منتجات بمواصفات، شريط ثقة وصور جيمات. جرافيت وأزرق كهربي — تباين عالي، مبني لمعرض أجهزة بيبيع للجيمات وللبيت.",
  "tpl-091-midan-sports":
    "قالب سلة رياضي بمنطق المعرض: شريط شروط، هيرو صورة كامل، أقسام موسّعة، شبكة منتجات، شريط خدمة وصور عملاء وتبويب أقسام. كحلي وذهبي على كريمي — مبني لمعرض أجهزة بيبيع للجيمات والأندية بالفاتورة والضمان.",
  "tpl-092-khatwa-daily":
    "قالب لياقة يومية بمنطق «ابدأ صغير»: هيرو سينمائي، مخطّط مستويات، موزايك تمارين، أقسام سريعة، شبكة منتجات، باقات أسبوعية وتقييمات. رملي وبرتقالي محروق — مبني لمتجر بيبيع للبيت مش للجيم، وبيركز على الاستمرار.",
  "tpl-093-waraq-books":
    "قالب مكتبة هادي بمنطق «الكتاب الأول»: هيرو مركزي، أقسام تحريرية، شبكة منتجات، قصة اختيار الكتب، تقييمات تحريرية وشريط شروط. حبر كحلي وطيني على ورقي — كثافة منخفضة وخط مريح للقراءة، مبني لمكتبة بتبيع بالاختيار مش بالكمية.",
  "tpl-094-nile-library":
    "قالب مكتبة عريقة بمنطق «المكتبة اللي بتلاقي فيها اللي بتدور عليه»: شريط عرض، هيرو نصين، أقسام سريعة، باقات مدارس، شبكة منتجات، شريط خدمة وصور عملاء ومجلة. نبيتي وذهبي على كريمي — مبني لمكتبة بتخدم الطلبة والقرّاء مع بعض.",
  "tpl-095-qalam-stationery":
    "قالب سلة قرطاسية بمنطق «المكتبة السريعة»: شريط شروط، هيرو صورة كامل، أقسام سريعة، شبكة منتجات، شريط خدمة وصور عملاء وتبويب أقسام ونشرة. أخضر غامق وذهبي — مبني لمكتبة بتخدم طلبة ومكاتب وتوصيل سريع.",
  "tpl-096-raff-home-library":
    "قالب رف البيت بمنطق «اقرأ اللي عندك»: هيرو تحريري، مخطّط قراءة، قصة الاختيار، أقسام، شبكة منتجات، باقات قراءة وتقييمات. رمادي دافي وعنبري — مبني لمكتبة صغيرة بتبيع بالاختيار والهدايا مش بالكميات.",
  "tpl-097-hadiya-boxes":
    "قالب هدايا دافئ بمنطق «الهدية تجربة»: هيرو ناعم، أقسام تحريرية، شبكة منتجات، موزايك تغليف، تقييمات وشريط شروط. بني دافئ ووردي على كريمي — مبني لمتجر بوكسات وحرف يدوية بيبيع للمناسبات.",
  "tpl-098-sanaa-crafts":
    "قالب حرف يدوية بمنطق الورشة: شريط عرض، هيرو ناعم، أقسام سريعة، باقات ورش، شبكة منتجات، شريط خدمة وصور عملاء. زيتوني وطيني على كريمي — مبني لمتجر بيبيع شغل إيد وبيحكي قصة الصنّاع.",
  "tpl-099-zeina-gifts":
    "قالب سلة هدايا بمنطق المناسبة: شريط شروط، هيرو ناعم، أقسام تحريرية، شبكة منتجات، شريط خدمة وصور عملاء وتبويب أقسام. بنفسجي ملكي وذهبي — مبني لمتجر هدايا بيبيع بوكسات جاهزة وتغليف مخصص للمناسبات.",
  "tpl-100-box-gifting":
    "قالب بوكس جاهز بمنطق «اختار وابعت»: هيرو دروب، مخطّط مناسبات، موزايك بوكسات، أقسام سريعة، شبكة منتجات، باقات وتقييمات. كريمي وطيني — مبني لمتجر بيبيع بوكسات جاهزة بأسعار ثابتة ومحتوى مكتوب.",
  "tpl-101-shatla-plants":
    "قالب نباتات هادي بمنطق «نبات يعيش معاك»: هيرو صورة، أقسام تحريرية، شبكة منتجات، قصة العناية، تقييمات وشريط شروط. أخضر ورقي على كريمي — كثافة منخفضة، مبني لمتجر بيبيع نباتات داخلية بضمان استبدال.",
  "tpl-102-khadra-nursery":
    "قالب مشتل بمنطق «من الأرض للبيت»: شريط عرض، هيرو طبيعي، أقسام سريعة، باقات تجهيز، شبكة منتجات، شريط خدمة وصور عملاء. أخضر زيتوني وطيني — مبني لمشتل بيبيع نباتات ومستلزمات زراعة للمبتدئين.",
  "tpl-103-waha-plants":
    "قالب سلة نباتات بمنطق المشتل الكبير: شريط شروط، هيرو صورة كامل، أقسام موسّعة، شبكة منتجات، شريط خدمة وصور عملاء. أخضر غامق وذهبي — مبني لمشتل بيبيع بالجملة والتجزئة مع توصيل آمن.",
  "tpl-104-aseesa-decor":
    "قالب ركن أخضر بمنطق الديكور: هيرو طبيعي، مخطّط مساحات، موزايك أركان، أقسام، شبكة منتجات، باقات وتقييمات. أبيض دافي وأخضر غامق — مبني لمتجر نباتات وديكور بيبيع بالركن مش بالنبتة.",
  "tpl-105-nazra-optical":
    "قالب نظارات بمنطق «الإطار الأول»: هيرو صورة كامل، أقسام تحريرية، شبكة منتجات بصور كبيرة، قصة القياس، تقييمات وشريط ضمان. أسود وبيج دافي — كثافة منخفضة، مبني لمتجر نظارات طبية بيهتم بالقياس والعدسة.",
  "tpl-106-adasa-eyewear":
    "قالب نظارات عملي بمنطق الفرع: شريط عرض، هيرو نصين، أقسام سريعة، باقات عدسات، شبكة منتجات، شريط خدمة وصور عملاء. أزرق رمادي وأبيض — مبني لفرع بيبيع نظارات طبية وشمسية وبيقدم خدمة قياس.",
  "tpl-107-bareq-sunglasses":
    "قالب سلة نظارات شمسية: شريط شروط، هيرو سينمائي، أقسام موسّعة، شبكة منتجات، شريط خدمة وصور عملاء وتبويب أقسام. بني سلحفاة وذهبي — مبني لمتجر شمسيات بيبيع بالموضة وعدسات مستقطبة.",
  "tpl-108-atar-daily":
    "قالب ستايل يومي بمنطق «إطار لكل لبس»: هيرو ناعم، مخطّط وجوه، موزايك إطارات، أقسام، شبكة منتجات، باقات وتقييمات. أبيض دافي وأخضر مزرق — مبني لمتجر بيبيع إطارات خفيفة للاستخدام اليومي.",
};

export const STOREFRONT_THEME_PREVIEW_IMAGES: Record<string, string> = {
  "tpl-013-modest-warehouse-atelier":
    "/assets/themes/tpl-013-modest-warehouse-atelier/preview.png",
  "tpl-014-modest-porto-editorial":
    "/assets/themes/tpl-014-modest-porto-editorial/preview.png",
  "tpl-015-modest-souq-cod":
    "/assets/themes/tpl-015-modest-souq-cod/preview.png",
  "tpl-016-modest-veil-story":
    "/assets/themes/tpl-016-modest-veil-story/preview.png",
  "tpl-017-shoes-impulse-grid":
    "/assets/themes/tpl-017-shoes-impulse-grid/preview.png",
  "tpl-018-shoes-kadence-clean":
    "/assets/themes/tpl-018-shoes-kadence-clean/preview.png",
  "tpl-019-shoes-cairo-cod":
    "/assets/themes/tpl-019-shoes-cairo-cod/preview.png",
  "tpl-020-shoes-sole-atelier":
    "/assets/themes/tpl-020-shoes-sole-atelier/preview.png",
  "tpl-021-bags-motion-rail":
    "/assets/themes/tpl-021-bags-motion-rail/preview.png",
  "tpl-022-bags-blocksy-mosaic":
    "/assets/themes/tpl-022-bags-blocksy-mosaic/preview.png?v=20261210",
  "tpl-023-bags-souq-bazaar":
    "/assets/themes/tpl-023-bags-souq-bazaar/preview.png",
  "tpl-024-bags-maison-story":
    "/assets/themes/tpl-024-bags-maison-story/preview.png",
  "tpl-029-beauty-expanse-editorial":
    "/assets/themes/tpl-029-beauty-expanse-editorial/preview.png",
  "tpl-030-beauty-neve-light":
    "/assets/themes/tpl-030-beauty-neve-light/preview.png",
  "tpl-031-beauty-ritual-cod":
    "/assets/themes/tpl-031-beauty-ritual-cod/preview.png",
  "tpl-032-beauty-glow-lab":
    "/assets/themes/tpl-032-beauty-glow-lab/preview.png",
  "tpl-033-skincare-derme-editorial":
    "/assets/themes/tpl-033-skincare-derme-editorial/preview.png",
  "tpl-034-skincare-pure-neve":
    "/assets/themes/tpl-034-skincare-pure-neve/preview.png",
  "tpl-035-skincare-ritual-cod":
    "/assets/themes/tpl-035-skincare-ritual-cod/preview.png",
  "tpl-036-skincare-atelier-origin":
    "/assets/themes/tpl-036-skincare-atelier-origin/preview.png",
  "tpl-037-bilateral-contrast-electronics":
    "/assets/themes/tpl-037-bilateral-contrast-electronics/preview.png",
  "tpl-038-lean-panel-electronics":
    "/assets/themes/tpl-038-lean-panel-electronics/preview.png",
  "tpl-039-souq-counter-electronics":
    "/assets/themes/tpl-039-souq-counter-electronics/preview.png",
  "tpl-040-circuit-atelier-electronics":
    "/assets/themes/tpl-040-circuit-atelier-electronics/preview.png",
  "tpl-041-chroma-drop-mobiles":
    "/assets/themes/tpl-041-chroma-drop-mobiles/preview.png",
  "tpl-042-depot-grid-mobiles":
    "/assets/themes/tpl-042-depot-grid-mobiles/preview.png",
  "tpl-043-gilded-boutique-mobiles":
    "/assets/themes/tpl-043-gilded-boutique-mobiles/preview.png",
  "tpl-044-orbit-motion-mobiles":
    "/assets/themes/tpl-044-orbit-motion-mobiles/preview.png",
  "tpl-045-brightstage-gaming":
    "/assets/themes/tpl-045-brightstage-gaming/preview.png",
  "tpl-046-forgebox-gaming":
    "/assets/themes/tpl-046-forgebox-gaming/preview.png",
  "tpl-047-nocturne-gaming":
    "/assets/themes/tpl-047-nocturne-gaming/preview.png",
  "tpl-048-loadout-arena-gaming":
    "/assets/themes/tpl-048-loadout-arena-gaming/preview.png",
  "tpl-049-oakline-furniture":
    "/assets/themes/tpl-049-oakline-furniture/preview.png",
  "tpl-050-marlin-furniture":
    "/assets/themes/tpl-050-marlin-furniture/preview.png",
  "tpl-051-sadou-furniture":
    "/assets/themes/tpl-051-sadou-furniture/preview.png",
  "tpl-052-riwaq-furniture":
    "/assets/themes/tpl-052-riwaq-furniture/preview.png",
  "tpl-053-haven-housewares":
    "/assets/themes/tpl-053-haven-housewares/preview.png",
  "tpl-054-culina-housewares":
    "/assets/themes/tpl-054-culina-housewares/preview.png",
  "tpl-055-daralbait-housewares":
    "/assets/themes/tpl-055-daralbait-housewares/preview.png",
  "tpl-056-beit-housewares":
    "/assets/themes/tpl-056-beit-housewares/preview.png",
  "tpl-057-baqala-grocery":
    "/assets/themes/tpl-057-baqala-grocery/preview.png",
  "tpl-058-souq-grocery":
    "/assets/themes/tpl-058-souq-grocery/preview.png",
  "tpl-059-khayr-grocery":
    "/assets/themes/tpl-059-khayr-grocery/preview.png",
  "tpl-060-makhzan-grocery":
    "/assets/themes/tpl-060-makhzan-grocery/preview.png",
  "tpl-061-bustan-produce":
    "/assets/themes/tpl-061-bustan-produce/preview.png",
  "tpl-062-khudra-produce":
    "/assets/themes/tpl-062-khudra-produce/preview.png",
  "tpl-063-rawda-produce":
    "/assets/themes/tpl-063-rawda-produce/preview.png",
  "tpl-064-mazra3a-produce":
    "/assets/themes/tpl-064-mazra3a-produce/preview.png",
  "tpl-065-qassab-noir":
    "/assets/themes/tpl-065-qassab-noir/preview.png",
  "tpl-066-lahma-fresh":
    "/assets/themes/tpl-066-lahma-fresh/preview.png",
  "tpl-067-dahab-meat":
    "/assets/themes/tpl-067-dahab-meat/preview.png",
  "tpl-068-baladi-butchery":
    "/assets/themes/tpl-068-baladi-butchery/preview.png",
  "tpl-069-noor-pharmacy":
    "/assets/themes/tpl-069-noor-pharmacy/preview.png",
  "tpl-070-afia-pharmacy":
    "/assets/themes/tpl-070-afia-pharmacy/preview.png",
  "tpl-071-salama-pharmacy":
    "/assets/themes/tpl-071-salama-pharmacy/preview.png",
  "tpl-072-sehaty-pharmacy":
    "/assets/themes/tpl-072-sehaty-pharmacy/preview.png",
  "tpl-073-bulk-warehouse-restaurants":
    "/assets/themes/tpl-073-bulk-warehouse-restaurants/preview.png",
  "tpl-074-sabah-cafe":
    "/assets/themes/tpl-074-sabah-cafe/preview.png",
  "tpl-075-layali-dining":
    "/assets/themes/tpl-075-layali-dining/preview.png",
  "tpl-076-wasla-cloud-kitchen":
    "/assets/themes/tpl-076-wasla-cloud-kitchen/preview.png",
  "tpl-077-volt-sports":
    "/assets/themes/tpl-077-volt-sports/preview.png",
  "tpl-078-rafiq-pets":
    "/assets/themes/tpl-078-rafiq-pets/preview.png",
  "tpl-079-hadiya-gifts":
    "/assets/themes/tpl-079-hadiya-gifts/preview.png",
  "tpl-113-calm-clean-tools":
    "/assets/themes/tpl-113-calm-clean-tools/preview.png",
  "tpl-114-flex-store-tools":
    "/assets/themes/tpl-114-flex-store-tools/preview.png",
  "tpl-115-gulf-market-tools":
    "/assets/themes/tpl-115-gulf-market-tools/preview.png",
  "tpl-116-original-tools":
    "/assets/themes/tpl-116-original-tools/preview.png",
  "tpl-121-classic":
    "/assets/themes/tpl-121-classic/preview.png",
  "tpl-126-classic-clean":
    "/assets/themes/tpl-126-classic-clean/preview.png",
  "tpl-122-layan-beauty":
    "/assets/themes/tpl-122-layan-beauty/preview.png",
  "tpl-085-nileline-parts":
    "/assets/themes/tpl-085-nileline-parts/preview.png",
  "tpl-086-flexbay-parts":
    "/assets/themes/tpl-086-flexbay-parts/preview.png",
  "tpl-087-souq-auto-market":
    "/assets/themes/tpl-087-souq-auto-market/preview.png",
  "tpl-088-warsha-auto":
    "/assets/themes/tpl-088-warsha-auto/preview.png",
  "tpl-109-horizon-gold-jewelry":
    "/assets/themes/tpl-109-horizon-gold-jewelry/preview.png",
  "tpl-110-neve-jewelry":
    "/assets/themes/tpl-110-neve-jewelry/preview.png",
  "tpl-111-souq-jewelry":
    "/assets/themes/tpl-111-souq-jewelry/preview.png",
  "tpl-112-atelier-jewelry":
    "/assets/themes/tpl-112-atelier-jewelry/preview.png",
  "mono-jewel-atelier":
    "/assets/themes/mono-jewel-atelier/preview.png",
  "menswear-regent":
    "/assets/themes/menswear-regent/preview.png",
  "menswear-oxford":
    "/assets/themes/menswear-oxford/preview.png",
  "menswear-dapper":
    "/assets/themes/menswear-dapper/preview.png",
  "menswear-bespoke":
    "/assets/themes/menswear-bespoke/preview.png",
  "tpl-123-luxury-fashion":
    "/assets/themes/tpl-123-luxury-fashion/preview.png?v=20261210",
  "tpl-124-oceanwp-store":
    "/assets/themes/tpl-124-oceanwp-store/preview.png?v=20261210",
  "tpl-125-chantilly-swimwear":
    "/assets/themes/tpl-125-chantilly-swimwear/preview.png?v=20261212",
  "tpl-025-cinematic-fragrance-perfume":
    "/assets/themes/tpl-025-cinematic-fragrance-perfume/preview.png?v=20261209",
  "tpl-026-paper-fragrance-perfume":
    "/assets/themes/tpl-026-paper-fragrance-perfume/preview.png?v=20261111b",
  "tpl-027-attar-market-perfume":
    "/assets/themes/tpl-027-attar-market-perfume/preview.png?v=20261111b",
  "tpl-028-ritual-apothecary-perfume":
    "/assets/themes/tpl-028-ritual-apothecary-perfume/preview.png",
  "tpl-001-bulk-commerce-women-fashion":
    "/assets/themes/tpl-001-bulk-commerce-women-fashion/preview.png",
  "tpl-002-marketplace-multi-women-fashion":
    "/assets/themes/tpl-002-marketplace-multi-women-fashion/preview.png",
  "tpl-003-local-market-women-fashion":
    "/assets/themes/tpl-003-local-market-women-fashion/preview.png",
  "tpl-004-original-women-fashion":
    "/assets/themes/tpl-004-original-women-fashion/preview.png",
  "tpl-009-modular-catalog-kids-fashion":
    "/assets/themes/tpl-009-modular-catalog-kids-fashion/preview.jpg",
  "tpl-010-multi-department-kids-fashion":
    "/assets/themes/tpl-010-multi-department-kids-fashion/preview.jpg",
  "tpl-011-local-market-kids-fashion":
    "/assets/themes/tpl-011-local-market-kids-fashion/preview.png",
  "tpl-012-original-kids-fashion":
    "/assets/themes/tpl-012-original-kids-fashion/preview.png",
  "creative-portfolio":
    "https://images.unsplash.com/photo-1507238691740-187a5b1d37b8?auto=format&fit=crop&q=80&w=1600",
  "atelier-nova":
    "/assets/themes/atelier-nova/preview.png",
  "couture-atelier-eg":
    "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=1600&auto=format&fit=crop&q=80",
  "elegant-luxe":
    "/assets/themes/elegant-luxe/preview.png",
  "butcher-counter-eg":
    "https://images.unsplash.com/photo-1777799095908-978e9f70a872?auto=format&fit=crop&w=1600&q=80",
  "max-care-go":
    "https://images.unsplash.com/photo-1584017911766-d451b3d0e843?auto=format&fit=crop&w=1200&q=80",
  "menswear-prime":
    "https://images.unsplash.com/photo-1593030761757-71fae45fa0e7?q=80&w=2000&auto=format&fit=crop",
  "mystic-desert": "/products/mystic/hero.png",
  "modern-minimal": "/assets/themes/modern-minimal/preview.svg",
  "district-market": "/assets/themes/district-market/preview.svg",
  "vanguard-premium": "/assets/themes/style-store-eg/hero-banner.jpg",
  "solea-femme":
    "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&q=80&w=1400",
  "shop-orbit": "/assets/themes/district-market/hero-scene.webp",
  "closet-os": "/assets/themes/closet-os/preview.jpg",
  "cutline-club": "/assets/themes/cutline-club/preview.jpg",
  "smart-bazaar": "/assets/themes/smart-bazaar/preview.png",
  "hayah-modest-eg": "/assets/themes/hayah-modest-eg/preview.svg",
  "anjella-boutique": "/assets/themes/anjella-boutique/preview.svg",
  "rihla-resort-eg": "/assets/themes/rihla-resort-eg/preview.svg",
  "layali-edit-eg": "/assets/themes/layali-edit-eg/preview.svg",
  "legacy-default-old": "/assets/themes/legacy-default-old/preview.jpg",
  "style-store-eg": "/assets/themes/style-store-eg/hero-banner.jpg",
  "men-shoes-eg": "/assets/themes/men-shoes-eg/preview.png",
  "khemet-luxe-eg":
    "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&q=80&w=1400",
  "khemet-luxe-v2":
    "https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&q=80&w=1400",
  "khemet-general-eg":
    "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&q=80&w=1400",
  "khemet-fashion-eg":
    "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&q=80&w=1400",
  "pc-hub-eg": "/assets/themes/pc-hub-eg/preview.svg",
  "rose-boutique-eg": "/assets/themes/rose-boutique-eg/preview.svg",
  "vela-fashion-eg": "/assets/themes/vela-fashion-eg/preview.png",
  "fitting-room-studio":
    "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&q=80&w=1600",
  "fastly-eg": "/assets/themes/fastly-eg/preview.png",
  "airlume-ai": "/assets/themes/airlume-ai/preview.png",
  "elessi-carry-lane": "/assets/themes/elessi-carry-lane/preview.svg",
  "elessi-pedal-lab": "/assets/themes/elessi-pedal-lab/preview.svg",
  "elessi-harvest-fold": "/assets/themes/elessi-harvest-fold/preview.svg",
  "elessi-signal-deck": "/assets/themes/elessi-signal-deck/preview.svg",
  "elessi-glow-routine": "/assets/themes/elessi-glow-routine/preview.svg",
  "elessi-gem-atelier": "/assets/themes/elessi-gem-atelier/preview.svg",
  "elessi-tail-supply": "/assets/themes/elessi-tail-supply/preview.svg",
  "elessi-chrono-gallery": "/assets/themes/elessi-chrono-gallery/preview.svg",
  "elessi-garage-fit": "/assets/themes/elessi-garage-fit/preview.svg",
  "elessi-sprout-room": "/assets/themes/elessi-sprout-room/preview.svg",
  "nova-mobile": "/images/storefront-previews/nova-mobile.png",
  "pharmacy-demo":
    "https://images.unsplash.com/photo-1584017911766-d451b3d0e843?auto=format&fit=crop&w=1200&q=80",
  pawsome: "/assets/themes/elessi-tail-supply/play-dog.jpg",
  "velvet-glow": "/assets/themes/elessi-glow-routine/flatlay-b.jpg",
  "ink-paper":
    "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=1400&q=80",
  "bloom-studio":
    "https://images.unsplash.com/photo-1468327768560-75b778cbb551?auto=format&fit=crop&w=1400&q=80",
  "iron-forge":
    "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1400&q=80",
  opulence: "/assets/themes/elessi-gem-atelier/jewelry-box-assortment.jpg",
  "turbo-parts": "/assets/themes/elessi-garage-fit/engine-bay.jpg",
  crafted: "/assets/themes/aura-chic/artisan.png",
  "fresh-cart": "/assets/themes/elessi-harvest-fold/hero-market.jpg",
  "tech-forge-academy": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "ai-nexus-institute": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "cyber-shield-academy": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "code-camp-junior": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "frontend-craft-studio": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "kwrsat-2026": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  kwrsat: "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "skill-lab": "/assets/themes/pc-hub-eg/workbook-14-air.jpg",
  "academy-little-coders": "/assets/themes/academy-little-coders/preview.png",
  "junior-ai-lab": "/assets/themes/junior-ai-lab/preview.png",
  "academy-stage-3d": "/assets/themes/academy-stage-3d/preview.png",
  "edu-academy-pro": "/assets/themes/academy-stage-3d/preview.png",
  "nile-elegance-eg":
    "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&q=80&w=1600",
  "zen-organic":
    "https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&q=80&w=1400",
  "baladi-market-eg":
    "https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?auto=format&fit=crop&q=80&w=1600&q=80",
  "butcher-shop-eg":
    "https://images.unsplash.com/photo-1603048297172-c92544798d5e?auto=format&fit=crop&w=1600&q=80",
  "soft-graceful":
    "/assets/themes/soft-graceful/preview.png",
  "allure":
    "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&q=80&w=1600",
  "redline-auto":
    "/assets/themes/redline-auto/redline-auto--80_2437ebe3-f884-4c9b-911f-7e65d195688f.png",
  "tpl-117-bazaar-editorial":
    "/assets/themes/tpl-117-bazaar-editorial/preview.png",
  "tpl-118-marsa-department":
    "/assets/themes/tpl-118-marsa-department/preview.png",
  "tpl-119-waha-market":
    "/assets/themes/tpl-119-waha-market/preview.png",
  "tpl-120-plaza-market":
    "/assets/themes/tpl-120-plaza-market/preview.png",
  "tpl-074-flex-store-restaurants":
    "/assets/themes/tpl-074-flex-store-restaurants/preview.png",
  "tpl-080-furn-al-hara":
    "/assets/themes/tpl-080-furn-al-hara/preview.png",
  "tpl-077-conversion-fashion-bakery":
    "/assets/themes/tpl-077-conversion-fashion-bakery/preview.png",
  "tpl-078-lean-astra-bakery":
    "/assets/themes/tpl-078-lean-astra-bakery/preview.png",
  "tpl-079-gulf-luxurious-bakery":
    "/assets/themes/tpl-079-gulf-luxurious-bakery/preview.png",
  "tpl-081-rafiq-sunroom":
    "/assets/themes/tpl-081-rafiq-sunroom/preview.png",
  "tpl-082-miao-playhouse":
    "/assets/themes/tpl-082-miao-playhouse/preview.png",
  "tpl-083-anees-supply":
    "/assets/themes/tpl-083-anees-supply/preview.png",
  "tpl-084-kufuf-care":
    "/assets/themes/tpl-084-kufuf-care/preview.png",
  "tpl-089-nafas-athletic":
    "/assets/themes/tpl-089-nafas-athletic/preview.png",
  "tpl-090-hadid-gym":
    "/assets/themes/tpl-090-hadid-gym/preview.png",
  "tpl-091-midan-sports":
    "/assets/themes/tpl-091-midan-sports/preview.png",
  "tpl-092-khatwa-daily":
    "/assets/themes/tpl-092-khatwa-daily/preview.png",
  "tpl-093-waraq-books":
    "/assets/themes/tpl-093-waraq-books/preview.png",
  "tpl-094-nile-library":
    "/assets/themes/tpl-094-nile-library/preview.png",
  "tpl-095-qalam-stationery":
    "/assets/themes/tpl-095-qalam-stationery/preview.png",
  "tpl-096-raff-home-library":
    "/assets/themes/tpl-096-raff-home-library/preview.png",
  "tpl-097-hadiya-boxes":
    "/assets/themes/tpl-097-hadiya-boxes/preview.png",
  "tpl-098-sanaa-crafts":
    "/assets/themes/tpl-098-sanaa-crafts/preview.png",
  "tpl-099-zeina-gifts":
    "/assets/themes/tpl-099-zeina-gifts/preview.png",
  "tpl-100-box-gifting":
    "/assets/themes/tpl-100-box-gifting/preview.png",
  "tpl-101-shatla-plants":
    "/assets/themes/tpl-101-shatla-plants/preview.png",
  "tpl-102-khadra-nursery":
    "/assets/themes/tpl-102-khadra-nursery/preview.png",
  "tpl-103-waha-plants":
    "/assets/themes/tpl-103-waha-plants/preview.png",
  "tpl-104-aseesa-decor":
    "/assets/themes/tpl-104-aseesa-decor/preview.png",
  "tpl-105-nazra-optical":
    "/assets/themes/tpl-105-nazra-optical/preview.png",
  "tpl-106-adasa-eyewear":
    "/assets/themes/tpl-106-adasa-eyewear/preview.png",
  "tpl-107-bareq-sunglasses":
    "/assets/themes/tpl-107-bareq-sunglasses/preview.png",
  "tpl-108-atar-daily":
    "/assets/themes/tpl-108-atar-daily/preview.png",
};

const RASTER_THEME_PREVIEW_PATTERN =
  /\.(?:avif|gif|jpe?g|png|webp)(?:[?#].*)?$/i;
const VECTOR_THEME_PREVIEW_PATTERN = /\.svg(?:[?#].*)?$/i;
const LOCAL_THEME_PREVIEW_PATTERN = /\/assets\/themes\//i;
const PLACEHOLDER_THEME_PREVIEW_PATTERN = /\/placeholders\//i;
const KNOWN_REMOTE_THEME_PREVIEW_HOSTS = [
  "images.unsplash.com",
  "cdn.shopify.com",
];

const hasTextValue = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const isKnownRemoteThemePreview = (value: string): boolean =>
  KNOWN_REMOTE_THEME_PREVIEW_HOSTS.some((host) => value.includes(host));

const isThemeImageReference = (value: unknown): value is string => {
  if (!hasTextValue(value)) {
    return false;
  }

  const normalized = value.trim();
  return (
    RASTER_THEME_PREVIEW_PATTERN.test(normalized) ||
    VECTOR_THEME_PREVIEW_PATTERN.test(normalized) ||
    isKnownRemoteThemePreview(normalized)
  );
};

const isRasterThemePreviewImage = (value: unknown): value is string => {
  if (!hasTextValue(value)) {
    return false;
  }

  const normalized = value.trim();
  return (
    RASTER_THEME_PREVIEW_PATTERN.test(normalized) ||
    isKnownRemoteThemePreview(normalized)
  );
};

const isVectorThemePreviewImage = (value: unknown): value is string =>
  hasTextValue(value) && VECTOR_THEME_PREVIEW_PATTERN.test(value.trim());

const isPlaceholderThemePreviewImage = (value: unknown): value is string =>
  hasTextValue(value) && PLACEHOLDER_THEME_PREVIEW_PATTERN.test(value.trim());

const isManagedLocalThemePreviewImage = (value: unknown): value is string =>
  hasTextValue(value) && LOCAL_THEME_PREVIEW_PATTERN.test(value.trim());

const appendThemePreviewCandidate = (
  bucket: string[],
  value: unknown,
): void => {
  if (!isThemeImageReference(value)) {
    return;
  }

  const candidate = value.trim();
  if (!bucket.includes(candidate)) {
    bucket.push(candidate);
  }
};

const collectThemePreviewCandidates = (
  value: unknown,
  bucket: string[],
  visited = new Set<unknown>(),
): void => {
  if (Array.isArray(value)) {
    value.forEach((item) =>
      collectThemePreviewCandidates(item, bucket, visited),
    );
    return;
  }

  if (!value || typeof value !== "object" || visited.has(value)) {
    return;
  }

  visited.add(value);

  const record = value as Record<string, unknown>;
  const prioritizedImageKeys = [
    "backgroundImage",
    "panelImage",
    "heroImage",
    "coverImage",
    "imageUrl",
    "image",
    "src",
    "thumbnail",
    "poster",
  ];
  const prioritizedNestedKeys = [
    "slides",
    "collections",
    "cards",
    "items",
    "products",
    "categories",
    "gallery",
    "images",
    "media",
    "banners",
    "tiles",
  ];

  prioritizedImageKeys.forEach((key) =>
    appendThemePreviewCandidate(bucket, record[key]),
  );
  prioritizedNestedKeys.forEach((key) =>
    collectThemePreviewCandidates(record[key], bucket, visited),
  );

  Object.entries(record).forEach(([key, nestedValue]) => {
    if (
      prioritizedImageKeys.includes(key) ||
      prioritizedNestedKeys.includes(key)
    ) {
      return;
    }

    if (typeof nestedValue === "string") {
      appendThemePreviewCandidate(bucket, nestedValue);
      return;
    }

    collectThemePreviewCandidates(nestedValue, bucket, visited);
  });
};

export const resolveStorefrontThemePreviewImage = (
  themeId: string,
  theme?:
    | {
        preview?: { imageUrl?: unknown } | null;
        pages?: Record<string, { sections?: unknown[] } | undefined>;
      }
    | null
    | undefined,
): string | undefined => {
  const curatedPreviewImage: unknown = STOREFRONT_THEME_PREVIEW_IMAGES[themeId];
  const themePreviewImage = theme?.preview?.imageUrl;
  if (isRasterThemePreviewImage(curatedPreviewImage)) {
    return curatedPreviewImage.trim();
  }

  const derivedCandidates: string[] = [];
  if (theme?.pages && typeof theme.pages === "object") {
    Object.values(theme.pages).forEach((page) =>
      collectThemePreviewCandidates(page?.sections, derivedCandidates),
    );
  }

  const derivedRasterImage = derivedCandidates.find((candidate) =>
    isRasterThemePreviewImage(candidate),
  );
  if (derivedRasterImage) {
    return derivedRasterImage.trim();
  }

  if (isRasterThemePreviewImage(themePreviewImage)) {
    return themePreviewImage.trim();
  }

  if (isThemeImageReference(curatedPreviewImage)) {
    return curatedPreviewImage.trim();
  }

  if (isThemeImageReference(themePreviewImage)) {
    return themePreviewImage.trim();
  }

  return undefined;
};

const getThemeSectionCount = (
  theme:
    | { pages?: Record<string, { sections?: unknown[] } | undefined> }
    | null
    | undefined,
  pageKey: string,
): number => {
  const sections = theme?.pages?.[pageKey]?.sections;
  return Array.isArray(sections) ? sections.length : 0;
};

const DEFAULT_STOREFRONT_THEME_CATALOG_CATEGORY: StorefrontThemeCategoryMeta = {
  primary: {
    id: "general",
    label: "عام",
  },
  secondary: {
    id: "general-store",
    label: "متجر عام",
  },
};

const buildStorefrontThemeCatalogItemFromManifest = (
  manifestItem: StorefrontThemeManifestItem,
  currentThemeId = DEFAULT_STOREFRONT_THEME_ID,
): StorefrontThemeCatalogItem => {
  const isCurrentTheme = currentThemeId === manifestItem.id;
  const isDefaultTheme = manifestItem.id === DEFAULT_STOREFRONT_THEME_ID;

  return {
    id: manifestItem.id,
    themeId: manifestItem.id,
    slug: manifestItem.id,
    appId: null,
    name: manifestItem.name,
    description:
      manifestItem.description ||
      STOREFRONT_THEME_DESCRIPTIONS[manifestItem.id] ||
      "Preset رسمي للـ storefront.",
    category:
      manifestItem.categoryMeta ||
      getStorefrontThemeCategoryMeta(manifestItem.id),
    pricingModel: "FREE",
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: "EGP",
    isActive: true,
    isPublic: true,
    isFeatured: isDefaultTheme,
    isDefaultTheme,
    isOwned: isCurrentTheme,
    isCurrentTheme,
    canSelect: isCurrentTheme,
    canActivate: !isCurrentTheme,
    canPurchase: false,
    requiresPurchase: false,
    requiresActivation: !isCurrentTheme,
    trialDays: 0,
    installationId: null,
    installationStatus: isCurrentTheme ? "ACTIVE" : null,
    activePricingModel: isCurrentTheme ? "FREE" : null,
    trialEndsAt: null,
    validUntil: null,
    nextBillingAt: null,
    preview: {
      colors: manifestItem.previewColors || [],
      imageUrl:
        manifestItem.previewImage ||
        STOREFRONT_THEME_PREVIEW_IMAGES[manifestItem.id] ||
        "",
    },
    pageStats: manifestItem.pageStats || {
      homeSections: 0,
      shopSections: 0,
      checkoutSections: 0,
      pdpSections: 0,
      cartSections: 0,
      totalSections: 0,
    },
    usageStats: {
      installations: 0,
      activeInstallations: 0,
      purchases: 0,
      currentCompanies: 0,
      installCount: 0,
    },
    features: {},
  };
};

const buildStorefrontThemePresetCatalogItem = (
  themeId: string,
  currentThemeId = DEFAULT_STOREFRONT_THEME_ID,
): StorefrontThemeCatalogItem | null => {
  const manifestItem = THEMES_MANIFEST_MAP.get(themeId);
  if (manifestItem) {
    return buildStorefrontThemeCatalogItemFromManifest(
      manifestItem,
      currentThemeId,
    );
  }

  if (!STOREFRONT_THEME_PRESETS[themeId]) {
    return null;
  }

  const theme = getStorefrontThemePreset(themeId);

  return {
    id: theme.id,
    themeId: theme.id,
    slug: theme.id,
    appId: null,
    name: theme.name,
    description:
      STOREFRONT_THEME_DESCRIPTIONS[theme.id] ||
      "Preset رسمي للـ storefront.",
    category: getStorefrontThemeCategoryMeta(theme.id),
    pricingModel: "FREE",
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: "EGP",
    isActive: true,
    isPublic: true,
    isFeatured: theme.id === DEFAULT_STOREFRONT_THEME_ID,
    isDefaultTheme: theme.id === DEFAULT_STOREFRONT_THEME_ID,
    isOwned: currentThemeId === theme.id,
    isCurrentTheme: currentThemeId === theme.id,
    canSelect: currentThemeId === theme.id,
    canActivate: currentThemeId !== theme.id,
    canPurchase: false,
    requiresPurchase: false,
    requiresActivation: currentThemeId !== theme.id,
    trialDays: 0,
    installationId: null,
    installationStatus: currentThemeId === theme.id ? "ACTIVE" : null,
    activePricingModel: currentThemeId === theme.id ? "FREE" : null,
    trialEndsAt: null,
    validUntil: null,
    nextBillingAt: null,
    preview: {
      colors: [
        theme?.tokens?.colors?.primary,
        theme?.tokens?.colors?.secondary,
        theme?.tokens?.colors?.accent,
      ].filter(Boolean),
      imageUrl: resolveStorefrontThemePreviewImage(theme.id, theme),
    },
    pageStats: {
      homeSections: getThemeSectionCount(theme, "home"),
      shopSections: getThemeSectionCount(theme, "shop"),
      checkoutSections: getThemeSectionCount(theme, "checkout"),
      pdpSections: getThemeSectionCount(theme, "pdp"),
      cartSections: getThemeSectionCount(theme, "cart"),
      totalSections:
        getThemeSectionCount(theme, "home") +
        getThemeSectionCount(theme, "shop") +
        getThemeSectionCount(theme, "checkout") +
        getThemeSectionCount(theme, "pdp") +
        getThemeSectionCount(theme, "cart"),
    },
    usageStats: {
      installations: 0,
      activeInstallations: 0,
      purchases: 0,
      currentCompanies: 0,
      installCount: 0,
    },
    features: {},
  };
};

const buildUnknownStorefrontThemeCatalogItem = (
  themeId: string,
  currentThemeId = "",
): StorefrontThemeCatalogItem => {
  const resolvedThemeId = themeId || "unknown-theme";
  const isCurrentTheme = currentThemeId === resolvedThemeId;

  return {
    id: resolvedThemeId,
    themeId: resolvedThemeId,
    slug: resolvedThemeId,
    appId: null,
    name: resolvedThemeId,
    description: "قالب متجر غير مسجل محليًا.",
    category: DEFAULT_STOREFRONT_THEME_CATALOG_CATEGORY,
    pricingModel: "FREE",
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: "EGP",
    isActive: true,
    isPublic: true,
    isFeatured: false,
    isDefaultTheme: false,
    isOwned: isCurrentTheme,
    isCurrentTheme,
    canSelect: isCurrentTheme,
    canActivate: !isCurrentTheme,
    canPurchase: false,
    requiresPurchase: false,
    requiresActivation: !isCurrentTheme,
    trialDays: 0,
    installationId: null,
    installationStatus: isCurrentTheme ? "ACTIVE" : null,
    activePricingModel: isCurrentTheme ? "FREE" : null,
    trialEndsAt: null,
    validUntil: null,
    nextBillingAt: null,
    preview: {
      colors: [],
      imageUrl: "",
    },
    pageStats: {
      homeSections: 0,
      shopSections: 0,
      checkoutSections: 0,
      pdpSections: 0,
      cartSections: 0,
      totalSections: 0,
    },
    usageStats: {
      installations: 0,
      activeInstallations: 0,
      purchases: 0,
      currentCompanies: 0,
      installCount: 0,
    },
    features: {},
  };
};

const resolveStorefrontThemeCatalogDefaults = (
  themeId: string,
  currentThemeId = "",
): StorefrontThemeCatalogItem =>
  buildStorefrontThemePresetCatalogItem(themeId, currentThemeId) ||
  buildUnknownStorefrontThemeCatalogItem(themeId, currentThemeId);

export const buildStorefrontThemePresetCatalog = (
  currentThemeId = DEFAULT_STOREFRONT_THEME_ID,
): StorefrontThemeCatalogItem[] => {
  const items: StorefrontThemeCatalogItem[] = [];

  if (THEMES_MANIFEST.length > 0) {
    items.push(
      ...THEMES_MANIFEST.map((manifestItem) =>
        buildStorefrontThemeCatalogItemFromManifest(manifestItem, currentThemeId),
      ),
    );
  }

  // Also include any presets dynamically registered or added to STOREFRONT_THEME_PRESETS
  const existingIds = new Set(items.map((item) => item.id));
  for (const themeId of getStorefrontThemePresetIds()) {
    if (!existingIds.has(themeId)) {
      const item = buildStorefrontThemePresetCatalogItem(
        themeId,
        currentThemeId,
      );
      if (item) {
        items.push(item);
      }
    }
  }

  if (items.length > 0) {
    return items;
  }

  return getStorefrontThemePresetIds()
    .map((themeId) =>
      buildStorefrontThemePresetCatalogItem(themeId, currentThemeId),
    )
    .filter((item): item is StorefrontThemeCatalogItem => Boolean(item));
};

const toSafeNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const normalizeStorefrontThemeCategory = (
  payload: unknown,
  fallback: StorefrontThemeCategoryMeta,
): StorefrontThemeCategoryMeta => {
  if (!isRecord(payload)) {
    return fallback;
  }

  const primary = isRecord(payload["primary"]) ? payload["primary"] : {};
  const secondary = isRecord(payload["secondary"]) ? payload["secondary"] : {};

  return {
    primary: {
      id:
        typeof primary["id"] === "string" && primary["id"].trim()
          ? primary["id"].trim()
          : fallback.primary.id,
      label:
        typeof primary["label"] === "string" && primary["label"].trim()
          ? primary["label"].trim()
          : fallback.primary.label,
    },
    secondary: {
      id:
        typeof secondary["id"] === "string" && secondary["id"].trim()
          ? secondary["id"].trim()
          : fallback.secondary.id,
      label:
        typeof secondary["label"] === "string" && secondary["label"].trim()
          ? secondary["label"].trim()
          : fallback.secondary.label,
    },
  };
};

export const normalizeStorefrontThemeCatalogItem = (
  payload: Partial<StorefrontThemeCatalogItem> & Record<string, unknown>,
  currentThemeId = "",
): StorefrontThemeCatalogItem => {
  const requestedThemeId = String(
    payload.themeId || payload.id || payload.slug || "",
  ).trim();
  const defaults = resolveStorefrontThemeCatalogDefaults(
    requestedThemeId,
    currentThemeId,
  );
  const preview = isRecord(payload.preview) ? payload.preview : null;
  const pageStats = isRecord(payload.pageStats) ? payload.pageStats : null;
  const usageStats = isRecord(payload.usageStats) ? payload.usageStats : null;
  const previewColors = preview?.["colors"];
  const previewImageUrl = preview?.["imageUrl"];
  const themeId = requestedThemeId || defaults.themeId;
  const normalizedPreviewImageUrl = hasTextValue(previewImageUrl)
    ? previewImageUrl.trim()
    : "";
  const shouldUsePresetPreviewImage =
    isRasterThemePreviewImage(defaults.preview.imageUrl) &&
    ((isVectorThemePreviewImage(normalizedPreviewImageUrl) &&
      (isManagedLocalThemePreviewImage(normalizedPreviewImageUrl) ||
        isPlaceholderThemePreviewImage(normalizedPreviewImageUrl))) ||
      (isPlaceholderThemePreviewImage(normalizedPreviewImageUrl) &&
        normalizedPreviewImageUrl !== defaults.preview.imageUrl));

  return {
    ...defaults,
    ...payload,
    id: themeId || defaults.id,
    themeId: themeId || defaults.themeId,
    slug:
      String(payload.slug || themeId || defaults.slug).trim() || defaults.slug,
    name: String(payload.name || defaults.name).trim() || defaults.name,
    description:
      String(payload.description || defaults.description).trim() ||
      defaults.description,
    category: normalizeStorefrontThemeCategory(
      payload.category,
      defaults.category,
    ),
    pricingModel:
      String(payload.pricingModel || defaults.pricingModel).toUpperCase() ===
      "ONE_TIME"
        ? "ONE_TIME"
        : String(
              payload.pricingModel || defaults.pricingModel,
            ).toUpperCase() === "SUBSCRIPTION"
          ? "ONE_TIME"
          : "FREE",
    monthlyPrice: toSafeNumber(payload.monthlyPrice, defaults.monthlyPrice),
    yearlyPrice: toSafeNumber(payload.yearlyPrice, defaults.yearlyPrice),
    currency: String(payload.currency || defaults.currency).trim() || "EGP",
    isActive:
      typeof payload.isActive === "boolean"
        ? payload.isActive
        : defaults.isActive,
    isPublic:
      typeof payload.isPublic === "boolean"
        ? payload.isPublic
        : defaults.isPublic,
    isFeatured:
      typeof payload.isFeatured === "boolean"
        ? payload.isFeatured
        : defaults.isFeatured,
    isDefaultTheme:
      typeof payload.isDefaultTheme === "boolean"
        ? payload.isDefaultTheme
        : defaults.isDefaultTheme || false,
    isOwned:
      typeof payload.isOwned === "boolean" ? payload.isOwned : defaults.isOwned,
    isCurrentTheme:
      typeof payload.isCurrentTheme === "boolean"
        ? payload.isCurrentTheme
        : currentThemeId === themeId,
    canSelect:
      typeof payload.canSelect === "boolean"
        ? payload.canSelect
        : defaults.canSelect,
    canActivate:
      typeof payload.canActivate === "boolean"
        ? payload.canActivate
        : defaults.canActivate,
    canPurchase:
      typeof payload.canPurchase === "boolean"
        ? payload.canPurchase
        : defaults.canPurchase,
    requiresPurchase:
      typeof payload.requiresPurchase === "boolean"
        ? payload.requiresPurchase
        : defaults.requiresPurchase,
    requiresActivation:
      typeof payload.requiresActivation === "boolean"
        ? payload.requiresActivation
        : defaults.requiresActivation,
    trialDays: Math.max(0, toSafeNumber(payload.trialDays, defaults.trialDays)),
    installationId:
      typeof payload.installationId === "string" &&
      payload.installationId.trim()
        ? payload.installationId.trim()
        : defaults.installationId,
    installationStatus:
      typeof payload.installationStatus === "string" &&
      payload.installationStatus.trim()
        ? payload.installationStatus.trim().toUpperCase()
        : defaults.installationStatus,
    activePricingModel:
      String(
        payload.activePricingModel || defaults.activePricingModel,
      ).toUpperCase() === "ONE_TIME"
        ? "ONE_TIME"
        : String(
              payload.activePricingModel || defaults.activePricingModel,
            ).toUpperCase() === "SUBSCRIPTION"
          ? "ONE_TIME"
          : String(
                payload.activePricingModel || defaults.activePricingModel,
              ).toUpperCase() === "FREE"
            ? "FREE"
            : null,
    trialEndsAt:
      typeof payload.trialEndsAt === "string" && payload.trialEndsAt.trim()
        ? payload.trialEndsAt
        : defaults.trialEndsAt,
    validUntil:
      typeof payload.validUntil === "string" && payload.validUntil.trim()
        ? payload.validUntil
        : defaults.validUntil,
    nextBillingAt:
      typeof payload.nextBillingAt === "string" && payload.nextBillingAt.trim()
        ? payload.nextBillingAt
        : defaults.nextBillingAt,
    preview: {
      colors: Array.isArray(previewColors)
        ? previewColors
            .map((value: string) => String(value || "").trim())
            .filter(Boolean)
        : defaults.preview.colors,
      imageUrl: shouldUsePresetPreviewImage
        ? defaults.preview.imageUrl
        : isRasterThemePreviewImage(normalizedPreviewImageUrl)
          ? normalizedPreviewImageUrl
          : normalizedPreviewImageUrl || defaults.preview.imageUrl,
      galleryImages:
        preview && Array.isArray(preview["galleryImages"])
          ? (preview["galleryImages"] as unknown[])
              .filter((img): img is string => typeof img === "string" && Boolean(img.trim()))
              .map((img) => img.trim())
          : [],
    },
    presets: Array.isArray(payload.presets)
      ? (payload.presets as StorefrontThemeStylePreset[])
      : Array.isArray((payload.features as Record<string, unknown> | undefined)?.["presets"])
        ? ((payload.features as Record<string, unknown>)["presets"] as StorefrontThemeStylePreset[])
        : [],
    highlights: Array.isArray(payload.highlights)
      ? (payload.highlights as unknown[])
          .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
      : Array.isArray((payload.features as Record<string, unknown> | undefined)?.["highlights"])
        ? ((payload.features as Record<string, unknown>)["highlights"] as unknown[]).filter(
            (item): item is string => typeof item === "string" && Boolean(item.trim()),
          )
        : [],
    latestReleaseId:
      typeof payload.latestReleaseId === "string" && payload.latestReleaseId.trim()
        ? payload.latestReleaseId.trim()
        : null,
    hasUpdate: payload.hasUpdate === true,
    showcaseUrls: Array.isArray(payload.showcaseUrls)
      ? (payload.showcaseUrls as unknown[])
          .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
      : Array.isArray((payload.features as Record<string, unknown> | undefined)?.["showcaseUrls"])
        ? ((payload.features as Record<string, unknown>)["showcaseUrls"] as unknown[]).filter(
            (item): item is string => typeof item === "string" && Boolean(item.trim()),
          )
        : [],
    pageStats: {
      homeSections: toSafeNumber(
        pageStats?.["homeSections"],
        defaults.pageStats.homeSections,
      ),
      shopSections: toSafeNumber(
        pageStats?.["shopSections"],
        defaults.pageStats.shopSections,
      ),
      checkoutSections: toSafeNumber(
        pageStats?.["checkoutSections"],
        defaults.pageStats.checkoutSections,
      ),
      pdpSections: toSafeNumber(
        pageStats?.["pdpSections"],
        defaults.pageStats.pdpSections,
      ),
      cartSections: toSafeNumber(
        pageStats?.["cartSections"],
        defaults.pageStats.cartSections,
      ),
      totalSections: toSafeNumber(
        pageStats?.["totalSections"],
        defaults.pageStats.totalSections,
      ),
    },
    usageStats: {
      installations: toSafeNumber(
        usageStats?.["installations"],
        defaults.usageStats?.installations || 0,
      ),
      activeInstallations: toSafeNumber(
        usageStats?.["activeInstallations"],
        defaults.usageStats?.activeInstallations || 0,
      ),
      purchases: toSafeNumber(
        usageStats?.["purchases"],
        defaults.usageStats?.purchases || 0,
      ),
      currentCompanies: toSafeNumber(
        usageStats?.["currentCompanies"],
        defaults.usageStats?.currentCompanies || 0,
      ),
      installCount: toSafeNumber(
        usageStats?.["installCount"],
        defaults.usageStats?.installCount || 0,
      ),
    },
    features: isRecord(payload.features)
      ? (payload.features as Record<string, unknown>)
      : defaults.features,
  };
};

export const normalizeStorefrontThemeCatalogItems = (
  payload: Array<Partial<StorefrontThemeCatalogItem> & Record<string, unknown>>,
  currentThemeId = "",
): StorefrontThemeCatalogItem[] =>
  payload.map((item) =>
    normalizeStorefrontThemeCatalogItem(item, currentThemeId),
  );
