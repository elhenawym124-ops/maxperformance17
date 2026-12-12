import React from 'react';
import { STOREFRONT_SECTION_COMPONENT_MAP } from './sectionComponentMap';

// ALL sections are now lazy-loaded for optimal code splitting.
// Previously HeroBanner (99KB), PromoStrip, ShopCommandBar were eager — this
// caused them to ship in every storefront route even when unused (e.g. PDP).
const HeroBanner = React.lazy(() => import('../sections/HeroBanner'));
const WarehouseHeroCascade = React.lazy(() => import('../sections/WarehouseHeroCascade'));
const WarehousePromoMosaic = React.lazy(() => import('../sections/WarehousePromoMosaic'));
const WarehouseValueProps = React.lazy(() => import('../sections/WarehouseValueProps'));
const WarehouseCategoryBento = React.lazy(() => import('../sections/WarehouseCategoryBento'));
const WarehouseNewTVs = React.lazy(() => import('../sections/WarehouseNewTVs'));
const WarehouseFeaturedProduct = React.lazy(() => import('../sections/WarehouseFeaturedProduct'));
const WarehouseTopRated = React.lazy(() => import('../sections/WarehouseTopRated'));
const WarehouseBlogPosts = React.lazy(() => import('../sections/WarehouseBlogPosts'));
const WarehouseOurStores = React.lazy(() => import('../sections/WarehouseOurStores'));
const PharmacyBranches = React.lazy(() => import('../sections/PharmacyBranches'));
const ShofyQuickLinks = React.lazy(() => import('../sections/ShofyQuickLinks'));
const ShofyBanners = React.lazy(() => import('../sections/ShofyBanners'));
const ShofyPosterGrid = React.lazy(() => import('../sections/ShofyPosterGrid'));
const ShofyOffersBanner = React.lazy(() => import('../sections/ShofyOffersBanner'));
const WarehouseSearchedCollections = React.lazy(() => import('../sections/WarehouseSearchedCollections'));
const WarehouseAbout = React.lazy(() => import('../sections/WarehouseAbout'));
const WarehouseStaticTrust = React.lazy(() => import('../sections/WarehouseStaticTrust'));
const WarehouseUrgencyBento = React.lazy(() => import('../sections/WarehouseUrgencyBento'));
const WarehouseProductTabs = React.lazy(() => import('../sections/WarehouseProductTabs'));
const WarehouseCollectionList = React.lazy(() => import('../sections/WarehouseCollectionList'));
const WarehouseBrandsStrip = React.lazy(() => import('../sections/WarehouseBrandsStrip'));
const PromoStrip = React.lazy(() => import('../sections/PromoStrip'));
const HyperHome = React.lazy(() => import('../sections/hyper/HyperHome'));
const AzimuthHome = React.lazy(() => import('../sections/azimuth/AzimuthHome'));
const AzimuthShop = React.lazy(() => import('../sections/azimuth/AzimuthShop'));
const AzimuthProduct = React.lazy(() => import('../sections/azimuth/AzimuthProduct'));
const LayanApp = React.lazy(() => import('../sections/layan/LayanApp'));
const SparkApp = React.lazy(() => import('../sections/spark/SparkApp'));
const RuffHome = React.lazy(() => import('../sections/ruff/RuffHome'));
const RuffCollectionHero = React.lazy(() =>
  import('../sections/ruff/RuffShop').then((module) => ({ default: module.RuffCollectionHero })),
);
const RuffToolbar = React.lazy(() =>
  import('../sections/ruff/RuffShop').then((module) => ({ default: module.RuffShopToolbar })),
);
const RuffProductGrid = React.lazy(() =>
  import('../sections/ruff/RuffShop').then((module) => ({ default: module.RuffShopGrid })),
);
const RuffPdp = React.lazy(() => import('../sections/ruff/RuffPdp'));
const RuffCart = React.lazy(() => import('../sections/ruff/RuffCart'));
const BazaarHome = React.lazy(() => import('../sections/bazaar/BazaarHome'));
const BabyShopHome = React.lazy(() => import('../sections/BabyShopHome'));
const WoodmartElectronicsHome = React.lazy(() =>
  import('../sections/woodmart-electronics/WoodmartElectronicsHome'),
);
const WoodmartElectronicsProductPage = React.lazy(() =>
  import('../sections/woodmart-electronics/WoodmartElectronicsProductPage'),
);
const BabyShopShopHeader = React.lazy(() => import('../sections/babyshop/BabyShopShopHeader'));
const NoorHome = React.lazy(() => import('../sections/noor/NoorHome'));
const LinesHome = React.lazy(() => import('../sections/lines/LinesHome'));
const LinesBeautyHome = React.lazy(() => import('../sections/lines-beauty/LinesBeautyHome'));
const ZidElegantHome = React.lazy(() => import('../sections/zid-elegant/ZidElegantHome'));
const ZidElegantProduct = React.lazy(() => import('../sections/zid-elegant/ZidElegantProduct'));
const ExpanseHome = React.lazy(() => import('../sections/expanse/ExpanseHome'));
const ExpanseProduct = React.lazy(() => import('../sections/expanse/ExpanseProduct'));
const ExpanseShop = React.lazy(() => import('../sections/expanse/ExpanseShop'));
const ExpanseCart = React.lazy(() => import('../sections/expanse/ExpanseCart'));
const LinesProductPage = React.lazy(() => import('../sections/lines/LinesProductPage'));
const LinesBeautyProductPage = React.lazy(() => import('../sections/lines-beauty/LinesBeautyProductPage'));
const MotionHome = React.lazy(() => import('../sections/motion/MotionHome'));
const StreamlineHome = React.lazy(() => import('../sections/streamline/StreamlineHome'));
const StreamlineProductPage = React.lazy(() => import('../sections/streamline/StreamlineProduct'));
const StreamlineShopPage = React.lazy(() => import('../sections/streamline/StreamlineShop'));
const BeyoursHome = React.lazy(() => import('../sections/beyours/BeyoursHome'));
const BeyoursShopPage = React.lazy(() => import('../sections/beyours/BeyoursShop'));
const BeyoursProductPage = React.lazy(() => import('../sections/beyours/BeyoursProduct'));
const BeyoursCartPage = React.lazy(() => import('../sections/beyours/BeyoursCart'));
const BeyoursCheckoutPage = React.lazy(() => import('../sections/beyours/BeyoursCheckout'));
const ChantillyHome = React.lazy(() => import('../sections/chantilly/ChantillyHome'));
const ChantillyShopPage = React.lazy(() => import('../sections/chantilly/ChantillyShop'));
const ChantillyProductPage = React.lazy(() => import('../sections/chantilly/ChantillyProduct'));
const ChantillyCartPage = React.lazy(() => import('../sections/chantilly/ChantillyCart'));
const ChantillyCheckoutPage = React.lazy(() => import('../sections/chantilly/ChantillyCheckout'));
const KadenceHome = React.lazy(() => import('../sections/kadence/KadenceHome'));
const KadenceShopPage = React.lazy(() => import('../sections/kadence/KadenceShop'));
const KadenceProductPage = React.lazy(() => import('../sections/kadence/KadenceProduct'));
const KadenceCheckout = React.lazy(() => import('../sections/kadence/KadenceCheckout'));
const LuxuryFashionHome = React.lazy(() => import('../sections/luxury-fashion/LuxuryFashionHome'));
const LuxuryFashionProductPage = React.lazy(() => import('../sections/luxury-fashion/LuxuryFashionProduct'));
const LuxuryFashionShopPage = React.lazy(() => import('../sections/luxury-fashion/LuxuryFashionShop'));
const OceanwpStoreHome = React.lazy(() => import('../sections/oceanwp-store/OceanwpStoreHome'));
const OceanwpStoreShopPage = React.lazy(() => import('../sections/oceanwp-store/OceanwpStoreShop'));
const OceanwpStoreProductPage = React.lazy(() => import('../sections/oceanwp-store/OceanwpStoreProduct'));
const OceanwpStoreCartPage = React.lazy(() => import('../sections/oceanwp-store/OceanwpStoreCart'));
const OceanwpStoreCheckoutPage = React.lazy(() => import('../sections/oceanwp-store/OceanwpStoreCheckout'));
const GarderobeHome = React.lazy(() => import('../sections/garderobe/GarderobeHome'));
const GarderobeProductPage = React.lazy(() => import('../sections/garderobe/GarderobeProduct'));
const GarderobeShopPage = React.lazy(() => import('../sections/garderobe/GarderobeShop'));
const MotionProductPage = React.lazy(() => import('../sections/motion/MotionProduct'));
const MotionShopPage = React.lazy(() => import('../sections/motion/MotionShop'));
const CraftHome = React.lazy(() => import('../sections/craft/CraftHome'));
const DawnHome = React.lazy(() => import('../sections/dawn/DawnHome'));
const DawnShop = React.lazy(() => import('../sections/dawn/DawnShop'));
const DawnProduct = React.lazy(() => import('../sections/dawn/DawnProduct'));
const DawnRelated = React.lazy(() => import('../sections/dawn/DawnRelated'));
const FlorilHome = React.lazy(() => import('../sections/floril/FlorilHome'));
const FlorilShop = React.lazy(() => import('../sections/floril/FlorilShop'));
const FlorilProduct = React.lazy(() => import('../sections/floril/FlorilProduct'));
const LayaliHome = React.lazy(() => import('../sections/layali/LayaliHome'));
const LayaliProductPage = React.lazy(() => import('../sections/layali/LayaliProductPage'));
const ShopCommandBar = React.lazy(() => import('../sections/ShopCommandBar'));
const ProductGrid = React.lazy(() => import('../sections/ProductGrid'));
const Newsletter = React.lazy(() => import('../sections/Newsletter'));
const LookbookShowcase = React.lazy(() => import('../sections/LookbookShowcase'));
const FeaturedCollections = React.lazy(() => import('../sections/FeaturedCollections'));
const FiltersSidebar = React.lazy(() => import('../sections/FiltersSidebar'));
const ShopPromoRail = React.lazy(() => import('../sections/ShopPromoRail'));
const ProductGallery = React.lazy(() => import('../sections/ProductGallery'));
const ProductInfo = React.lazy(() => import('../sections/ProductInfo'));
const QuantityOffersSection = React.lazy(() => import('../sections/QuantityOffersSection'));
const ConversionStack = React.lazy(() => import('../sections/ConversionStack'));
const SizeGuide = React.lazy(() => import('../sections/SizeGuide'));
const BoughtTogetherSection = React.lazy(() => import('../sections/BoughtTogetherSection'));
const RelatedProducts = React.lazy(() => import('../sections/RelatedProducts'));
const ReviewsSection = React.lazy(() => import('../sections/ReviewsSection'));
const CartItems = React.lazy(() => import('../sections/CartItems'));
const OrderSummary = React.lazy(() => import('../sections/OrderSummary'));
const CheckoutForm = React.lazy(() => import('../sections/CheckoutForm'));
const PaymentSection = React.lazy(() => import('../sections/PaymentSection'));
const PdpCheckout = React.lazy(() => import('../sections/PdpCheckout'));
const HeroWithSidebar = React.lazy(() => import('../sections/HeroWithSidebar'));
const GlassmorphicGrid = React.lazy(() => import('../sections/GlassmorphicGrid'));
const StoryParallax = React.lazy(() => import('../sections/StoryParallax'));
const OrderConfirmation = React.lazy(() => import('../sections/OrderConfirmation'));
const ServicesGrid = React.lazy(() => import('../sections/ServicesGrid'));
const FeaturesBar = React.lazy(() => import('../sections/FeaturesBar'));
const MemberRegistration = React.lazy(() => import('../sections/MemberRegistration'));
const ShoppingIntents = React.lazy(() => import('../sections/ShoppingIntents'));
const OfferBento = React.lazy(() => import('../sections/OfferBento'));
const InfoContentSection = React.lazy(() => import('../sections/InfoContentSection'));
const ContactFormSection = React.lazy(() => import('../sections/ContactFormSection'));
const CookieConsentSection = React.lazy(() => import('../sections/CookieConsentSection'));
const PrivacyPolicySection = React.lazy(() => import('../compliance/PrivacyPolicySection'));
const TermsSection = React.lazy(() => import('../compliance/TermsSection'));
const MarketingConsentSection = React.lazy(() => import('../sections/MarketingConsentSection'));
const JournalStrip = React.lazy(() => import('../sections/JournalStrip'));
const RecentlyViewed = React.lazy(() => import('../sections/RecentlyViewed'));
const MarketplaceMagazine = React.lazy(() => import('../sections/MarketplaceMagazine'));
const ShoeFitFinder = React.lazy(() => import('../sections/ShoeFitFinder'));
const TikTokFeedSection = React.lazy(() => import('../sections/TikTokFeedSection'));
const AffiliateDisclosure = React.lazy(() => import('../sections/AffiliateDisclosure'));
const AffiliateTopPicks = React.lazy(() => import('../sections/AffiliateTopPicks'));
const ArticleGrid = React.lazy(() => import('../sections/ArticleGrid'));
const AffiliateQuiz = React.lazy(() => import('../sections/AffiliateQuiz'));
const AffiliateFaq = React.lazy(() => import('../sections/AffiliateFaq'));
const AffiliateToc = React.lazy(() => import('../sections/AffiliateToc'));
const AffiliateProTip = React.lazy(() => import('../sections/AffiliateProTip'));
const AffiliateSources = React.lazy(() => import('../sections/AffiliateSources'));
const AffiliateBreadcrumbs = React.lazy(() => import('../sections/AffiliateBreadcrumbs'));
const AffiliateArticleSeo = React.lazy(() => import('../sections/AffiliateArticleSeo'));
const ImageHotspot = React.lazy(() => import('../sections/ImageHotspot'));
const BeforeAfterSlider = React.lazy(() => import('../sections/BeforeAfterSlider'));
const CarModelMatcher = React.lazy(() => import('../sections/CarModelMatcher'));
const AutomotiveBento = React.lazy(() => import('../sections/AutomotiveBento'));
const CombinedListing = React.lazy(() => import('../sections/CombinedListing'));
const HoverCards = React.lazy(() => import('../sections/HoverCards'));
const CountdownSection = React.lazy(() => import('../sections/Countdown'));
const CollectionTab = React.lazy(() => import('../sections/CollectionTab'));
const BackgroundVideo = React.lazy(() => import('../sections/BackgroundVideo'));
const ScrollingCards = React.lazy(() => import('../sections/ScrollingCards'));
const SocialGallery = React.lazy(() => import('../sections/SocialGallery'));
const RichText = React.lazy(() => import('../sections/RichText'));
const FeaturedProduct = React.lazy(() => import('../sections/FeaturedProduct'));
const ReviewsCircle = React.lazy(() => import('../sections/Reviews'));
const ShopTheLook = React.lazy(() => import('../sections/ShopTheLook'));
const LookMosaic = React.lazy(() => import('../sections/LookMosaic'));
const LookPlanner = React.lazy(() => import('../sections/LookPlanner'));
const LookProgress = React.lazy(() => import('../sections/LookProgress'));
const Dental3DShowcase = React.lazy(() => import('../sections/Dental3DShowcase'));
const DentalSampleKit = React.lazy(() => import('../sections/DentalSampleKit'));
const AcademyInteractiveLab = React.lazy(() => import('../sections/AcademyInteractiveLab'));
const AcademyStoryStage = React.lazy(() => import('../sections/AcademyStoryStage'));

