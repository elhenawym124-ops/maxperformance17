import type { Product } from "../hooks/useProducts";

const LF_MEDIA = "/assets/themes/tpl-123-luxury-fashion/media/products";

const lfProduct = (item: {
  slug: string;
  title: string;
  price: number;
  oldPrice: number;
  description: string;
  images: string[];
  women: boolean;
  colors: string[];
  sizes: string[];
}): Product => ({
  id: item.slug,
  slug: item.slug,
  name: item.title,
  description: item.description,
  price: item.price,
  comparePrice: item.oldPrice > item.price ? item.oldPrice : undefined,
  stock: 12,
  images: item.images.map((image) => `${LF_MEDIA}/${image.replace(/^assets\/img\//, "")}`),
  categoryId: item.women ? "women" : "men",
  category: { id: item.women ? "women" : "men", name: item.women ? "Women" : "Men" },
  productVariants: [],
  variants: [],
  lfColors: item.colors.length ? item.colors : ["Black"],
  lfSizes: item.sizes.length ? item.sizes : ["XS", "S", "M", "L", "XL"],
});

export const LUXURY_FASHION_PREVIEW_PRODUCTS: Product[] = [
  lfProduct({"slug":"onson-v-neck-tiered-maxi-dress","title":"Onson V-Neck Tiered Maxi Dress","price":8999,"oldPrice":22761,"description":"Elegant V-neck maxi dress with tiered skirt and artistic print – perfect for graceful, modern feminine styling.","images":["1778801835444765842-66a30a.webp","1779623300321787457-7178ea.webp","1779623298201084849-fc2974.webp","1779623301772393793-bee74d.webp"],"women":true,"colors":["Black"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"kosum-mandarin-polo","title":"Kosum Mandarin Polo","price":6425,"oldPrice":6877,"description":"Classic short-sleeve polo with mandarin collar and Thai-inspired Kosum print – perfect for polished, refined casual style.","images":["1778804438983220160-63825b.webp"],"women":false,"colors":["Cream"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"ancient-indian-raglan-blouse","title":"Ancient Indian Raglan Blouse","price":6999,"oldPrice":8024,"description":"Elegant raglan blouse with gathered neckline, long sleeves, and intricate Indian-inspired print – perfect for refined, versatile styling.","images":["1778802623120737205-49c1b4.webp","1779623333008818509-896ad2.webp","1779623328167957714-732857.webp","1779623328842853724-e24759.webp"],"women":true,"colors":["Blue"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"ayothaya-fisherman-pants","title":"Ayothaya Fisherman Pants","price":13654,"oldPrice":14574,"description":"Elegant fisherman-style pants with Ayothaya Kingdom print – perfect for comfortable, refined, and versatile styling.","images":["1778803528698044533-6aecd8.webp"],"women":true,"colors":["Green"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"ayothaya-kingdom-classic-tee","title":"Ayothaya Kingdom Classic Tee","price":3005,"oldPrice":3193,"description":"Classic tailored tee with Ayothaya Kingdom print inspired by Thai heritage – perfect for refined everyday styling.","images":["1778818119161905013-0b654e.webp"],"women":false,"colors":["Green"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"ayothaya-v-neck-tee","title":"Ayothaya V-Neck Tee","price":2766,"oldPrice":3193,"description":"Stylish V-neck tee with Ayothaya Kingdom print – a comfortable, artistic essential for casual or polished everyday looks.","images":["1779623389414012109-3c2be9.webp","1779623390814449602-478b8e.webp","1778803090364481247-639dd0.webp","1779623388034062521-3c0d01.webp","1779623392176367872-d09e80.webp"],"women":true,"colors":["Pink"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"botan-thai-slim-tee","title":"Botan Thai Slim Tee","price":2766,"oldPrice":3193,"description":"Modern slim-fit tee with vibrant Botan Thai floral print – a stylish, comfortable essential for everyday wear.","images":["1778802952384554461-c9e3bf.webp","1778802986065965744-2a0a23.webp"],"women":true,"colors":["Blue","Pink"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"changseuk-classic-tee","title":"Changseuk Classic Tee","price":2499,"oldPrice":2702,"description":"Classic cotton tee with Changseuk print inspired by Southeast Asian heritage – perfect for stylish everyday wear.","images":["1778818053056784496-1a9d6e.webp"],"women":false,"colors":["Green"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"chic-piping-tank-top","title":"Chic Piping Tank Top","price":15645,"oldPrice":18955,"description":"Minimalist sleeveless tank top with elegant piping and side slits – perfect for versatile, polished summer styling.","images":["1778800659629580518-9fdc9d.webp","1779623252027503497-ef6304.webp","1779623250594422950-33e6e2.webp"],"women":true,"colors":["White"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"chomnad-classic-short-sleeve-shirt","title":"Chomnad Classic Short Sleeve Shirt","price":11362,"oldPrice":11790,"description":"Relaxed short-sleeve shirt with elegant Chomnad print and refined detailing – perfect for versatile, polished everyday wear.","images":["1778817729585215617-dc83b6.webp"],"women":false,"colors":["Navy"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"elegant-sleeveless-frill-maxi-dress","title":"Elegant Sleeveless Frill Maxi Dress","price":22761,"oldPrice":0,"description":"Stylish sleeveless maxi dress with cascading front frill, mandarin collar, and inseam pockets – perfect for confident, chic looks.","images":["1778797341845617081-6e76b7.webp","1779623269540990208-57153e.webp","1779623269659718035-5d9256.webp","1779623269843723447-7a7aea.webp"],"women":true,"colors":["Black"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"elegant-tie-neck-sleeveless-blouse","title":"Elegant Tie-Neck Sleeveless Blouse","price":8435,"oldPrice":9661,"description":"Versatile sleeveless blouse with elegant tie-neck detail – perfect for layering or wearing alone for timeless, sophisticated style.","images":["1778802673829251989-497250.webp","1779623350146867004-440c75.webp","1779623350666018880-507423.webp","1779623348459476290-45f232.webp"],"women":true,"colors":["Beige"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"elephant-line-classic-tee","title":"Elephant Line Classic Tee","price":2952,"oldPrice":3193,"description":"Classic tailored tee with artistic Elephant Line print – a modern, versatile essential for effortless everyday styling.","images":["1778817957014070456-a6a04a.webp"],"women":false,"colors":["White"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"indian-ancient-open-back-maxi-dress","title":"Indian Ancient Open Back Maxi Dress","price":20518,"oldPrice":22761,"description":"Elegant open-back maxi dress with halter neckline and Indian-inspired print – perfect for refined day-to-evening styling.","images":["1778820309779833858-96fbdd.webp"],"women":true,"colors":["Navy"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"indian-ancient-pull-on-pants","title":"Indian Ancient Pull-On Pants","price":6425,"oldPrice":6877,"description":"Relaxed pull-on pants with Indian-inspired print – perfect for comfortable, stylish, and versatile everyday wear.","images":["1778803668614696363-bda8f2.webp"],"women":true,"colors":["Navy"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"kaika-hawaiian-pocket-shirt","title":"Kaika Hawaiian Pocket Shirt","price":8733,"oldPrice":9006,"description":"Relaxed Hawaiian pocket shirt with elegant Kaika print and refined shell button details – perfect for modern casual styling.","images":["1778817837317895678-b022ef.webp"],"women":false,"colors":["Navy"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"kaika-short-sleeve-polo","title":"Kaika Short Sleeve Polo","price":5999,"oldPrice":6386,"description":"Relaxed short-sleeve polo with refined Kaika print, embroidered logo, and subtle detailing – perfect for polished casual wear.","images":["1778816947375762492-0dafd6.webp"],"women":false,"colors":["Beige"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"long-sleeve-modern-polo","title":"Long Sleeve Modern Polo","price":10999,"oldPrice":11299,"description":"Relaxed long-sleeve polo with clean collar and minimalist half-placket – perfect for casual, versatile, and polished everyday wear.","images":["1778805059313940542-f14693.webp","1778805120519995140-76c5b8.webp"],"women":false,"colors":["Black","Navy"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"malee-relaxed-tank-top","title":"Malee Relaxed Tank Top","price":2612,"oldPrice":2702,"description":"Relaxed tank top with iconic Malee print and modern tropical details – perfect for effortless everyday styling.","images":["1778820497289706756-6f536e.webp"],"women":true,"colors":["Yellow"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"modern-oversized-t-shirt","title":"Modern Oversized T-Shirt","price":7256,"oldPrice":7369,"description":"Relaxed oversized T-shirt with color-block detail and polo-style placket – perfect for effortless modern casual wear.","images":["1778818239282916068-274909.webp"],"women":false,"colors":["White"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"modern-utility-elastic-pants","title":"Modern Utility Elastic Pants","price":11989,"oldPrice":12281,"description":"Stylish utility pants with elastic waistband, wraparound pockets, and tapered leg – perfect for versatile, contemporary everyday wear.","images":["1778803428445400961-e6caae.webp","1779623221703729627-4b8908.webp","1779623221092819421-9f5f75.webp","1779623219970428477-cd6848.webp","1779623221188799757-96390f.webp"],"women":true,"colors":["Navy"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"onson-hawaiian-shirt","title":"Onson Hawaiian Shirt","price":5325,"oldPrice":7369,"description":"Relaxed Hawaiian shirt with artistic ONSON print and refined embroidery – perfect for modern, versatile warm-weather styling.","images":["1778817459189874064-768cdb.webp"],"women":false,"colors":["Black"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"onson-short-sleeve-polo","title":"Onson Short Sleeve Polo","price":5999,"oldPrice":6386,"description":"Relaxed short-sleeve polo with artistic ONSON print and refined details – perfect for versatile, polished casual styling.","images":["1778817109741514823-019ffe.webp"],"women":false,"colors":["Beige"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"onson-slim-tee","title":"Onson Slim Tee","price":2766,"oldPrice":3193,"description":"Modern slim-fit tee with subtle ONSON print – a comfortable, stylish essential for effortless everyday wear.","images":["1778802852602657048-838135.webp"],"women":true,"colors":["Blue"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"peter-pan-ruffle-collar-shirt","title":"Peter Pan Ruffle Collar Shirt","price":10395,"oldPrice":10644,"description":"Elegant ruffle collar shirt with puff sleeves and feminine detailing – perfect for refined casual and elevated styling.","images":["1778820433203892133-28642c.webp"],"women":true,"colors":["Red"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"phan-din-hawaiian-pocket-shirt","title":"Phan Din Hawaiian Pocket Shirt","price":8733,"oldPrice":9006,"description":"Relaxed Hawaiian shirt with Phan Din print, chest pocket, and shell buttons – perfect for effortless casual sophistication.","images":["1778817585438529909-c6741d.webp"],"women":false,"colors":["Brown"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"relaxed-drawstring-linen-shorts","title":"Relaxed Drawstring Linen Shorts","price":6242,"oldPrice":6386,"description":"Relaxed drawstring shorts with elastic waistband and functional pockets – perfect for effortless everyday casual styling.","images":["1778819820291208479-dd3f89.webp"],"women":false,"colors":["Blue"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"relaxed-linen-waist-trousers","title":"Relaxed Linen Waist Trousers","price":8000,"oldPrice":8187,"description":"Relaxed straight-leg trousers with elastic waistband and lightweight feel – perfect for effortless everyday and warm-weather styling.","images":["1778819751997774984-bfd8c1.webp"],"women":true,"colors":["Brown"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"relaxed-stripe-linen-trousers","title":"Relaxed Stripe Linen Trousers","price":8642,"oldPrice":9006,"description":"Refined striped trousers with relaxed tailoring and lightweight comfort – perfect for versatile warm-weather styling.","images":["1778820061815100562-6a2df9.webp"],"women":true,"colors":["White"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"striped-elastic-waist-trousers","title":"Striped Elastic Waist Trousers","price":8733,"oldPrice":9006,"description":"Relaxed striped trousers with elastic waistband and straight-leg silhouette – perfect for effortless warm-weather styling.","images":["1778818433811828574-94898d.webp"],"women":false,"colors":["Grey"],"sizes":["S","M","L","XL","XXL"]}),
  lfProduct({"slug":"trogon-birds-pleated-trousers","title":"Trogon Birds Pleated Trousers","price":6763,"oldPrice":9661,"description":"Elegant pleated trousers with Trogon Birds print and relaxed tailored silhouette – perfect for refined warm-weather styling.","images":["1778820802919267335-058c1c.webp"],"women":true,"colors":["Green"],"sizes":["XS","S","M","L","XL"]}),
  lfProduct({"slug":"woodland-voyage-ruffled-neck-maxi-dress","title":"Woodland Voyage Ruffled Neck Maxi Dress","price":22345,"oldPrice":26036,"description":"Flowing maxi dress with ruffled neckline, raglan sleeves, and Woodland Voyage print – perfect for versatile, elegant styling.","images":["1778802141464497570-ea6dd5.webp"],"women":true,"colors":["Brown"],"sizes":["XS","S","M","L","XL"]}),
];

export const LUXURY_FASHION_PREVIEW_CATEGORIES = [
  { id: "women", name: "Women", slug: "women", description: "Women", image: LUXURY_FASHION_PREVIEW_PRODUCTS.find((p) => p.categoryId === "women")?.images[0] },
  { id: "men", name: "Men", slug: "men", description: "Men", image: LUXURY_FASHION_PREVIEW_PRODUCTS.find((p) => p.categoryId === "men")?.images[0] },
];
