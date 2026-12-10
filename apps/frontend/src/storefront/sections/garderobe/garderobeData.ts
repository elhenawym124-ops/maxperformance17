import type { StorefrontLocale } from "../../i18n/types";

export const GARDEROBE_MEDIA = "/assets/themes/tpl-022-bags-blocksy-mosaic/media";

export const gImg = (name: string) => `${GARDEROBE_MEDIA}/img/${name}`;

export const GARDEROBE_HERO_IMAGE = gImg("hero-collection.jpg");
export const GARDEROBE_CEO_IMAGE = gImg("ceo-portrait.jpg");
export const GARDEROBE_NEWSLETTER_IMAGE = gImg("newsletter-bg.jpg");

export interface GarderobePreviewProduct {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  price: number;
  comparePrice?: number;
  category: string;
  categoryAr: string;
  image: string;
  rating: number;
  reviews: number;
  badge?: string;
  description: string;
  descriptionAr: string;
  details: string[];
  detailsAr: string[];
  sizes: string[];
}

const product = (
  id: string,
  slug: string,
  name: string,
  nameAr: string,
  price: number,
  comparePrice: number | undefined,
  category: string,
  categoryAr: string,
  image: string,
  rating: number,
  reviews: number,
  description: string,
  descriptionAr: string,
  details: string[],
  detailsAr: string[],
  sizes: string[],
  badge?: string,
): GarderobePreviewProduct => ({
  id,
  slug,
  name,
  nameAr,
  price,
  comparePrice,
  category,
  categoryAr,
  image: gImg(image),
  rating,
  reviews,
  badge,
  description,
  descriptionAr,
  details,
  detailsAr,
  sizes,
});