// Independent element primitives (Ticket 5C)
const HeadingElement = React.lazy(() => import('../sections/elements/HeadingElement'));
const TextElement = React.lazy(() => import('../sections/elements/TextElement'));
const ImageElement = React.lazy(() => import('../sections/elements/ImageElement'));
const ButtonElement = React.lazy(() => import('../sections/elements/ButtonElement'));
const IconElement = React.lazy(() => import('../sections/elements/IconElement'));
const DividerElement = React.lazy(() => import('../sections/elements/DividerElement'));
const SpacerElement = React.lazy(() => import('../sections/elements/SpacerElement'));
const VideoElement = React.lazy(() => import('../sections/elements/VideoElement'));
const MarqueeElement = React.lazy(() => import('../sections/elements/MarqueeElement'));
const LottieElement = React.lazy(() => import('../sections/elements/LottieElement'));

// Egypt Integrations Elements (Ticket EG-1)
const WhatsAppCtaElement = React.lazy(() => import('../sections/elements/WhatsAppCtaElement'));
const PaymentMethodsElement = React.lazy(() => import('../sections/elements/PaymentMethodsElement'));
const ShippingPartnersElement = React.lazy(() => import('../sections/elements/ShippingPartnersElement'));
const CodBadgeElement = React.lazy(() => import('../sections/elements/CodBadgeElement'));

