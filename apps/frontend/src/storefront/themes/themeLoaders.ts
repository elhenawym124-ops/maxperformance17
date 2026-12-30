import type { StorefrontTheme } from "../types/theme.types";
import { getStorefrontThemePreset, DEFAULT_STOREFRONT_THEME_ID, resolveStorefrontThemeId, STOREFRONT_THEME_PRESETS } from "./index";

export type ThemeLoaderFn = () => Promise<{ default: unknown }>;

export const DYNAMIC_THEME_REGISTRY: Record<string, ThemeLoaderFn> = {
  "tpl-009-modular-catalog-kids-fashion": () => import("./tpl-009-modular-catalog-kids-fashion.json"),
  "tpl-010-multi-department-kids-fashion": () => import("./tpl-010-multi-department-kids-fashion.json"),
  "tpl-011-local-market-kids-fashion": () => import("./tpl-011-local-market-kids-fashion.json"),
  "tpl-012-original-kids-fashion": () => import("./tpl-012-original-kids-fashion.json"),
  "mono-jewel-atelier": () => import("./mono-jewel-atelier.json"),
  "modest-wear-lumiere": () => import("./modest-wear-lumiere.json"),
  "modest-wear-bazaar": () => import("./modest-wear-bazaar.json"),
  "modest-wear-noor": () => import("./modest-wear-noor.json"),
  "modest-wear-maison": () => import("./modest-wear-maison.json"),
  "shoes-lumiere": () => import("./shoes-lumiere.json"),
  "shoes-bazaar": () => import("./shoes-bazaar.json"),
  "shoes-noor": () => import("./shoes-noor.json"),
  "shoes-maison": () => import("./shoes-maison.json"),
  "bags-lumiere": () => import("./bags-lumiere.json"),
  "bags-bazaar": () => import("./bags-bazaar.json"),
  "bags-noor": () => import("./bags-noor.json"),
  "bags-maison": () => import("./bags-maison.json"),
  "kids-fashion-lumiere": () => import("./kids-fashion-lumiere.json"),
  "kids-fashion-bazaar": () => import("./kids-fashion-bazaar.json"),
  "kids-fashion-noor": () => import("./kids-fashion-noor.json"),
  "kids-fashion-maison": () => import("./kids-fashion-maison.json"),
  "menswear-lumiere": () => import("./menswear-lumiere.json"),
  "menswear-bazaar": () => import("./menswear-bazaar.json"),
  "menswear-noor": () => import("./menswear-noor.json"),
  "menswear-maison": () => import("./menswear-maison.json"),
  "women-fashion-lumiere": () => import("./women-fashion-lumiere.json"),
  "women-fashion-bazaar": () => import("./women-fashion-bazaar.json"),
  "women-fashion-noor": () => import("./women-fashion-noor.json"),
  "women-fashion-maison": () => import("./women-fashion-maison.json"),
  "modern-minimal": () => import("./modern-minimal.json"),
  "bold-fashion": () => import("./bold-fashion.json"),
  "elegant-luxe": () => import("./elegant-luxe.json"),
  "vanguard-premium": () => import("./vanguard-premium.json"),
  "atelier-nova": () => import("./atelier-nova.json"),
  "aura-chic": () => import("./aura-chic.json"),
  "solea-femme": () => import("./solea-femme.json"),
  "zen-organic": () => import("./zen-organic.json"),
  "fakhama-elite": () => import("./fakhama-elite.json"),
  "mystic-desert": () => import("./mystic-desert.json"),
  "airlume-ai": () => import("./airlume-ai.json"),
  "shop-orbit": () => import("./shop-orbit.json"),
  "district-market": () => import("./district-market.json"),
  "menswear-prime": () => import("./menswear-prime.json"),
  "cairo-stride": () => import("./cairo-stride.json"),
  "tech-forge-academy": () => import("./tech-forge-academy.json"),
  "ai-nexus-institute": () => import("./ai-nexus-institute.json"),
  "cyber-shield-academy": () => import("./cyber-shield-academy.json"),
  "code-camp-junior": () => import("./code-camp-junior.json"),
  "frontend-craft-studio": () => import("./frontend-craft-studio.json"),
  "kwrsat-2026": () => import("./kwrsat-2026.json"),
  "kwrsat": () => import("./kwrsat.json"),
  "closet-os": () => import("./closet-os.json"),
  "hayah-modest-eg": () => import("./hayah-modest-eg.json"),
  "rihla-resort-eg": () => import("./rihla-resort-eg.json"),
  "layali-edit-eg": () => import("./layali-edit-eg.json"),
  "legacy-default-old": () => import("./legacy-default-old.json"),
  "men-shoes-eg": () => import("./men-shoes-eg.json"),
  "women-fashion-eg": () => import("./women-fashion-eg.json"),
  "look-atelier-eg": () => import("./look-atelier-eg.json"),
  "khemet-luxe-eg": () => import("./khemet-luxe-eg.json"),
  "khemet-luxe-v2": () => import("./khemet-luxe-v2.json"),
  "khemet-general-eg": () => import("./khemet-general-eg.json"),
  "khemet-fashion-eg": () => import("./khemet-fashion-eg.json"),
  "perfume-eg": () => import("./perfume-eg.json"),
  "pc-hub-eg": () => import("./pc-hub-eg.json"),
  "rose-boutique-eg": () => import("./rose-boutique-eg.json"),
  "vela-fashion-eg": () => import("./vela-fashion-eg.json"),
  "fitting-room-studio": () => import("./fitting-room-studio.json"),
  "nile-bistro": () => import("./nile-bistro.json"),
  "nova-mobile": () => import("./nova-mobile.json"),
  "kids-play": () => import("./kids-play.json"),
  "max-care-go": () => import("./max-care-go.json"),
  "butcher-counter-eg": () => import("./butcher-counter-eg.json"),
  "pawsome": () => import("./pawsome.json"),
  "velvet-glow": () => import("./velvet-glow.json"),
  "ink-paper": () => import("./ink-paper.json"),
  "bloom-studio": () => import("./bloom-studio.json"),
  "iron-forge": () => import("./iron-forge.json"),
  "opulence": () => import("./opulence.json"),
  "turbo-parts": () => import("./turbo-parts.json"),
  "crafted": () => import("./crafted.json"),
  "fresh-cart": () => import("./fresh-cart.json"),
  "skill-lab": () => import("./skill-lab.json"),
  "junior-ai-lab": () => import("./junior-ai-lab.json"),
  "academy-little-coders": () => import("./academy-little-coders.json"),
  "academy-stage-3d": () => import("./academy-stage-3d.json"),
  "academy-sketchbook": () => import("./academy-sketchbook.json"),
  "edu-academy-pro": () => import("./edu-academy-pro.json"),
  "cafe-demo": () => import("./cafe-demo.json"),
  "couture-atelier-eg": () => import("./couture-atelier-eg.json"),
  "creative-portfolio": () => import("./creative-portfolio.json"),
  "electronics-demo": () => import("./electronics-demo.json"),
  "fastly-eg": () => import("./fastly-eg.json"),
  "furniture-demo": () => import("./furniture-demo.json"),
  "marketplace-avenue": () => import("./marketplace-avenue.json"),
  "marketplace-avenue-ar": () => import("./marketplace-avenue-ar.json"),
  "craft-demo": () => import("./craft-demo.json"),
  "restaurant-demo": () => import("./restaurant-demo.json"),
  "smart-bazaar": () => import("./smart-bazaar.json"),
  "baladi-market-eg": () => import("./baladi-market-eg.json"),
  "nile-elegance-eg": () => import("./nile-elegance-eg.json"),
  "prime-butcher-luxe": () => import("./prime-butcher-luxe.json"),
  "butcher-shop-eg": () => import("./butcher-shop-eg.json"),
  "mens-grooming-pro": () => import("./mens-grooming-pro.json"),
  "soft-graceful": () => import("./soft-graceful.json"),
  "allure": () => import("./allure.json"),
  "allura": () => import("./allure.json"),
  "anjella-boutique": () => import("./anjella-boutique.json"),
  "dental-lab-elite": () => import("./dental-lab-elite.json"),
  "redline-auto": () => import("./redline-auto.json"),
  // 120-template plan — day 01/30 (أزياء حريمي). Dynamic only: no import in index.ts,
  // so the merchant bundle does not pay for these presets unless the store selects them.
  "tpl-001-bulk-commerce-women-fashion": () => import("./tpl-001-bulk-commerce-women-fashion.json"),
  "tpl-002-marketplace-multi-women-fashion": () => import("./tpl-002-marketplace-multi-women-fashion.json"),
  "tpl-003-local-market-women-fashion": () => import("./tpl-003-local-market-women-fashion.json"),
  "tpl-004-original-women-fashion": () => import("./tpl-004-original-women-fashion.json"),
  "tpl-005-menswear-prestige": () => import("./menswear-lumiere.json"),
  "tpl-006-menswear-astra": () => import("./menswear-bazaar.json"),
  "tpl-007-menswear-easyorders": () => import("./menswear-noor.json"),
  "tpl-008-menswear-original": () => import("./menswear-maison.json"),
  "menswear-bespoke": () => import("./menswear-bespoke.json"),
  "menswear-dapper": () => import("./menswear-dapper.json"),
  "menswear-oxford": () => import("./menswear-oxford.json"),
  "menswear-regent": () => import("./menswear-regent.json"),
  "tpl-025-cinematic-fragrance-perfume": () => import("./tpl-025-cinematic-fragrance-perfume.json"),
  "tpl-123-luxury-fashion": () => import("./tpl-123-luxury-fashion.json"),
  "tpl-124-oceanwp-store": () => import("./tpl-124-oceanwp-store.json"),
  "tpl-125-chantilly-swimwear": () => import("./tpl-125-chantilly-swimwear.json"),
  "tpl-026-paper-fragrance-perfume": () => import("./tpl-026-paper-fragrance-perfume.json"),
  "tpl-027-attar-market-perfume": () => import("./tpl-027-attar-market-perfume.json"),
  "tpl-028-ritual-apothecary-perfume": () => import("./tpl-028-ritual-apothecary-perfume.json"),
  // Batches 013-024, 029-036 (120-template plan)
  "tpl-013-modest-warehouse-atelier": () => import("./tpl-013-modest-warehouse-atelier.json"),
  "tpl-014-modest-porto-editorial": () => import("./tpl-014-modest-porto-editorial.json"),
  "tpl-015-modest-souq-cod": () => import("./tpl-015-modest-souq-cod.json"),
  "tpl-016-modest-veil-story": () => import("./tpl-016-modest-veil-story.json"),
  "tpl-017-shoes-impulse-grid": () => import("./tpl-017-shoes-impulse-grid.json"),
  "tpl-018-shoes-kadence-clean": () => import("./tpl-018-shoes-kadence-clean.json"),
  "tpl-019-shoes-cairo-cod": () => import("./tpl-019-shoes-cairo-cod.json"),
  "tpl-020-shoes-sole-atelier": () => import("./tpl-020-shoes-sole-atelier.json"),
  "tpl-021-bags-motion-rail": () => import("./tpl-021-bags-motion-rail.json"),
  "tpl-022-bags-blocksy-mosaic": () => import("./tpl-022-bags-blocksy-mosaic.json"),
  "tpl-023-bags-souq-bazaar": () => import("./tpl-023-bags-souq-bazaar.json"),
  "tpl-024-bags-maison-story": () => import("./tpl-024-bags-maison-story.json"),
  "tpl-029-beauty-expanse-editorial": () => import("./tpl-029-beauty-expanse-editorial.json"),
  "tpl-030-beauty-neve-light": () => import("./tpl-030-beauty-neve-light.json"),
  "tpl-031-beauty-ritual-cod": () => import("./tpl-031-beauty-ritual-cod.json"),
  "tpl-032-beauty-glow-lab": () => import("./tpl-032-beauty-glow-lab.json"),
  "tpl-033-skincare-derme-editorial": () => import("./tpl-033-skincare-derme-editorial.json"),
  "tpl-034-skincare-pure-neve": () => import("./tpl-034-skincare-pure-neve.json"),
  "tpl-035-skincare-ritual-cod": () => import("./tpl-035-skincare-ritual-cod.json"),
  "tpl-036-skincare-atelier-origin": () => import("./tpl-036-skincare-atelier-origin.json"),
  "tpl-037-bilateral-contrast-electronics": () => import("./tpl-037-bilateral-contrast-electronics.json"),
  "tpl-038-lean-panel-electronics": () => import("./tpl-038-lean-panel-electronics.json"),
  "tpl-039-souq-counter-electronics": () => import("./tpl-039-souq-counter-electronics.json"),
  "tpl-040-circuit-atelier-electronics": () => import("./tpl-040-circuit-atelier-electronics.json"),
  "tpl-041-chroma-drop-mobiles": () => import("./tpl-041-chroma-drop-mobiles.json"),
  "tpl-042-depot-grid-mobiles": () => import("./tpl-042-depot-grid-mobiles.json"),
  "tpl-043-gilded-boutique-mobiles": () => import("./tpl-043-gilded-boutique-mobiles.json"),
  "tpl-044-orbit-motion-mobiles": () => import("./tpl-044-orbit-motion-mobiles.json"),
  "tpl-045-brightstage-gaming": () => import("./tpl-045-brightstage-gaming.json"),
  "tpl-046-forgebox-gaming": () => import("./tpl-046-forgebox-gaming.json"),
  "tpl-047-nocturne-gaming": () => import("./tpl-047-nocturne-gaming.json"),
  "tpl-048-loadout-arena-gaming": () => import("./tpl-048-loadout-arena-gaming.json"),
  "tpl-049-oakline-furniture": () => import("./tpl-049-oakline-furniture.json"),
  "tpl-050-marlin-furniture": () => import("./tpl-050-marlin-furniture.json"),
  "tpl-051-sadou-furniture": () => import("./tpl-051-sadou-furniture.json"),
  "tpl-052-riwaq-furniture": () => import("./tpl-052-riwaq-furniture.json"),
  "tpl-053-haven-housewares": () => import("./tpl-053-haven-housewares.json"),
  "tpl-054-culina-housewares": () => import("./tpl-054-culina-housewares.json"),
  "tpl-055-daralbait-housewares": () => import("./tpl-055-daralbait-housewares.json"),
  "tpl-056-beit-housewares": () => import("./tpl-056-beit-housewares.json"),
  "tpl-057-baqala-grocery": () => import("./tpl-057-baqala-grocery.json"),
  "tpl-058-souq-grocery": () => import("./tpl-058-souq-grocery.json"),
  "tpl-059-khayr-grocery": () => import("./tpl-059-khayr-grocery.json"),
  "tpl-060-makhzan-grocery": () => import("./tpl-060-makhzan-grocery.json"),
  "tpl-061-bustan-produce": () => import("./tpl-061-bustan-produce.json"),
  "tpl-062-khudra-produce": () => import("./tpl-062-khudra-produce.json"),
  "tpl-063-rawda-produce": () => import("./tpl-063-rawda-produce.json"),
  "tpl-064-mazra3a-produce": () => import("./tpl-064-mazra3a-produce.json"),
  "tpl-065-qassab-noir": () => import("./tpl-065-qassab-noir.json"),
  "tpl-066-lahma-fresh": () => import("./tpl-066-lahma-fresh.json"),
  "tpl-067-dahab-meat": () => import("./tpl-067-dahab-meat.json"),
  "tpl-068-baladi-butchery": () => import("./tpl-068-baladi-butchery.json"),
  "tpl-069-noor-pharmacy": () => import("./tpl-069-noor-pharmacy.json"),
  "tpl-069-modular-catalog-pharmacy": () => import("./tpl-069-noor-pharmacy.json"),
  "tpl-070-afia-pharmacy": () => import("./tpl-070-afia-pharmacy.json"),
  "tpl-070-multi-department-pharmacy": () => import("./tpl-070-afia-pharmacy.json"),
  "tpl-071-salama-pharmacy": () => import("./tpl-071-salama-pharmacy.json"),
  "tpl-071-local-market-pharmacy": () => import("./tpl-071-salama-pharmacy.json"),
  "tpl-072-original-pharmacy": () => import("./tpl-072-original-pharmacy.json"),
  "tpl-072-sehaty-pharmacy": () => import("./tpl-072-sehaty-pharmacy.json"),
  "tpl-073-bulk-warehouse-restaurants": () => import("./tpl-073-bulk-warehouse-restaurants.json"),
  "tpl-074-flex-store-restaurants": () => import("./tpl-074-flex-store-restaurants.json"),
  "tpl-074-sabah-cafe": () => import("./tpl-074-sabah-cafe.json"),
  "tpl-075-layali-dining": () => import("./tpl-075-layali-dining.json"),
  "tpl-076-wasla-cloud-kitchen": () => import("./tpl-076-wasla-cloud-kitchen.json"),
  "tpl-077-volt-sports": () => import("./tpl-077-volt-sports.json"),
  "tpl-078-rafiq-pets": () => import("./tpl-078-rafiq-pets.json"),
  "tpl-079-hadiya-gifts": () => import("./tpl-079-hadiya-gifts.json"),
  "tpl-080-furn-al-hara": () => import("./tpl-080-furn-al-hara.json"),
  "tpl-080-original-bakery": () => import("./tpl-080-original-bakery.json"),
  "tpl-077-conversion-fashion-bakery": () => import("./tpl-077-conversion-fashion-bakery.json"),
  "tpl-078-lean-astra-bakery": () => import("./tpl-078-lean-astra-bakery.json"),
  "tpl-079-gulf-luxurious-bakery": () => import("./tpl-079-gulf-luxurious-bakery.json"),
  "tpl-077-furn-al-nour": () => import("./tpl-077-conversion-fashion-bakery.json"),
  "tpl-078-furn-dafy": () => import("./tpl-078-lean-astra-bakery.json"),
  "tpl-079-furn-lulua": () => import("./tpl-079-gulf-luxurious-bakery.json"),
  "tpl-081-rafiq-sunroom": () => import("./tpl-081-rafiq-sunroom.json"),
  "tpl-081-motion-story-pets": () => import("./tpl-081-motion-story-pets.json"),
  "tpl-082-miao-playhouse": () => import("./tpl-082-miao-playhouse.json"),
  "tpl-082-marketplace-multi-pets": () => import("./tpl-082-marketplace-multi-pets.json"),
  "tpl-083-anees-supply": () => import("./tpl-083-anees-supply.json"),
  "tpl-083-gulf-market-pets": () => import("./tpl-083-gulf-market-pets.json"),
  "tpl-084-kufuf-care": () => import("./tpl-084-kufuf-care.json"),
  "tpl-084-original-pets": () => import("./tpl-084-original-pets.json"),
  "tpl-089-nafas-athletic": () => import("./tpl-089-nafas-athletic.json"),
  "tpl-089-image-led-sports": () => import("./tpl-089-image-led-sports.json"),
  "tpl-090-hadid-gym": () => import("./tpl-090-hadid-gym.json"),
  "tpl-090-multi-department-sports": () => import("./tpl-090-multi-department-sports.json"),
  "tpl-091-midan-sports": () => import("./tpl-091-midan-sports.json"),
  "tpl-091-gulf-market-sports": () => import("./tpl-091-gulf-market-sports.json"),
  "tpl-092-khatwa-daily": () => import("./tpl-092-khatwa-daily.json"),
  "tpl-092-original-sports": () => import("./tpl-092-original-sports.json"),
  "tpl-093-waraq-books": () => import("./tpl-093-waraq-books.json"),
  "tpl-093-friendly-craft-stationery": () => import("./tpl-093-friendly-craft-stationery.json"),
  "tpl-094-nile-library": () => import("./tpl-094-nile-library.json"),
  "tpl-094-commercial-grid-stationery": () => import("./tpl-094-commercial-grid-stationery.json"),
  "tpl-095-qalam-stationery": () => import("./tpl-095-qalam-stationery.json"),
  "tpl-095-gulf-market-stationery": () => import("./tpl-095-gulf-market-stationery.json"),
  "tpl-096-raff-home-library": () => import("./tpl-096-raff-home-library.json"),
  "tpl-096-original-stationery": () => import("./tpl-096-original-stationery.json"),
  "tpl-097-hadiya-boxes": () => import("./tpl-097-hadiya-boxes.json"),
  "tpl-097-symmetric-clean-gifts": () => import("./tpl-097-symmetric-clean-gifts.json"),
  "tpl-098-sanaa-crafts": () => import("./tpl-098-sanaa-crafts.json"),
  "tpl-098-fast-blocks-gifts": () => import("./tpl-098-fast-blocks-gifts.json"),
  "tpl-099-zeina-gifts": () => import("./tpl-099-zeina-gifts.json"),
  "tpl-099-gulf-market-gifts": () => import("./tpl-099-gulf-market-gifts.json"),
  "tpl-100-box-gifting": () => import("./tpl-100-box-gifting.json"),
  "tpl-100-original-gifts": () => import("./tpl-100-box-gifting.json"),
  "tpl-101-shatla-plants": () => import("./tpl-101-shatla-plants.json"),
  "tpl-101-bold-color-plants": () => import("./tpl-101-shatla-plants.json"),
  "tpl-102-khadra-nursery": () => import("./tpl-102-khadra-nursery.json"),
  "tpl-102-performance-custom-plants": () => import("./tpl-102-khadra-nursery.json"),
  "tpl-103-waha-plants": () => import("./tpl-103-waha-plants.json"),
  "tpl-103-gulf-market-plants": () => import("./tpl-103-waha-plants.json"),
  "tpl-104-aseesa-decor": () => import("./tpl-104-aseesa-decor.json"),
  "tpl-104-original-plants": () => import("./tpl-104-aseesa-decor.json"),
  "tpl-105-nazra-optical": () => import("./tpl-105-nazra-optical.json"),
  "tpl-105-classic-baseline-eyewear": () => import("./tpl-105-nazra-optical.json"),
  "tpl-106-adasa-eyewear": () => import("./tpl-106-adasa-eyewear.json"),
  "tpl-106-official-woo-eyewear": () => import("./tpl-106-adasa-eyewear.json"),
  "tpl-107-bareq-sunglasses": () => import("./tpl-107-bareq-sunglasses.json"),
  "tpl-107-gulf-market-eyewear": () => import("./tpl-107-bareq-sunglasses.json"),
  "tpl-108-atar-daily": () => import("./tpl-108-atar-daily.json"),
  "tpl-108-original-eyewear": () => import("./tpl-108-atar-daily.json"),
  "tpl-085-nileline-parts": () => import("./tpl-085-nileline-parts.json"),
  "tpl-085-dense-catalog-automotive": () => import("./tpl-085-nileline-parts.json"),
  "tpl-086-flexbay-parts": () => import("./tpl-086-flexbay-parts.json"),
  "tpl-086-fast-versatile-automotive": () => import("./tpl-086-flexbay-parts.json"),
  "tpl-087-souq-auto-market": () => import("./tpl-087-souq-auto-market.json"),
  "tpl-087-gulf-market-automotive": () => import("./tpl-087-souq-auto-market.json"),
  "tpl-088-warsha-auto": () => import("./tpl-088-warsha-auto.json"),
  "tpl-088-original-automotive": () => import("./tpl-088-warsha-auto.json"),
  "tpl-109-horizon-gold-jewelry": () => import("./tpl-109-horizon-gold-jewelry.json"),
  "tpl-109-modern-bento-jewelry": () => import("./tpl-109-horizon-gold-jewelry.json"),
  "tpl-110-neve-jewelry": () => import("./tpl-110-neve-jewelry.json"),
  "tpl-110-mobile-light-jewelry": () => import("./tpl-110-neve-jewelry.json"),
  "tpl-111-souq-jewelry": () => import("./tpl-111-souq-jewelry.json"),
  "tpl-111-gulf-market-jewelry": () => import("./tpl-111-souq-jewelry.json"),
  "tpl-112-atelier-jewelry": () => import("./tpl-112-atelier-jewelry.json"),
  "tpl-112-original-jewelry": () => import("./tpl-112-atelier-jewelry.json"),
  "tpl-113-calm-clean-tools": () => import("./tpl-113-calm-clean-tools.json"),
  "tpl-114-flex-store-tools": () => import("./tpl-114-flex-store-tools.json"),
  "tpl-115-gulf-market-tools": () => import("./tpl-115-gulf-market-tools.json"),
  "tpl-116-original-tools": () => import("./tpl-116-original-tools.json"),
  "tpl-117-bazaar-editorial": () => import("./tpl-117-bazaar-editorial.json"),
  "tpl-117-heritage-craft-general-market": () => import("./tpl-117-bazaar-editorial.json"),
  "tpl-118-marsa-department": () => import("./tpl-118-marsa-department.json"),
  "tpl-118-lean-astra-general-market": () => import("./tpl-118-marsa-department.json"),
  "tpl-119-waha-market": () => import("./tpl-119-waha-market.json"),
  "tpl-119-gulf-market-general-market": () => import("./tpl-119-waha-market.json"),
  "tpl-120-plaza-market": () => import("./tpl-120-plaza-market.json"),
  "tpl-120-original-general-market": () => import("./tpl-120-plaza-market.json"),
  "tpl-121-classic": () => import("./tpl-121-classic.json"),
  "tpl-126-classic-clean": () => import("./tpl-126-classic-clean.json"),
  "tpl-122-layan-beauty": () => import("./tpl-122-layan-beauty.json"),
};