export const GARDEROBE_PREVIEW_PRODUCTS: GarderobePreviewProduct[] = [
  product(
    "cap",
    "snapback-cap",
    "Snapback Cap",
    "كاب سناب باك",
    30,
    45,
    "Accessories",
    "إكسسوارات",
    "product-cap.jpg",
    4,
    1,
    "Six-panel construction in brushed cotton twill, with a lightly structured crown, a flat brim and an adjustable snapback closure.",
    "كاب بستة قطع من قماش قطني مفرش، بتاج خفيف الانحناء وحافة مستقيمة وإغلاق سناب باك قابل للتعديل.",
    ["Brushed cotton twill", "Adjustable snapback", "Spot clean only", "One size fits most"],
    ["قطن مفرش", "إغلاق سناب باك قابل للتعديل", "تنظيف موضعي فقط", "مقاس واحد يناسب الأغلب"],
    ["One Size"],
    "SALE",
  ),
  product(
    "sneakers",
    "gray-shoes",
    "Gray Shoes",
    "حذاء رمادي",
    50,
    undefined,
    "Sneakers",
    "سنيكرز",
    "product-sneakers.jpg",
    3,
    18,
    "The quiet everyday sneaker: a clean leather upper, a slim rubber sole and a silhouette that works with everything in the wardrobe.",
    "سنيكرز يومي هادئ: وجه جلد ناعم، نعل مطاطي رفيع، وقَصّة تنسّق مع كل قطع الخزانة.",
    ["Italian leather upper", "Rubber sole", "Cotton laces", "Wipe clean with a soft cloth"],
    ["وجه جلد إيطالي", "نعل مطاطي", "أربطة قطنية", "تنظيف بقطعة قماش ناعمة"],
    ["38", "39", "40", "41", "42", "43", "44", "45"],
  ),
  product(
    "tee",
    "black-t-shirt",
    "Black T-shirt",
    "تي شيرت أسود",
    50,
    80,
    "T-Shirts",
    "تي شيرتات",
    "product-tee.jpg",
    5,
    2,
    "Cut from heavyweight organic cotton and garment-washed for an easy hand feel, this is the black tee that becomes the one you reach for.",
    "مصمم من قطن عضوي ثقيل ومغسول ليصبح ناعمًا من أول لبسة — التي شيرت الأسود الذي ستختاره كل يوم.",
    ["100% organic cotton, 220 gsm", "Relaxed fit with a straight hem", "Cold wash, line dry", "Made in small runs"],
    ["قطن عضوي 100% بوزن 220 جرام", "قَصّة مريحة وحافة مستقيمة", "غسيل بارد وتجفيف على الحبل", "إنتاج بكميات صغيرة"],
    ["XS", "S", "M", "L", "XL"],
    "SALE",
  ),
  product(
    "sunglasses",
    "retro-sunglasses",
    "Retro Sunglasses",
    "نظارة شمسية ريترو",
    55,
    60,
    "Accessories",
    "إكسسوارات",
    "product-sunglasses.jpg",
    4.5,
    21,
    "A modern take on a familiar shape. Lightweight acetate frames, smoke-gradient lenses and a comfortable fit for everyday wear.",
    "لمسة عصرية على شكل كلاسيكي: إطار أسيتات خفيف، عدسات دخانية متدرجة، وراحة طوال اليوم.",
    ["Acetate frame", "UV400 protection", "Smoke-gradient lenses", "Protective case included"],
    ["إطار أسيتات", "حماية UV400", "عدسات دخانية متدرجة", "جراب حماية مضمن"],
    ["One Size"],
    "SALE",
  ),
  product(
    "watch",
    "quartz-watch",
    "Quartz Watch",
    "ساعة كوارتز",
    50,
    80,
    "Accessories",
    "إكسسوارات",
    "product-watch.jpg",
    5,
    16,
    "Classic proportions, honest materials. A brushed steel case, a clean dial and a supple brown leather strap that only gets better with wear.",
    "نِسب كلاسيكية وخامات صادقة: علبة ستيل مفرش، ميناء نظيف، وسوار جلد بني ناعم يزداد جمالًا مع الوقت.",
    ["Japanese quartz movement", "Stainless-steel case, 38 mm", "Genuine leather strap", "Water resistant to 3 ATM"],
    ["حركة كوارتز يابانية", "علبة ستيل 38 مم", "سوار جلد طبيعي", "مقاومة للماء حتى 3 ATM"],
    ["One Size"],
    "SALE",
  ),
  product(
    "kicks",
    "color-sneakers",
    "Color Sneakers",
    "سنيكرز ملون",
    50,
    80,
    "Sneakers",
    "سنيكرز",
    "product-kicks.jpg",
    4.5,
    27,
    "Built for long days and louder outfits. The layered upper mixes pastel panels with a sculpted sole, while the padded collar keeps things comfortable.",
    "مصمم لليوم الطويل والإطلالات الجريئة: وجه متعدد الطبقات بألوان باستيل، نعل منحوت، ورقبة مبطنة للراحة.",
    ["Mixed leather and textile upper", "Rubber cupsole", "Cushioned footbed", "Spot clean only"],
    ["وجه جلد وأقمشة", "نعل مطاطي", "بطانة داخلية مبطنة", "تنظيف موضعي فقط"],
    ["36", "37", "38", "39", "40", "41", "42", "43", "44"],
    "SALE",
  ),
  product(
    "stonewall",
    "stonewall-sneakers",
    "Stonewall Sneakers",
    "سنيكرز ستونوول",
    60,
    70,
    "Sneakers",
    "سنيكرز",
    "product-stonewall.jpg",
    4,
    11,
    "A substantial high-top built for long city days. The tonal upper mixes leather and suede, and the cupsole is made to take a beating.",
    "سنيكرز عالي مبني لساعات المدينة الطويلة: خامات جلد وشمواه بنفس الدرجة، ونعل متين يتحمل الاستخدام.",
    ["Leather and suede upper", "Rubber cupsole", "Padded collar", "Spot clean only"],
    ["وجه جلد وشمواه", "نعل مطاطي", "رقبة مبطنة", "تنظيف موضعي فقط"],
    ["39", "40", "41", "42", "43", "44", "45"],
    "SALE",
  ),
  product(
    "cap-washed",
    "washed-cap",
    "Washed Cap",
    "كاب مغسول",
    25,
    undefined,
    "Accessories",
    "إكسسوارات",
    "product-cap-washed.jpg",
    4,
    12,
    "Six soft panels, a curved brim and an adjustable back strap. The washed cotton gives it a broken-in feel from the first wear.",
    "ست قطع ناعمة، حافة منحنية، وحزام خلفي قابل للتعديل. القطن المغسول يمنحه إحساسًا مريحًا من أول لبسة.",
    ["100% cotton twill", "Adjustable metal clasp", "Hand wash cold", "One size fits most"],
    ["قطن تويل 100%", "إغلاق معدني قابل للتعديل", "غسيل يدوي بارد", "مقاس واحد يناسب الأغلب"],
    ["One Size"],
  ),
  product(
    "bag",
    "elegant-bag",
    "Elegant Bag",
    "حقيبة أنيقة",
    50,
    undefined,
    "Accessories",
    "إكسسوارات",
    "category-accessories.jpg",
    4.5,
    14,
    "Compact but considered: a soft leather body, a polished clasp and just enough room for the essentials. The slim strap sits comfortably on the shoulder.",
    "حقيبة مدمجة بعناية: جسم جلد ناعم، إغلاق لامع، ومساحة تكفي الأساسيات. السوار الرفيع يجلس براحة على الكتف.",
    ["Soft leather outer", "Antique-gold hardware", "Cotton-lined interior", "Protective dust bag included"],
    ["جلد ناعم من الخارج", "إكسسوارات ذهبية عتيقة", "بطانة قطنية", "كيس غبار واقٍ مضمن"],
    ["One Size"],
  ),
];