// Commerce & Product Elements (Ticket COMM-1)
const ProductPriceElement = React.lazy(() => import('../sections/elements/ProductPriceElement'));
const ProductRatingElement = React.lazy(() => import('../sections/elements/ProductRatingElement'));
const ProductStockElement = React.lazy(() => import('../sections/elements/ProductStockElement'));
const AddToCartElement = React.lazy(() => import('../sections/elements/AddToCartElement'));
const ProductOptionsElement = React.lazy(() => import('../sections/elements/ProductOptionsElement'));
const WishlistElement = React.lazy(() => import('../sections/elements/WishlistElement'));
const CompareElement = React.lazy(() => import('../sections/elements/CompareElement'));

// Cart & Checkout Elements (Ticket CHECKOUT-1)
const CartItemsElement = React.lazy(() => import('../sections/elements/CartItemsElement'));
const CartTotalsElement = React.lazy(() => import('../sections/elements/CartTotalsElement'));
const CheckoutButtonElement = React.lazy(() => import('../sections/elements/CheckoutButtonElement'));
const CouponElement = React.lazy(() => import('../sections/elements/CouponElement'));

// Loop Section (Ticket LOOP-1)
const StorefrontLoopSection = React.lazy(() => import('../sections/StorefrontLoopSection'));
const DeclarativeBlockSection = React.lazy(() => import('../sections/DeclarativeBlockSection'));