const THEME_CACHE = new Map<string, StorefrontTheme>();

const getDynamicThemeLoader = (id: string): ThemeLoaderFn | undefined =>
  Object.prototype.hasOwnProperty.call(DYNAMIC_THEME_REGISTRY, id)
    ? DYNAMIC_THEME_REGISTRY[id]
    : undefined;

export const loadStorefrontThemeAsync = async (
  themeId: string = DEFAULT_STOREFRONT_THEME_ID,
): Promise<StorefrontTheme> => {
  const trimmedId = typeof themeId === "string" ? themeId.trim() : "";
  const normalizedId = trimmedId || DEFAULT_STOREFRONT_THEME_ID;
  const canonicalId = resolveStorefrontThemeId(normalizedId) || DEFAULT_STOREFRONT_THEME_ID;

  if (THEME_CACHE.has(canonicalId)) {
    return THEME_CACHE.get(canonicalId)!;
  }

  const loader = getDynamicThemeLoader(canonicalId) || getDynamicThemeLoader(normalizedId);
  if (loader) {
    try {
      const mod = await loader();
      const rawTheme = ((mod as any)?.default || mod) as StorefrontTheme;
      if (rawTheme && (rawTheme.tokens || rawTheme.pages)) {
        const presetKey =
          (typeof rawTheme.id === "string" && rawTheme.id.trim()) || canonicalId;
        STOREFRONT_THEME_PRESETS[presetKey] = rawTheme;
        if (canonicalId !== presetKey) {
          STOREFRONT_THEME_PRESETS[canonicalId] = rawTheme;
        }
        THEME_CACHE.set(canonicalId, rawTheme);
        if (normalizedId !== canonicalId) {
          THEME_CACHE.set(normalizedId, rawTheme);
        }
        return rawTheme;
      }
    } catch (err) {
      console.warn(`[ThemeLoader] Dynamic load failed for ${canonicalId}, falling back to preset`, err);
    }
  }

  const resolved = getStorefrontThemePreset(canonicalId);
  THEME_CACHE.set(canonicalId, resolved);
  if (normalizedId !== canonicalId) {
    THEME_CACHE.set(normalizedId, resolved);
  }
  return resolved;
};

export const preloadStorefrontTheme = (themeId: string): void => {
  const normalizedId = typeof themeId === "string" ? themeId.trim() : "";
  if (!normalizedId) {
    return;
  }
  const canonicalId = resolveStorefrontThemeId(normalizedId);
  if (!canonicalId || THEME_CACHE.has(canonicalId) || THEME_CACHE.has(normalizedId)) {
    return;
  }

  const loader = getDynamicThemeLoader(canonicalId) || getDynamicThemeLoader(normalizedId);
  if (loader) {
    void loader().catch(() => {});
  }
};