export const GARDEROBE_CATEGORIES = [
  {
    id: "jackets",
    title: "Jackets",
    titleAr: "جاكيتات",
    count: "461 Articles",
    countAr: "461 قطعة",
    image: gImg("category-jackets.jpg"),
    href: "/shop?category=jackets",
  },
  {
    id: "sweaters",
    title: "Sweaters",
    titleAr: "سويت شيرت",
    count: "289 Articles",
    countAr: "289 قطعة",
    image: gImg("category-sweaters.jpg"),
    href: "/shop?category=sweaters",
  },
  {
    id: "accessories",
    title: "Accessories",
    titleAr: "إكسسوارات",
    count: "345 Articles",
    countAr: "345 قطعة",
    image: gImg("category-accessories.jpg"),
    href: "/shop?category=accessories",
  },
];

export const GARDEROBE_JOURNAL = [
  {
    image: gImg("journal-leather.jpg"),
    title: "The Return of the Leather Jacket",
    titleAr: "عودة الجاكيت الجلدي",
    excerpt: "The one piece that never really leaves — and how to make it feel new again this season.",
    excerptAr: "القطعة التي لا تغيب فعلًا — وكيف تجعلينها تبدو جديدة هذا الموسم.",
    meta: "In Style",
    metaAr: "في الأناقة",
    date: "March 12, 2026",
    dateAr: "12 مارس 2026",
    href: "/shop?category=jackets",
  },
  {
    image: gImg("journal-knitwear.jpg"),
    title: "How to Build a Capsule Knitwear Edit",
    titleAr: "كيف تبني خزانة تريكو متكاملة",
    excerpt: "Three textures, four tones, and the quiet art of layering well from October to March.",
    excerptAr: "ثلاث خامات وأربع درجات لونية وفن التنسيق الهادئ من أكتوبر إلى مارس.",
    meta: "In Trends",
    metaAr: "في الترند",
    date: "February 26, 2026",
    dateAr: "26 فبراير 2026",
    href: "/shop?category=sweaters",
  },
  {
    image: gImg("journal-accessories.jpg"),
    title: "The Accessories That Finish Every Look",
    titleAr: "الإكسسوارات التي تكمل كل إطلالة",
    excerpt: "A framed lens, a slim watch, a well-worn strap — the small decisions that carry the whole outfit.",
    excerptAr: "عدسة مؤطرة، ساعة رفيعة، سوار قديم — قرارات صغيرة تحمل الإطلالة كلها.",
    meta: "In Lifestyle",
    metaAr: "في أسلوب الحياة",
    date: "February 04, 2026",
    dateAr: "4 فبراير 2026",
    href: "/shop?category=accessories",
  },
];