// Container pass-through element for tree composition
const ContainerElement: React.FC<{ children?: React.ReactNode; className?: string; style?: React.CSSProperties }> = ({
  children,
  className,
  style,
  ...props
}) => React.createElement('div', { className, style, ...props }, children);

const PlaceholderSection: React.FC<{ section?: any; settings?: any }> = ({ section, settings }) =>
  React.createElement(
    "div",
    {
      "data-testid": "deleted-component-placeholder",
      className:
        "p-4 border-2 border-dashed border-amber-400 bg-amber-50/80 rounded-lg text-center m-2 text-amber-900",
    },
    React.createElement(
      "div",
      { className: "font-bold text-sm" },
      section?.label || settings?.title || "مكوّن محذوف"
    ),
    React.createElement(
      "div",
      { className: "text-xs text-amber-700 mt-1" },
      settings?.content || "تم حذف المكوّن الأصلي المرتبط بهذه النسخة"
    )
  );

const baseComponentRegistry: Record<
  string,
  React.ComponentType<any>
> = {
  'promo-strip': PromoStrip,
  'hero-banner': HeroBanner,
  'warehouse-hero-cascade': WarehouseHeroCascade,
  'warehouse-promo-mosaic': WarehousePromoMosaic,
  'warehouse-value-props': WarehouseValueProps,
  'warehouse-category-bento': WarehouseCategoryBento,
  'warehouse-new-tvs': WarehouseNewTVs,
  'warehouse-featured-product': WarehouseFeaturedProduct,
  'warehouse-top-rated': WarehouseTopRated,
  'warehouse-blog-posts': WarehouseBlogPosts,
  'warehouse-our-stores': WarehouseOurStores,
  'pharmacy-branches': PharmacyBranches,
  'shofy-quick-links': ShofyQuickLinks,
  'shofy-banners': ShofyBanners,
  'shofy-poster-grid': ShofyPosterGrid,
  'shofy-offers-banner': ShofyOffersBanner,
  'warehouse-searched-collections': WarehouseSearchedCollections,
  'warehouse-about': WarehouseAbout,
  'warehouse-static-trust': WarehouseStaticTrust,
  'warehouse-urgency-bento': WarehouseUrgencyBento,
  'warehouse-product-tabs': WarehouseProductTabs,
  'warehouse-collection-list': WarehouseCollectionList,
  'warehouse-brands-strip': WarehouseBrandsStrip,
  'featured-collections': FeaturedCollections,
  'featured-products': ProductGrid,
  'lookbook-showcase': LookbookShowcase,
  'newsletter': Newsletter,
  'hero-sidebar': HeroWithSidebar,
  'tech-grid': GlassmorphicGrid,
  'story-parallax': StoryParallax,
  'product-grid': ProductGrid,
  'filters-sidebar': FiltersSidebar,
  'shop-command-bar': ShopCommandBar,
  'shop-promo-rail': ShopPromoRail,
  'product-gallery': ProductGallery,
  'product-info': ProductInfo,
  'quantity-offers': QuantityOffersSection,
  'conversion-stack': ConversionStack,
  'size-guide': SizeGuide,
  'bought-together': BoughtTogetherSection,
  'related-products': RelatedProducts,
  reviews: ReviewsSection,
  'cart-items': CartItems,
  'order-summary': OrderSummary,
  'checkout-form': CheckoutForm,
  payment: PaymentSection,
  'pdp-checkout': PdpCheckout,
  'order-confirmation': OrderConfirmation,
  'services-grid': ServicesGrid,
  'features-bar': FeaturesBar,
  'shopping-intents': ShoppingIntents,
  'offer-bento': OfferBento,
  'shoe-fit-finder': ShoeFitFinder,
  'journal-strip': JournalStrip,
  'recently-viewed': RecentlyViewed,
  'marketplace-magazine': MarketplaceMagazine,
  'info-content': InfoContentSection,
  'contact-form': ContactFormSection,
  'cookie-consent': CookieConsentSection,
  'privacy-policy': PrivacyPolicySection,
  'terms-of-use': TermsSection,
  'marketing-consent': MarketingConsentSection,
  'member-registration': MemberRegistration,
  'tiktok-feed': TikTokFeedSection,
  'affiliate-disclosure': AffiliateDisclosure,
  'affiliate-top-picks': AffiliateTopPicks,
  'article-grid': ArticleGrid,
  'affiliate-quiz': AffiliateQuiz,
  'affiliate-faq': AffiliateFaq,
  'affiliate-toc': AffiliateToc,
  'affiliate-pro-tip': AffiliateProTip,
  'affiliate-sources': AffiliateSources,
  'affiliate-breadcrumbs': AffiliateBreadcrumbs,
  'affiliate-article-seo': AffiliateArticleSeo,
  'image-hotspot': ImageHotspot,
  'before-after': BeforeAfterSlider,
  'car-model-matcher': CarModelMatcher,
  'automotive-bento': AutomotiveBento,
  'combined-listing': CombinedListing,
  'hover-cards': HoverCards,
  countdown: CountdownSection,
  'collection-tab': CollectionTab,
  'background-video': BackgroundVideo,
  'scrolling-cards': ScrollingCards,
  'social-gallery': SocialGallery,
  richtext: RichText,
  'featured-product': FeaturedProduct,
  'review-circle': ReviewsCircle,
  'shop-the-look': ShopTheLook,
  'look-mosaic': LookMosaic,
  'look-planner': LookPlanner,
  'look-progress': LookProgress,
  'dental-3d-showcase': Dental3DShowcase,
  'dental-sample-kit': DentalSampleKit,
  'academy-interactive-lab': AcademyInteractiveLab,
  'academy-story-stage': AcademyStoryStage,
  'hyper-home': HyperHome,
'azimuth-home': AzimuthHome,
'azimuth-shop': AzimuthShop,
'azimuth-product': AzimuthProduct,
'layan-app': LayanApp,
'spark-app': SparkApp,
  'ruff-home': RuffHome,
  'ruff-collection-hero': RuffCollectionHero,
  'ruff-toolbar': RuffToolbar,
  'ruff-product-grid': RuffProductGrid,
  'ruff-pdp': RuffPdp,
  'ruff-cart': RuffCart,
  'bazaar-home': BazaarHome,
  'baby-shop-home': BabyShopHome,
  'woodmart-electronics-home': WoodmartElectronicsHome,
  'woodmart-electronics-product': WoodmartElectronicsProductPage,
  'baby-shop-shop-header': BabyShopShopHeader,
  'noor-home': NoorHome,
  'lines-home': LinesHome,
  'lines-beauty-home': LinesBeautyHome,
  'zid-elegant-home': ZidElegantHome,
  'zid-elegant-product': ZidElegantProduct,
  'expanse-home': ExpanseHome,
  'expanse-product': ExpanseProduct,
  'expanse-shop': ExpanseShop,
  'expanse-cart': ExpanseCart,
  'craft-home': CraftHome,
  'dawn-home': DawnHome,
  'dawn-shop': DawnShop,
  'dawn-product': DawnProduct,
  'dawn-related': DawnRelated,
  'lines-product': LinesProductPage,
  'lines-beauty-product': LinesBeautyProductPage,
  'motion-home': MotionHome,
  'motion-product': MotionProductPage,
  'motion-shop': MotionShopPage,
  'streamline-home': StreamlineHome,
  'streamline-product': StreamlineProductPage,
  'streamline-shop': StreamlineShopPage,
  'beyours-home': BeyoursHome,
  'beyours-shop': BeyoursShopPage,
  'beyours-product': BeyoursProductPage,
  'beyours-cart': BeyoursCartPage,
  'beyours-checkout': BeyoursCheckoutPage,
  'chantilly-home': ChantillyHome,
  'chantilly-shop': ChantillyShopPage,
  'chantilly-product': ChantillyProductPage,
  'chantilly-cart': ChantillyCartPage,
  'chantilly-checkout': ChantillyCheckoutPage,
  'kadence-home': KadenceHome,
  'kadence-shop': KadenceShopPage,
  'kadence-product': KadenceProductPage,
  'kadence-checkout': KadenceCheckout,
  'luxury-fashion-home': LuxuryFashionHome,
  'luxury-fashion-product': LuxuryFashionProductPage,
  'luxury-fashion-shop': LuxuryFashionShopPage,
  'oceanwp-store-home': OceanwpStoreHome,
  'oceanwp-store-shop': OceanwpStoreShopPage,
  'oceanwp-store-product': OceanwpStoreProductPage,
  'oceanwp-store-cart': OceanwpStoreCartPage,
  'oceanwp-store-checkout': OceanwpStoreCheckoutPage,
  'garderobe-home': GarderobeHome,
  'garderobe-product': GarderobeProductPage,
  'garderobe-shop': GarderobeShopPage,
  'floril-home': FlorilHome,
  'floril-shop': FlorilShop,
  'floril-product': FlorilProduct,
  'layali-home': LayaliHome,
  'layali-product': LayaliProductPage,

  // Independent element primitives
  heading: HeadingElement,
  text: TextElement,
  image: ImageElement,
  button: ButtonElement,
  icon: IconElement,
  divider: DividerElement,
  spacer: SpacerElement,
  video: VideoElement,
  marquee: MarqueeElement,
  lottie: LottieElement,

  // Egypt Integrations Elements (Ticket EG-1)
  'whatsapp-cta': WhatsAppCtaElement,
  'payment-methods': PaymentMethodsElement,
  'shipping-partners': ShippingPartnersElement,
  'cod-badge': CodBadgeElement,

  // Commerce & Product Elements (Ticket COMM-1)
  'product-price': ProductPriceElement,
  'product-rating': ProductRatingElement,
  'product-stock': ProductStockElement,
  'add-to-cart': AddToCartElement,
  'product-options': ProductOptionsElement,
  wishlist: WishlistElement,
  compare: CompareElement,

  // Cart & Checkout Elements (Ticket CHECKOUT-1)
  'cart-items-element': CartItemsElement,
  'cart-totals': CartTotalsElement,
  'checkout-button': CheckoutButtonElement,
  coupon: CouponElement,
  'cart-coupon': CouponElement,

  // Global Component Fallback & Placeholder (Ticket GLOBAL-1)
  placeholder: PlaceholderSection,
  componentInstance: PlaceholderSection,

  // Loop Section (Ticket LOOP-1)
  loop: StorefrontLoopSection,
  'declarative-block': DeclarativeBlockSection,

  // Container element (Tree composition)
  container: ContainerElement,
};

/**
 * Central registry mapping JSON section IDs to React components.
 * The PageComposer reads `theme.pages.<pageType>.sections` array and
 * resolves each string key through this map.
 */
export const ComponentRegistry: Record<
  string,
  React.ComponentType<any>
> = Object.entries(STOREFRONT_SECTION_COMPONENT_MAP).reduce(
  (registry, [sectionId, componentName]) => {
    const sectionComponent = baseComponentRegistry[componentName];
    if (sectionComponent) {
      registry[sectionId] = sectionComponent;
    }
    return registry;
  },
  { ...baseComponentRegistry },
);