export interface GarderobeCopy {
  announcement: string;
  announcementLink: string;
  nav: Array<{ label: string; to: string }>;
  more: string;
  moreItems: Array<{ label: string; to: string }>;
  search: string;
  searchPlaceholder: string;
  account: string;
  cart: string;
  menu: string;
  close: string;
  heroTitle: string;
  heroText: string;
  heroFeatures: string[];
  heroCta: string;
  trust: Array<{ title: string; text: string }>;
  newEyebrow: string;
  newTitle: string;
  viewAll: string;
  popularEyebrow: string;
  popularTitle: string;
  aboutTitle: string;
  aboutText: string;
  aboutText2: string;
  aboutRole: string;
  journalEyebrow: string;
  journalTitle: string;
  newsletterTitle: string;
  newsletterText: string;
  newsletterPlaceholder: string;
  newsletterButton: string;
  newsletterSuccess: string;
  newsletterError: string;
  saleKicker: string;
  saleTitle: string;
  saleText: string;
  saleCta: string;
  shopTitle: string;
  homeCrumb: string;
  shopCrumb: string;
  filters: string;
  filterByPrice: string;
  minPrice: string;
  maxPrice: string;
  resetFilters: string;
  topRated: string;
  showing: string;
  pieces: string;
  sortBy: string;
  sortFeatured: string;
  sortPriceAsc: string;
  sortPriceDesc: string;
  sortNameAsc: string;
  allPieces: string;
  noProducts: string;
  pdpHome: string;
  pdpShop: string;
  pdpDescription: string;
  pdpReviews: string;
  pdpRelated: string;
  pdpAddToCart: string;
  pdpQuantity: string;
  pdpSize: string;
  pdpColor: string;
  pdpCategory: string;
  pdpInStock: string;
  pdpFreeDelivery: string;
  pdpSecurePayment: string;
  pdpReturns: string;
  pdpDetails: string;
  pdpShipping: string;
  pdpShippingText: string;
  pdpReturnsText: string;
  pdpNeedHelp: string;
  pdpViewAll: string;
  footerAbout: string;
  footerAccount: string;
  footerShipping: string;
  footerContact: string;
  footerAccountLinks: Array<{ label: string; to: string }>;
  footerShippingLinks: Array<{ label: string; to: string }>;
  footerPhone: string;
  footerFax: string;
  footerAddress: string;
  copyright: string;
  cartTitle: string;
  cartEmpty: string;
  cartContinue: string;
  cartSubtotal: string;
  cartCheckout: string;
  checkoutTitle: string;
  checkoutSubtitle: string;
  checkoutName: string;
  checkoutPhone: string;
  checkoutAddress: string;
  checkoutCity: string;
  checkoutNotes: string;
  checkoutPlaceOrder: string;
  checkoutCod: string;
  checkoutSummary: string;
  loading: string;
}

const en: GarderobeCopy = {
  announcement: "Don't miss our holiday offer — up to 50% OFF!",
  announcementLink: "Shop the sale",
  nav: [
    { label: "Home", to: "/" },
    { label: "Products", to: "/shop" },
    { label: "Services", to: "/contact" },
    { label: "More", to: "/shop" },
  ],
  more: "More",
  moreItems: [
    { label: "About Us", to: "/contact" },
    { label: "News", to: "/shop?sort=new" },
    { label: "Contact", to: "/contact" },
  ],
  search: "Search",
  searchPlaceholder: "Search for a piece…",
  account: "Account",
  cart: "Cart",
  menu: "Menu",
  close: "Close",
  heroTitle: "Brand New Collection",
  heroText:
    "A considered edit of elevated essentials. Soft knits, sharp tailoring and everyday accessories — made to be worn on repeat.",
  heroFeatures: ["Top Brands", "High Quality", "Free Delivery"],
  heroCta: "Explore Shop",
  trust: [
    { title: "Secure Payment", text: "100% secure payment" },
    { title: "30 Days Return", text: "If goods have problems" },
    { title: "24/7 Support", text: "Dedicated support" },
    { title: "Free Delivery", text: "For all orders over 1,500 EGP" },
  ],
  newEyebrow: "Check out latest products",
  newTitle: "New Arrivals",
  viewAll: "View All",
  popularEyebrow: "Check out popular products",
  popularTitle: "Popular Products",
  aboutTitle: "New Cloth Technologies",
  aboutText:
    "We believe a wardrobe should feel personal — fewer, better pieces, chosen with care. Every collection starts with the fabric: natural fibres, honest construction and a palette that works season after season.",
  aboutText2: "Designed in small runs, made to last, and meant to be lived in.",
  aboutRole: "CEO",
  journalEyebrow: "Notes from the atelier",
  journalTitle: "Latest News",
  newsletterTitle: "Newsletter Updates",
  newsletterText: "Subscribe to receive emails on new product arrivals & special offers.",
  newsletterPlaceholder: "Email address",
  newsletterButton: "Subscribe",
  newsletterSuccess: "Thank you — you're on the list.",
  newsletterError: "Please enter a valid email address.",
  saleKicker: "$50 ONLY!",
  saleTitle: "Final Sale",
  saleText:
    "Mauris vitae ultricies leo integer malesuada cursus. Odio tempor orci dapibus ultrices in. Egestas diam in arcu cursus euismod dictum purus viverra accumsan.",
  saleCta: "All Deals",
  shopTitle: "Products",
  homeCrumb: "Home",
  shopCrumb: "Products",
  filters: "Browse",
  filterByPrice: "Filter by price",
  minPrice: "Min. Price",
  maxPrice: "Max. Price",
  resetFilters: "Reset filters",
  topRated: "Top rated products",
  showing: "Showing",
  pieces: "pieces",
  sortBy: "Sort by",
  sortFeatured: "Featured",
  sortPriceAsc: "Price: low to high",
  sortPriceDesc: "Price: high to low",
  sortNameAsc: "Name: A–Z",
  allPieces: "All pieces",
  noProducts: "No products in this collection yet.",
  pdpHome: "Home",
  pdpShop: "Products",
  pdpDescription: "Description",
  pdpReviews: "Reviews",
  pdpRelated: "Related products",
  pdpAddToCart: "Add to cart",
  pdpQuantity: "Quantity",
  pdpSize: "Size",
  pdpColor: "Colour",
  pdpCategory: "Category",
  pdpInStock: "In stock",
  pdpFreeDelivery: "Free delivery over 1,500 EGP",
  pdpSecurePayment: "Secure payment",
  pdpReturns: "30 days return",
  pdpDetails: "Additional information",
  pdpShipping: "Shipping & delivery",
  pdpShippingText:
    "Orders are processed within 1–2 business days. Delivery usually takes 2–5 business days depending on the governorate.",
  pdpReturnsText:
    "Returns are accepted within 30 days of delivery, provided the item is unused and in its original packaging.",
  pdpNeedHelp: "Need help? Talk to our team.",
  pdpViewAll: "View all",
  footerAbout: "About Us",
  footerAccount: "Account",
  footerShipping: "Shipping",
  footerContact: "Contact Us",
  footerAccountLinks: [
    { label: "My Account", to: "/account" },
    { label: "My Wishlist", to: "/wishlist" },
    { label: "My Cart", to: "/cart" },
    { label: "Sign in", to: "/login" },
    { label: "Check out", to: "/checkout" },
  ],
  footerShippingLinks: [
    { label: "New Products", to: "/shop?sort=new" },
    { label: "Best Sellers", to: "/shop?sort=popular" },
    { label: "Manufacturers", to: "/shop" },
    { label: "Suppliers", to: "/contact" },
    { label: "Specials", to: "/sale" },
  ],
  footerPhone: "Phone",
  footerFax: "Fax",
  footerAddress: "New York, 96th Street, NY 10129",
  copyright: "© 2026 Garderobe. All rights reserved.",
  cartTitle: "Your Bag",
  cartEmpty: "Your bag is empty.",
  cartContinue: "Continue shopping",
  cartSubtotal: "Subtotal",
  cartCheckout: "Check out",
  checkoutTitle: "Checkout",
  checkoutSubtitle: "Complete your details and we'll take care of the rest.",
  checkoutName: "Full name",
  checkoutPhone: "Phone number",
  checkoutAddress: "Address",
  checkoutCity: "City",
  checkoutNotes: "Order notes",
  checkoutPlaceOrder: "Place order",
  checkoutCod: "Cash on delivery",
  checkoutSummary: "Order summary",
  loading: "Loading…",
};

const ar: GarderobeCopy = {
  announcement: "لا تفوّت عرض العطلة — خصومات حتى 50%!",
  announcementLink: "تسوّق العرض",
  nav: [
    { label: "الرئيسية", to: "/" },
    { label: "المنتجات", to: "/shop" },
    { label: "الخدمات", to: "/contact" },
    { label: "المزيد", to: "/shop" },
  ],
  more: "المزيد",
  moreItems: [
    { label: "من نحن", to: "/contact" },
    { label: "الأخبار", to: "/shop?sort=new" },
    { label: "اتصل بنا", to: "/contact" },
  ],
  search: "بحث",
  searchPlaceholder: "ابحث عن قطعة…",
  account: "الحساب",
  cart: "السلة",
  menu: "القائمة",
  close: "إغلاق",
  heroTitle: "تشكيلة جديدة بالكامل",
  heroText:
    "اختيارات مدروسة من القطع الأساسية الراقية: تريكو ناعم، تفصيل حاد، وإكسسوارات يومية صُنعت لتُلبس مرارًا.",
  heroFeatures: ["أفضل الماركات", "جودة عالية", "توصيل مجاني"],
  heroCta: "اكتشف المتجر",
  trust: [
    { title: "دفع آمن", text: "دفع آمن 100%" },
    { title: "إرجاع 30 يوم", text: "إذا كانت هناك مشكلة في المنتج" },
    { title: "دعم 24/7", text: "فريق دعم مخصص" },
    { title: "توصيل مجاني", text: "للطلبات فوق 1,500 ج.م" },
  ],
  newEyebrow: "تسوّق أحدث القطع",
  newTitle: "وصل حديثًا",
  viewAll: "عرض الكل",
  popularEyebrow: "اختيارات العملاء",
  popularTitle: "المنتجات الأكثر شعبية",
  aboutTitle: "تقنيات أقمشة جديدة",
  aboutText:
    "نؤمن أن الخزانة يجب أن تكون شخصية — قطع أقل وأفضل، مختارة بعناية. كل تشكيلة تبدأ من القماش: ألياف طبيعية، حياكة صادقة، وألوان تعيش معك موسمًا بعد موسم.",
  aboutText2: "مصممة بكميات صغيرة، مصنوعة لتدوم، وخلقت لتُعاش فيها الحياة.",
  aboutRole: "الرئيسة التنفيذية",
  journalEyebrow: "ملاحظات من الأتيليه",
  journalTitle: "أحدث الأخبار",
  newsletterTitle: "تحديثات النشرة البريدية",
  newsletterText: "اشترك ليصلك كل جديد من المنتجات والعروض الخاصة.",
  newsletterPlaceholder: "البريد الإلكتروني",
  newsletterButton: "اشترك",
  newsletterSuccess: "شكرًا — تم إضافتك للقائمة.",
  newsletterError: "أدخل بريدًا إلكترونيًا صحيحًا.",
  saleKicker: "50$ فقط!",
  saleTitle: "تخفيضات أخيرة",
  saleText:
    "تشكيلة مختارة بعناية من القطع الأكثر طلبًا بأسعار أخيرة. الكميات محدودة — اختار قطعتك قبل ما تخلص.",
  saleCta: "كل العروض",
  shopTitle: "المنتجات",
  homeCrumb: "الرئيسية",
  shopCrumb: "المنتجات",
  filters: "تصفح",
  filterByPrice: "فلترة بالسعر",
  minPrice: "أقل سعر",
  maxPrice: "أعلى سعر",
  resetFilters: "إعادة ضبط الفلاتر",
  topRated: "الأعلى تقييمًا",
  showing: "عرض",
  pieces: "قطعة",
  sortBy: "ترتيب حسب",
  sortFeatured: "المميزة",
  sortPriceAsc: "السعر: من الأقل للأعلى",
  sortPriceDesc: "السعر: من الأعلى للأقل",
  sortNameAsc: "الاسم: أ–ي",
  allPieces: "كل القطع",
  noProducts: "لا توجد منتجات في هذا القسم بعد.",
  pdpHome: "الرئيسية",
  pdpShop: "المنتجات",
  pdpDescription: "الوصف",
  pdpReviews: "التقييمات",
  pdpRelated: "منتجات مشابهة",
  pdpAddToCart: "أضف إلى السلة",
  pdpQuantity: "الكمية",
  pdpSize: "المقاس",
  pdpColor: "اللون",
  pdpCategory: "القسم",
  pdpInStock: "متوفر",
  pdpFreeDelivery: "توصيل مجاني فوق 1,500 ج.م",
  pdpSecurePayment: "دفع آمن",
  pdpReturns: "إرجاع خلال 30 يوم",
  pdpDetails: "معلومات إضافية",
  pdpShipping: "الشحن والتوصيل",
  pdpShippingText:
    "يتم تجهيز الطلب خلال 1–2 يوم عمل. التوصيل عادة من 2 إلى 5 أيام عمل حسب المحافظة.",
  pdpReturnsText:
    "يمكن الاسترجاع خلال 30 يومًا من الاستلام بشرط أن يكون المنتج غير مستخدم وبكامل تغليفه.",
  pdpNeedHelp: "محتاج مساعدة؟ كلّم فريقنا.",
  pdpViewAll: "عرض الكل",
  footerAbout: "من نحن",
  footerAccount: "الحساب",
  footerShipping: "الشحن",
  footerContact: "اتصل بنا",
  footerAccountLinks: [
    { label: "حسابي", to: "/account" },
    { label: "قائمة الأمنيات", to: "/wishlist" },
    { label: "سلتي", to: "/cart" },
    { label: "تسجيل الدخول", to: "/login" },
    { label: "إتمام الشراء", to: "/checkout" },
  ],
  footerShippingLinks: [
    { label: "منتجات جديدة", to: "/shop?sort=new" },
    { label: "الأكثر مبيعًا", to: "/shop?sort=popular" },
    { label: "المصنّعون", to: "/shop" },
    { label: "الموردون", to: "/contact" },
    { label: "العروض الخاصة", to: "/sale" },
  ],
  footerPhone: "هاتف",
  footerFax: "فاكس",
  footerAddress: "القاهرة، مصر",
  copyright: "© 2026 Garderobe. جميع الحقوق محفوظة.",
  cartTitle: "حقيبتك",
  cartEmpty: "حقيبتك فاضية.",
  cartContinue: "كمّل تسوق",
  cartSubtotal: "المجموع الفرعي",
  cartCheckout: "إتمام الشراء",
  checkoutTitle: "إتمام الطلب",
  checkoutSubtitle: "كمّل بياناتك وإحنا نتولى الباقي.",
  checkoutName: "الاسم بالكامل",
  checkoutPhone: "رقم الهاتف",
  checkoutAddress: "العنوان",
  checkoutCity: "المدينة",
  checkoutNotes: "ملاحظات الطلب",
  checkoutPlaceOrder: "تأكيد الطلب",
  checkoutCod: "الدفع عند الاستلام",
  checkoutSummary: "ملخص الطلب",
  loading: "جارٍ التحميل…",
};

export const GARDEROBE_COPY: Record<StorefrontLocale, GarderobeCopy> = { ar, en };

export const getGarderobeCopy = (locale: StorefrontLocale): GarderobeCopy =>
  GARDEROBE_COPY[locale] || GARDEROBE_COPY.ar;
