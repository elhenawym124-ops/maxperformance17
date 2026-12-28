// Auto-generated archetype datasets for authentic storefront theme previews
import type { ThemePreviewDataset, ThemePreviewCategory, ThemePreviewProduct } from './themePreviewData';
import { AZIMUTH_CATEGORIES, AZIMUTH_PRODUCTS } from '../sections/azimuth/azimuthData';
import { RUFF_CATEGORIES, RUFF_PRODUCTS } from '../sections/ruff/ruffData';
import { SPARK_CATALOG } from './sparkPreviewData';

const unsplash = (id: string, w = 800) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

export interface ArchetypeCatalog {
  categories: ThemePreviewCategory[];
  products: ThemePreviewProduct[];
}

export const PHARMACY_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'medicine',
      name: 'أدوية علاجية',
      slug: 'medicine',
      description: 'مسكنات الصداع وعلاجات البرد ونزلات الإنفلونزا وأدوية الهضم المعتمدة.',
      image: unsplash('1584308666744-24d5c474f2ae'),
    },
    {
      id: 'vitamins',
      name: 'فيتامينات ومكملات',
      slug: 'vitamins',
      description: 'مكملات غذائية وأوميجا 3 وفيتامينات C و D والزنك لدعم المناعة والنشاط.',
      image: unsplash('1584362917165-526a968579e8'),
    },
    {
      id: 'skincare',
      name: 'عناية طبية بالبشرة',
      slug: 'skincare',
      description: 'مرطبات علاجية وغسول للوجه وواقيات شمس طبية للبشرة الحساسة.',
      image: unsplash('1556228720-195a672e8a03'),
    },
    {
      id: 'baby',
      name: 'صحة الأم والطفل',
      slug: 'baby',
      description: 'حليب أطفال معتمد، حفاضات ناعمة، ومستحضرات العناية بجلد الرضع.',
      image: unsplash('1515488042361-ee00e0ddd4e4'),
    },
    {
      id: 'first-aid',
      name: 'إسعافات وأجهزة طبية',
      slug: 'first-aid',
      description: 'أجهزة قياس السكر والضغط والحرارة الفورية والضمادات المعقمة.',
      image: unsplash('1631549916768-4119b2e5f926'),
    },
  ],
  products: [
    {
      id: 'panadol-extra-500',
      slug: 'panadol-extra-500',
      name: 'بنادول إكسترا 500 مجم (24 قرص)',
      description: 'مسكن سريع وفعال للصداع وآلام الجسم مع كافيين لتعزيز المفعول بدون التسبب في النعاس.',
      price: 75,
      comparePrice: 90,
      images: [unsplash('1584308666744-24d5c474f2ae')],
      categoryId: 'medicine',
      tags: ['مسكنات', 'صداع', 'الأكثر مبيعاً'],
    },
    {
      id: 'omega-3-plus-1000',
      slug: 'omega-3-plus-1000',
      name: 'أوميجا 3 بلس كبسولات جيلاتينية (30 كبسولة)',
      description: 'زيت سمك نقي غني بأحماض EPA و DHA لدعم صحة القلب ونشاط الذاكرة والمناعة اليومية.',
      price: 320,
      comparePrice: 380,
      images: [unsplash('1584362917165-526a968579e8')],
      categoryId: 'vitamins',
      tags: ['فيتامينات', 'صحة القلب', 'مكملات'],
    },
    {
      id: 'vitamin-c-zinc-effervescent',
      slug: 'vitamin-c-zinc-effervescent',
      name: 'فيتامين سي 1000 مجم + زنك فوار (20 قرص)',
      description: 'أقراص فوارة سريعة الامتصاص بنكهة البرتقال الطبيعي لتعزيز المناعة ومقاومة الإجهاد.',
      price: 145,
      comparePrice: 170,
      images: [unsplash('1471864190281-a93a3070b6de')],
      categoryId: 'vitamins',
      tags: ['مناعة', 'فيتامينات'],
    },
    {
      id: 'cerave-hydrating-cleanser',
      slug: 'cerave-hydrating-cleanser',
      name: 'سيرافي غسول مرطب للبشرة العادية والجافة 236 مل',
      description: 'غسول لطيف يحتوي على 3 سيراميدات أساسية وحمض الهيالورونيك لتنظيف البشرة دون تجريدها من الترطيب.',
      price: 390,
      comparePrice: 450,
      images: [unsplash('1556228720-195a672e8a03')],
      categoryId: 'skincare',
      tags: ['عناية طبية', 'ترطيب'],
    },
    {
      id: 'accu-chek-instant-meter',
      slug: 'accu-chek-instant-meter',
      name: 'جهاز قياس السكر الفوري أكيوتشيك إنستانت',
      description: 'جهاز قياس سكر الدم فائق الدقة مع شاشة مضيئة ونتائج واضحة خلال 4 ثوانٍ مع ذاكرة 720 قراءة.',
      price: 580,
      comparePrice: 650,
      images: [unsplash('1631549916768-4119b2e5f926')],
      categoryId: 'first-aid',
      tags: ['أجهزة طبية', 'سكر الدم'],
    },
    {
      id: 'bepanthen-moisturizing-cream',
      slug: 'bepanthen-moisturizing-cream',
      name: 'كريم بيبانثين مرطب وملطف للجلد 30 جم',
      description: 'يحتوي على مادة الديكسبانثينول التي تتحول إلى فيتامين B5 لتسريع التئام الجلد وترطيبه بعمق.',
      price: 110,
      comparePrice: 130,
      images: [unsplash('1522337360788-8b13dee7a37e')],
      categoryId: 'skincare',
      tags: ['جلدية', 'ترطيب'],
    },
    {
      id: 'congestal-flu-tablets',
      slug: 'congestal-flu-tablets',
      name: 'كونجستال أقراص لعلاج نزلات البرد والإنفلونزا (20 قرص)',
      description: 'تركيبة ثلاثية فعالة لتخفيف احتقان الأنف، الصداع، آلام الحلق، وارتفاع درجة الحرارة.',
      price: 45,
      comparePrice: 55,
      images: [unsplash('1584308666744-24d5c474f2ae')],
      categoryId: 'medicine',
      tags: ['برد وإنفلونزا', 'مسكنات'],
    },
    {
      id: 'digital-oral-thermometer',
      slug: 'digital-oral-thermometer',
      name: 'ترمومتر طبي رقمي فوري مع إنذار صوتي',
      description: 'قياس دقيق خلال 10 ثوانٍ، شاشة رقمية سهلة القراءة، رأس مرن ومقاوم للماء مناسب لجميع أفراد الأسرة.',
      price: 185,
      comparePrice: 220,
      images: [unsplash('1584362917165-526a968579e8')],
      categoryId: 'first-aid',
      tags: ['حرارة', 'أجهزة طبية'],
    },
    {
      id: 'sensodyne-repair-protect',
      slug: 'sensodyne-repair-protect',
      name: 'سنسوداين معجون أسنان للترميم والحماية 75 مل',
      description: 'بتقنية نوفامين المتطورة لتكوين طبقة حماية معدنية فوق المناطق الحساسة من الأسنان.',
      price: 85,
      comparePrice: 100,
      images: [unsplash('1556228720-195a672e8a03')],
      categoryId: 'skincare',
      tags: ['عناية الفم'],
    },
    {
      id: 'biotin-10000-capsules',
      slug: 'biotin-10000-capsules',
      name: 'بيوتين 10,000 ميكروجرام لصحة الشعر والأظافر (60 كبسولة)',
      description: 'جرعة مركزة تدعم نمو الشعر وكثافته وتقوي الأظافر وتعزز حيوية ونضارة البشرة الطبيعية.',
      price: 450,
      comparePrice: 520,
      images: [unsplash('1471864190281-a93a3070b6de')],
      categoryId: 'vitamins',
      tags: ['شعر وأظافر', 'فيتامينات'],
    },
    {
      id: 'la-roche-posay-anthelios',
      slug: 'la-roche-posay-anthelios',
      name: 'لاروش بوزيه سائل واقي شمس غير مرئي SPF 50+ (50 مل)',
      description: 'حماية فائقة من الأشعة فوق البنفسجية بملمس غير دهني ولا يترك أثراً أبيض، مقاوم للماء والعرق.',
      price: 620,
      comparePrice: 700,
      images: [unsplash('1556228720-195a672e8a03')],
      categoryId: 'skincare',
      tags: ['واقي شمس', 'عناية طبية'],
    },
    {
      id: 'strepsils-honey-lemon',
      slug: 'strepsils-honey-lemon',
      name: 'ستربسلز أقراص استحلاب بالعسل والليمون (24 قرص)',
      description: 'تأثير مهدئ ومطهر لالتهابات الحلق وصعوبة البلع مع راحة تدوم طويلاً.',
      price: 95,
      comparePrice: 110,
      images: [unsplash('1584308666744-24d5c474f2ae')],
      categoryId: 'medicine',
      tags: ['التهاب الحلق', 'أدوية'],
    },
  ],
};

export const GROCERY_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'dairy',
      name: 'ألبان وأجبان',
      slug: 'dairy',
      description: 'حليب طازج، أجبان طبيعية، بيض مزارع، وزبادي طازج يومياً.',
      image: unsplash('1550583724-b2692b85b150'),
    },
    {
      id: 'pantry',
      name: 'زيوت ومؤن المطبخ',
      slug: 'pantry',
      description: 'زيوت نقية، أرز مصري فاخر، سكر، وبقوليات عالية الجودة.',
      image: unsplash('1474979266404-7eaacbcd87c5'),
    },
    {
      id: 'produce',
      name: 'خضروات وفواكه طازجة',
      slug: 'produce',
      description: 'خضار وفاكهة طازجة تُنتقى وتُفرز يومياً من المزرعة لبيتك.',
      image: unsplash('1592924357228-91a4daadcfea'),
    },
    {
      id: 'beverages',
      name: 'مشروبات وشاي وقهوة',
      slug: 'beverages',
      description: 'شاي أصلي، قهوة سريعة التحضير، وعصائر منعشة.',
      image: unsplash('1576092768241-dec231879fc3'),
    },
    {
      id: 'bakery',
      name: 'مخبوزات وفطور',
      slug: 'bakery',
      description: 'توست طري، مخبوزات طازجة، ومستلزمات الفطور الصباحي.',
      image: unsplash('1509440159596-0249088772ff'),
    },
  ],
  products: [
    {
      id: 'juhayna-full-cream-milk-1l',
      slug: 'juhayna-full-cream-milk-1l',
      name: 'حليب جهينة كامل الدسم 1 لتر',
      description: 'حليب طبيعي 100% معبأ بتقنية التعقيم العالي، غني بالكالسيوم وفيتامين د لطاقة يومية متجددة.',
      price: 42,
      comparePrice: 46,
      images: [unsplash('1550583724-b2692b85b150')],
      categoryId: 'dairy',
      tags: ['ألبان', 'أساسي'],
    },
    {
      id: 'crystal-sunflower-oil-16l',
      slug: 'crystal-sunflower-oil-16l',
      name: 'زيت عباد الشمس كريستال نقي 1.6 لتر',
      description: 'زيت طهي نقي وخفيف على المعدة غني بفيتامين هـ، مثالي للقلي الصحي والطهي اليومي.',
      price: 125,
      comparePrice: 138,
      images: [unsplash('1474979266404-7eaacbcd87c5')],
      categoryId: 'pantry',
      tags: ['زيوت', 'طبخ'],
    },
    {
      id: 'al-doha-egyptian-rice-5kg',
      slug: 'al-doha-egyptian-rice-5kg',
      name: 'أرز مصري فاخر الضحى 5 كجم',
      description: 'أرز أبيض مصري منقى ومغسول مسبقاً بجودة ممتازة وحبات متناسقة لا تتعجن أثناء الطهي.',
      price: 185,
      comparePrice: 205,
      images: [unsplash('1586201375761-83865001e31c')],
      categoryId: 'pantry',
      tags: ['بقوليات', 'أرز'],
    },
    {
      id: 'domty-feta-cheese-500g',
      slug: 'domty-feta-cheese-500g',
      name: 'جبنة دومتي فيتا بيضاء طبيعية 500 جم',
      description: 'قوام كريمي ناعم وطعم غني متوازن، رائعة للسندوتشات وسلطة الفطور اليومية.',
      price: 48,
      comparePrice: 54,
      images: [unsplash('1486297678162-eb2a19b0a32d')],
      categoryId: 'dairy',
      tags: ['أجبان', 'فطور'],
    },
    {
      id: 'fresh-baladi-tomatoes-1kg',
      slug: 'fresh-baladi-tomatoes-1kg',
      name: 'طماطم بلدي طازجة درجة أولى (1 كجم)',
      description: 'طماطم طازجة من المزرعة مباشرة، حمراء ومتماسكة ومثالية للطبخ والسلطات.',
      price: 22,
      comparePrice: 25,
      images: [unsplash('1592924357228-91a4daadcfea')],
      categoryId: 'produce',
      tags: ['طازج', 'خضار'],
    },
    {
      id: 'fresh-baladi-bananas-1kg',
      slug: 'fresh-baladi-bananas-1kg',
      name: 'موز بلدي مصري حلو المذاق (1 كجم)',
      description: 'موز أصفر طازج غني بالبوتاسيوم والطاقة، وجبة خفيفة ومثالية للأطفال والرياضيين.',
      price: 35,
      comparePrice: 40,
      images: [unsplash('1571771894821-ce9b6c11b08e')],
      categoryId: 'produce',
      tags: ['فاكهة', 'طازج'],
    },
    {
      id: 'nescafe-classic-jar-200g',
      slug: 'nescafe-classic-jar-200g',
      name: 'نسكافيه كلاسيك قهوة سريعة التحضير 200 جم',
      description: 'مزيج حبوب بن روبوستا المحمصة بعناية لطعم قهوة قوي وبداية صباحية بنشاط وتركيز كامل.',
      price: 210,
      comparePrice: 235,
      images: [unsplash('1514432324607-a09d9b4aefdd')],
      categoryId: 'beverages',
      tags: ['قهوة', 'مشروبات'],
    },
    {
      id: 'al-arousa-tea-250g',
      slug: 'al-arousa-tea-250g',
      name: 'شاي العروسة أسود ناعم أصلي 250 جم',
      description: 'شاي كيني أسود منتقى بعناية، نكهة قوية ولون كهرماني أصيل لكوب الشاي المصري المظبوط.',
      price: 65,
      comparePrice: 72,
      images: [unsplash('1576092768241-dec231879fc3')],
      categoryId: 'beverages',
      tags: ['شاي', 'مشروبات'],
    },
    {
      id: 'farm-frites-pommes-frites-25kg',
      slug: 'farm-frites-pommes-frites-25kg',
      name: 'بطاطس فارم فريتس نصف مقلية ومقرمشة 2.5 كجم',
      description: 'بطاطس مقرمشة من الخارج وهشة من الداخل، جاهزة للقلي السريع خلال دقائق.',
      price: 160,
      comparePrice: 180,
      images: [unsplash('1573080496219-bb080dd4f877')],
      categoryId: 'pantry',
      tags: ['مجمدات', 'سريع'],
    },
    {
      id: 'fresh-farm-eggs-carton-30',
      slug: 'fresh-farm-eggs-carton-30',
      name: 'كرتونة بيض مزارع طازج أحمر (30 بيضة)',
      description: 'بيض مائدة طازج مغذى طبيعياً وغني بالبروتين، فحص بيطري معتمد.',
      price: 165,
      comparePrice: 180,
      images: [unsplash('1582722872445-44dc5f7e3c8f')],
      categoryId: 'dairy',
      tags: ['بيض', 'فطور'],
    },
    {
      id: 'rich-bake-white-toast-500g',
      slug: 'rich-bake-white-toast-500g',
      name: 'توست أبيض ريتش باك طازج 500 جم',
      description: 'شرائح خبز توست طري وهش بدون مواد حافظة صناعية، مثالي لوجبات الإفطار والعشاء.',
      price: 42,
      comparePrice: 48,
      images: [unsplash('1509440159596-0249088772ff')],
      categoryId: 'bakery',
      tags: ['مخبوزات', 'فطور'],
    },
    {
      id: 'lipton-green-tea-mint-25',
      slug: 'lipton-green-tea-mint-25',
      name: 'شاي ليبتون أخضر بالنعناع المنعش (25 كيس)',
      description: 'مزيج أوراق الشاي الأخضر الطبيعية مع انتعاش النعناع للهضم والاسترخاء بعد الوجبات.',
      price: 55,
      comparePrice: 62,
      images: [unsplash('1556679343-c7306c1976bc')],
      categoryId: 'beverages',
      tags: ['شاي أخضر', 'صحي'],
    },
  ],
};

export const BUTCHERY_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'beef-cuts',
      name: 'قطعيات لحم بقري بلدي',
      slug: 'beef-cuts',
      description: 'مكعبات وستيك أحمر بلدي صافي من ذبح اليوم تحت إشراف بيطري.',
      image: unsplash('1607623814075-e51df1bdc82f'),
    },
    {
      id: 'minced',
      name: 'لحوم مفرومة طازجة',
      slug: 'minced',
      description: 'مفروم بلدي طازج على الطلب بنسب دهن مخصصة للكفتة والبرجر.',
      image: unsplash('1588347818036-558601350947'),
    },
    {
      id: 'lamb',
      name: 'لحم ضأن وريش',
      slug: 'lamb',
      description: 'ريش وفخذ وكتف ضأن بلدي طري ومتبل للشواء والفرن.',
      image: unsplash('1544025162-d76694265947'),
    },
    {
      id: 'specialties',
      name: 'تجهيزات وسجق بلدي',
      slug: 'specialties',
      description: 'سجق إسكندراني وحواوشي وكفتة متبلة جاهزة للتسوية الفورية.',
      image: unsplash('1529692236671-f1f6cf9683ba'),
    },
  ],
  products: [
    {
      id: 'baladi-beef-cubes-kg',
      slug: 'baladi-beef-cubes-kg',
      name: 'مكعبات لحم بقري بلدي فاخر (1 كجم)',
      description: 'قطعيات حمراء منتقاة للتسوية البطيئة والطواجن، ذبح اليوم تحت إشراف بيطري كامل.',
      price: 385,
      comparePrice: 420,
      images: [unsplash('1607623814075-e51df1bdc82f')],
      categoryId: 'beef-cuts',
      tags: ['لحم بلدي', 'طازج'],
    },
    {
      id: 'fresh-minced-baladi-beef',
      slug: 'fresh-minced-baladi-beef',
      name: 'لحم مفروم بلدي طازج قليل الدهن (1 كجم)',
      description: 'مفروم طازج على الطلب بنسبة دهن متوازنة للكفتة والحواوشي وصواني الفرن اللذيذة.',
      price: 375,
      comparePrice: 410,
      images: [unsplash('1588347818036-558601350947')],
      categoryId: 'minced',
      tags: ['مفروم', 'طازج'],
    },
    {
      id: 'baladi-lamb-ribs-kg',
      slug: 'baladi-lamb-ribs-kg',
      name: 'ريش ضأن بلدي متبلة للشواء (1 كجم)',
      description: 'ريش بتلو بلدي طرية ومقطعة بدقة للشواء على الفحم أو الطهي في الفرن.',
      price: 440,
      comparePrice: 480,
      images: [unsplash('1544025162-d76694265947')],
      categoryId: 'lamb',
      tags: ['ضأن', 'شواء'],
    },
    {
      id: 'baladi-sausage-alex-kg',
      slug: 'baladi-sausage-alex-kg',
      name: 'سجق بلدي إسكندراني مخصوص بالبهارات (1 كجم)',
      description: 'سجق مصري محشو بمفروم بلدي طازج وتوليفة بهارات إسكندرانية حارة وعطرية شهية.',
      price: 340,
      comparePrice: 375,
      images: [unsplash('1607623814075-e51df1bdc82f')],
      categoryId: 'specialties',
      tags: ['سجق', 'بلدي'],
    },
    {
      id: 'prime-ribeye-steak-kg',
      slug: 'prime-ribeye-steak-kg',
      name: 'ستيك ريب آي معتق فاخر (500 جم)',
      description: 'قطعية ريب آي غنية بالتعريق الداخلي ومعتقة بعناية لشواء مثالي وطراوة استثنائية.',
      price: 520,
      images: ['/assets/themes/tpl-066-lahma-fresh/aisle-1.jpg'],
      categoryId: 'beef-cuts',
      tags: ['ستيك', 'ريب آي'],
    },
    {
      id: 'baladi-beef-fillet-kg',
      slug: 'baladi-beef-fillet-kg',
      name: 'عرق فلتو بقري بلدي صافي (1 كجم)',
      description: 'أطرى قطعة في الذبيحة خالية من الدهون والألياف، مثالية للميداليون والروستو الفاخر.',
      price: 590,
      images: ['/assets/themes/tpl-066-lahma-fresh/aisle-2.jpg'],
      categoryId: 'beef-cuts',
      tags: ['فلتو', 'بلدي'],
    },
  ],
};

const QASSAB_TURKEY_CATEGORY = {
  id: 'christmas-turkeys',
  name: 'ديك رومي الكريسماس',
  slug: 'christmas-turkeys',
  description: 'ديك رومي بلدي حر الربية، محشي ومجهز بعناية لأعياد العائلة.',
  image: unsplash('1574672280600-4accfa5b6f98'),
};

const QASSAB_TURKEY_PRODUCTS = [
  {
    id: 'whole-christmas-turkey',
    slug: 'whole-christmas-turkey',
    name: 'ديك رومي كامل حر الربية (5–6 كجم)',
    description: 'ديك رومي بلدي كامل، تربى في مزارع مفتوحة ومجهز للفرن مع حشوة الأعشاب.',
    price: 1250,
    comparePrice: 1450,
    images: [unsplash('1574672280600-4accfa5b6f98')],
    categoryId: 'christmas-turkeys',
    tags: ['ديك رومي', 'كريسماس'],
  },
  {
    id: 'turkey-crown-roast',
    slug: 'turkey-crown-roast',
    name: 'تاج ديك رومي محمر بالأعشاب (2 كجم)',
    description: 'صدر ديك رومي كامل بالعظم، متبل بالأعشاب والزبدة ومجهز للتحمير.',
    price: 690,
    comparePrice: 790,
    images: [unsplash('1587593810167-a84920ea0781')],
    categoryId: 'christmas-turkeys',
    tags: ['ديك رومي', 'تاج'],
  },
  {
    id: 'boneless-turkey-breast',
    slug: 'boneless-turkey-breast',
    name: 'صدر ديك رومي منزوع العظم (1.5 كجم)',
    description: 'صدر ديك رومي طري ومنزوع العظم، مثالي للتحمير السريع أو التقطيع.',
    price: 540,
    comparePrice: 620,
    images: [unsplash('1604503468506-a8da13d82791')],
    categoryId: 'christmas-turkeys',
    tags: ['ديك رومي', 'صدر'],
  },
  {
    id: 'turkey-drumsticks',
    slug: 'turkey-drumsticks',
    name: 'أوراك ديك رومي بالعسل والخردل (1 كجم)',
    description: 'أوراك ديك رومي متبلة بالعسل والخردل، جاهزة للشواء أو الفرن.',
    price: 320,
    comparePrice: 380,
    images: [unsplash('1548550023-2bdb3c5beed7')],
    categoryId: 'christmas-turkeys',
    tags: ['ديك رومي', 'أوراك'],
  },
];

export const QASSAB_BUTCHERY_CATALOG: ArchetypeCatalog = {
  categories: [...BUTCHERY_CATALOG.categories, QASSAB_TURKEY_CATEGORY],
  products: [...BUTCHERY_CATALOG.products, ...QASSAB_TURKEY_PRODUCTS],
};

export const FASHION_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'abayas',
      name: 'عبايات شرقية فاخرة',
      slug: 'abayas',
      description: 'كريب ملكي وتطريز يدوي وتصاميم خليجية ومصرية راقية.',
      image: unsplash('1583391733956-3750e0ff4e8b'),
    },
    {
      id: 'dresses',
      name: 'فساتين وسهرة محتشمة',
      slug: 'dresses',
      description: 'فساتين كتان وحرير مبطنة للمحجبات والمناسبات الأنيقة.',
      image: unsplash('1572804013309-59a88b7e92f1'),
    },
    {
      id: 'hijabs',
      name: 'طرح وشيلات حرير وكريب',
      slug: 'hijabs',
      description: 'شيفون ليزر وكريب غير قابل للانزلاق بألوان نود وثابتة.',
      image: '/assets/themes/tpl-002-marketplace-multi-women-fashion/prod-1.webp',
    },
    {
      id: 'sets',
      name: 'أطقم كاجوال وأتيليه',
      slug: 'sets',
      description: 'أطقم عملية مريحة مناسبة للعمل والخروجات اليومية.',
      image: '/assets/themes/tpl-002-marketplace-multi-women-fashion/prod-5.webp',
    },
  ],
  products: [
    {
      id: 'royal-crepe-black-abaya',
      slug: 'royal-crepe-black-abaya',
      name: 'عباية كريب رويال سوداء مطرزة بتطريز يدوي فاخر',
      description: 'قصة كلاسيكية منسدلة بأكمام واسعة وتطريز خرز يدوي راقٍ على الأطراف، قماش كريب بارد وناعم.',
      price: 1850,
      comparePrice: 2400,
      images: [unsplash('1583391733956-3750e0ff4e8b')],
      categoryId: 'abayas',
      tags: ['عبايات', 'سواريه', 'حصري'],
    },
    {
      id: 'silk-navy-cloche-abaya',
      slug: 'silk-navy-cloche-abaya',
      name: 'عباية حرير كريب كحلي بقصة كلوش ملكية واسعة',
      description: 'إطلالة فخمة بلون كحلي داكن وأزرار مخفية، نسيج ناعم ينسدل بانسيابية ومريح للمناسبات.',
      price: 2150,
      comparePrice: 2750,
      images: ['/assets/themes/tpl-002-marketplace-multi-women-fashion/prod-5.webp'],
      categoryId: 'abayas',
      tags: ['عبايات', 'ملكي'],
    },
    {
      id: 'natural-linen-beige-dress',
      slug: 'natural-linen-beige-dress',
      name: 'فستان كتان طبيعي بيج مبطن للمحجبات مع حزام قماشي',
      description: 'فستان مريح وأنيق من الكتان الصافي مع بطانة خفيفة وحزام خصر لضبط المقاس براحة وأناقة.',
      price: 1450,
      comparePrice: 1900,
      images: [unsplash('1572804013309-59a88b7e92f1')],
      categoryId: 'dresses',
      tags: ['فساتين', 'كتان'],
    },
    {
      id: 'chiffon-hijab-scarf-pack',
      slug: 'chiffon-hijab-scarf-pack',
      name: 'طقم طرح شيفون ليزر مسامي غير قابل للانزلاق (3 قطع)',
      description: 'ألوان نود كلاسيكية تناسب جميع الإطلالات اليومية، خامة خفيفة وثابتة طوال اليوم.',
      price: 360,
      comparePrice: 450,
      images: ['/assets/themes/tpl-002-marketplace-multi-women-fashion/prod-1.webp'],
      categoryId: 'hijabs',
      tags: ['طرح', 'إكسسوارات'],
    },
  ],
};

export const ELECTRONICS_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'laptops',
      name: 'لابتوبات وشاشات',
      slug: 'laptops',
      description: 'أجهزة محمولة وشاشات فائقة الدقة للعمل وصناع المحتوى والبرمجة.',
      image: unsplash('1517336714731-489689fd1ca8'),
    },
    {
      id: 'mobiles',
      name: 'هواتف ذكية وأجهزة لوحية',
      slug: 'mobiles',
      description: 'أحدث هواتف 5G بكاميرات احترافية وبطاريات تدوم طويلاً.',
      image: unsplash('1511707171634-5f897ff02aa9'),
    },
    {
      id: 'accessories',
      name: 'إكسسوارات وصوتيات',
      slug: 'accessories',
      description: 'سماعات عازلة للضوضاء وشواحن سريعة وبنوك طاقة أصلية.',
      image: unsplash('1505740420928-5e560c06d30e'),
    },
    {
      id: 'gaming',
      name: 'جيمنج ومعدات الألعاب',
      slug: 'gaming',
      description: 'كيبوردات ميكانيكية وماوسات وشاشات سريعة الاستجابة للجيمرز.',
      image: unsplash('1587829741301-dc798b83add3'),
    },
  ],
  products: [
    {
      id: 'workbook-14-air-laptop',
      slug: 'workbook-14-air-laptop',
      name: 'لابتوب WorkBook 14 Air فائق النحافة (16GB / 512GB SSD)',
      description: 'شاشة 2.8K OLED بمعدل 120Hz ومعالج Intel Core Ultra 7 وبطارية تدوم حتى 14 ساعة عمل متواصل.',
      price: 38990,
      comparePrice: 42990,
      images: [unsplash('1517336714731-489689fd1ca8')],
      categoryId: 'laptops',
      tags: ['لابتوب', 'أعمال'],
    },
    {
      id: 'flagship-pro-max-5g-256',
      slug: 'flagship-pro-max-5g-256',
      name: 'هاتف Pro Max 5G شاشة 6.8 بوصة 120Hz كاميرا 200MP (256GB)',
      description: 'هاتف الفئة الرائدة بهيكل تيتانيوم مقاوم للماء وبطارية 5000mAh وشحن فائق السرعة 65W.',
      price: 49500,
      comparePrice: 54000,
      images: [unsplash('1511707171634-5f897ff02aa9')],
      categoryId: 'mobiles',
      tags: ['موبايل', '5G'],
    },
    {
      id: 'wireless-anc-headphones-pro',
      slug: 'wireless-anc-headphones-pro',
      name: 'سماعات رأس لاسلكية بخاصية العزل الصوتي الفائق ANC',
      description: 'صوت عالي الدقة Hi-Res مع عزل ضوضاء هجين وبطارية 40 ساعة وميكروفون نقي للمكالمات.',
      price: 4800,
      comparePrice: 5600,
      images: [unsplash('1505740420928-5e560c06d30e')],
      categoryId: 'accessories',
      tags: ['سماعات', 'صوتيات'],
    },
    {
      id: 'mechanical-rgb-gaming-keyboard',
      slug: 'mechanical-rgb-gaming-keyboard',
      name: 'كيبورد ميكانيكي للألعاب سويتش أحمر مع إضاءة RGB كاملة',
      description: 'استجابة فائقة السرعة للألعاب، أزرار قابلة للتبديل السريع وهيكل ألومنيوم فائق المتانة.',
      price: 2450,
      comparePrice: 2900,
      images: [unsplash('1587829741301-dc798b83add3')],
      categoryId: 'gaming',
      tags: ['ألعاب', 'جيمنج'],
    },
    {
      id: 'smartwatch-pro-amoled-44',
      slug: 'smartwatch-pro-amoled-44',
      name: 'ساعة ذكية Pro 44mm شاشة AMOLED ومقاومة للماء',
      description: 'متابعة النبض والأكسجين والنوم، شاشة AMOLED دائمة التشغيل، وبطارية تدوم أسبوعاً كاملاً.',
      price: 8990,
      comparePrice: 10500,
      images: [unsplash('1546868871-7041f2a55e12')],
      categoryId: 'accessories',
      tags: ['ساعة ذكية', 'لياقة'],
    },
    {
      id: 'webcam-4k-pro-dual-mic',
      slug: 'webcam-4k-pro-dual-mic',
      name: 'كاميرا ويب 4K Pro بميكروفون مزدوج وموتور تركيز',
      description: 'بث واجتماعات بدقة 4K مع تركيز تلقائي وميكروفونين لعزل الصوت، متوافقة مع كل المنصات.',
      price: 3200,
      comparePrice: 3900,
      images: [unsplash('1502920917128-1aa500764cbd')],
      categoryId: 'accessories',
      tags: ['كاميرا', 'ويبكام'],
    },
    {
      id: 'wireless-dualsense-controller',
      slug: 'wireless-dualsense-controller',
      name: 'دراع ألعاب لاسلكي DualSense للبلايستيشن',
      description: 'استجابة لمسية و triggers تكيفية، اتصال لاسلكي منخفض التأخير، وبطارية قابلة للشحن.',
      price: 4500,
      comparePrice: 5200,
      images: [unsplash('1606144042614-b2417e99c4e3')],
      categoryId: 'gaming',
      tags: ['جيمنج', 'دراع'],
    },
    {
      id: 'smart-speaker-360-pro',
      slug: 'smart-speaker-360-pro',
      name: 'مكبر صوت ذكي 360° بمساعد صوتي وبصوت ستيريو',
      description: 'صوت محيطي 360 درجة، تحكم صوتي، واتصال Wi-Fi وBluetooth لتشغيل الموسيقى في كل الغرفة.',
      price: 2800,
      comparePrice: 3400,
      images: [unsplash('1608043152269-423dbba4e7e1')],
      categoryId: 'accessories',
      tags: ['سماعات', 'سبيكر'],
    },
    {
      id: 'tablet-pro-11-256gb',
      slug: 'tablet-pro-11-256gb',
      name: 'تابلت Pro 11 بوصة 256GB مع قلم رقمي',
      description: 'شاشة 120Hz عالية الدقة، معالج سريع للرسم والعمل، وبطارية تكفي يومين استخدام.',
      price: 25900,
      comparePrice: 28900,
      images: [unsplash('1544244015-0df4b3ffc6b0')],
      categoryId: 'mobiles',
      tags: ['تابلت', 'شاشة كبيرة'],
    },
    {
      id: 'wifi-6-router-pro',
      slug: 'wifi-6-router-pro',
      name: 'راوتر واي فاي 6 سريع بتغطية 3 غرف',
      description: 'تغطية واسعة وسرعات عالية للألعاب والبث، مع منافذ جيجابت وإدارة سهلة من التطبيق.',
      price: 2100,
      comparePrice: 2500,
      images: [unsplash('1544197150-b99a580bb7a8')],
      categoryId: 'laptops',
      tags: ['راوتر', 'شبكات'],
    },
  ],
};

export const PERFUME_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'oriental',
      name: 'عطور شرقية وعود',
      slug: 'oriental',
      description: 'عود كمبودي معتق وعنبر ملكي وزعفران بفوحان وثبات يدوم.',
      image: unsplash('1541643600914-78b084683601'),
    },
    {
      id: 'french',
      name: 'عطور فرنسية نسائية',
      slug: 'french',
      description: 'توليفات زهرية وبودرية ناعمة بإطلالة أنثوية منعشة.',
      image: unsplash('1594035910387-fea47794261f'),
    },
    {
      id: 'men',
      name: 'عطور رجالية فاخرة',
      slug: 'men',
      description: 'نفحات خشبية وجلدية حادة للمناسبات الرسمية والاجتماعات.',
      image: unsplash('1523293182086-7651a899d37f'),
    },
    {
      id: 'bakhoor',
      name: 'بخور ومسك ومعطرات',
      slug: 'bakhoor',
      description: 'رقائق عود موروكي ومسك أبيض ومعطرات مفارش منزلية فخمة.',
      image: unsplash('1588405748880-12d1d2a59f75'),
    },
  ],
  products: [
    {
      id: 'amber-veil-elixir-100ml',
      slug: 'amber-veil-elixir-100ml',
      name: 'عطر عنبر فيل إكسير مركز 100 مل (Extrait de Parfum)',
      description: 'توليفة ساحرة من العنبر الذهبي، الفانيليا المدخنة، وخشب الصندل الدافئ مع ثبات وفوحان يتجاوز 24 ساعة.',
      price: 1650,
      comparePrice: 1950,
      images: [unsplash('1541643600914-78b084683601')],
      categoryId: 'oriental',
      tags: ['عطور', 'عنبر', 'ثبات عالي'],
    },
    {
      id: 'oud-nuit-reserve-100ml',
      slug: 'oud-nuit-reserve-100ml',
      name: 'عطر عود نوي ريزيرف الفاخر 100 مل',
      description: 'مزيج العود الكمبودي المعتق مع قطرات الزعفران والباتشولي لإطلالة مسائية مهيبة لا تُنسى.',
      price: 2200,
      comparePrice: 2600,
      images: [unsplash('1594035910387-fea47794261f')],
      categoryId: 'oriental',
      tags: ['عود', 'رجالي'],
    },
    {
      id: 'musk-imperial-extrait-50ml',
      slug: 'musk-imperial-extrait-50ml',
      name: 'مسك إمبريال بيور مستخلص مركز 50 مل',
      description: 'نقاء المسك الأبيض المخملي ممزوج بنفحات زهر القطن والياسمين لجاذبية نظيفة وهادئة.',
      price: 1450,
      comparePrice: 1750,
      images: [unsplash('1523293182086-7651a899d37f')],
      categoryId: 'bakhoor',
      tags: ['مسك', 'مركز', 'يونيسكس'],
    },
    {
      id: 'royal-leather-edp-100ml',
      slug: 'royal-leather-edp-100ml',
      name: 'عطر رويال ليذر إنتنس 100 مل',
      description: 'افتتاحية توابل دافئة مع قلب جلدي مدبوغ وقاعدة عنبرية خشبية فاخرة تفرض حضورك في كل مجلس.',
      price: 1950,
      comparePrice: 2350,
      images: [unsplash('1588405748880-12d1d2a59f75')],
      categoryId: 'men',
      tags: ['جلدي', 'رجالي', 'شتاء'],
    },
  ],
};

export const FOOD_DINING_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'grill',
      name: 'مشويات على الفحم',
      slug: 'grill',
      description: 'كباب وكفتة وشيش متبل مشوي طازج على الفحم مباشرة.',
      image: unsplash('1555939594-58d7cb561ad1'),
    },
    {
      id: 'burgers',
      name: 'برجر وساندوتشات',
      slug: 'burgers',
      description: 'برجر لحم مشوي على اللهب مع صوصات خاصة وبطاطس كريسبي.',
      image: unsplash('1568901346375-23c9450c58cd'),
    },
    {
      id: 'meals',
      name: 'وجبات عائلية متكاملة',
      slug: 'meals',
      description: 'صواني مشويات وولائم عائلية مع الأرز والسلطات والمقبلات.',
      image: unsplash('1555939594-58d7cb561ad1'),
    },
    {
      id: 'beverages',
      name: 'عصائر ومشروبات مثلجة',
      slug: 'beverages',
      description: 'عصائر طبيعية طازجة ومشروبات باردة منعشة مع كل وجبة.',
      image: unsplash('1556679343-c7306c1976bc'),
    },
  ],
  products: [
    {
      id: 'mixed-grill-platter-kg',
      slug: 'mixed-grill-platter-kg',
      name: 'صينية مشويات مشكلة على الفحم (1 كجم كباب وكفتة وشيش)',
      description: 'كباب بتلو مشوي على الفحم، كفتة لحم بلدي متبلة، قطع شيش طاووق مع أرز بسمتي وسلطات وخبز طازج.',
      price: 490,
      comparePrice: 560,
      images: [unsplash('1555939594-58d7cb561ad1')],
      categoryId: 'grill',
      tags: ['مشويات', 'وجبات'],
    },
    {
      id: 'smokey-beef-burger-combo',
      slug: 'smokey-beef-burger-combo',
      name: 'كومبو دبل برجر لحم مدخن مع بطاطس وافل ومشروب',
      description: 'قطعتان من اللحم البقري الصافي المشوي على اللهب مع جبن شيدر ذائب وصوص سموكي ومخلل.',
      price: 195,
      comparePrice: 230,
      images: [unsplash('1568901346375-23c9450c58cd')],
      categoryId: 'burgers',
      tags: ['برجر', 'كومبو'],
    },
  ],
};

export const SPORTS_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'strength',
      name: 'أوزان وأجهزة',
      slug: 'strength',
      description: 'دمبل، بارات، وأحزمة مقاومة لتمرين قوة كامل في البيت.',
      image: '/assets/themes/tpl-077-volt-sports/strength.jpg',
    },
    {
      id: 'cardio',
      name: 'كارديو',
      slug: 'cardio',
      description: 'مشايات ودراجات لتمارين القلب وحرق الدهون.',
      image: '/assets/themes/tpl-077-volt-sports/cardio.jpg',
    },
    {
      id: 'wear',
      name: 'ملابس وأحذية',
      slug: 'wear',
      description: 'ملابس تمرين بأقمشة تهوية وراحة طول اليوم.',
      image: '/assets/themes/tpl-077-volt-sports/wear.jpg',
    },
    {
      id: 'accessories',
      name: 'إكسسوارات واستشفاء',
      slug: 'accessories',
      description: 'مات، أحزمة، وزجاجات لتمرين أطول واستشفاء أسرع.',
      image: '/assets/themes/tpl-077-volt-sports/hero.jpg',
    },
  ],
  products: [
    {
      id: 'adjustable-dumbbell-set-20kg',
      slug: 'adjustable-dumbbell-set-20kg',
      name: 'طقم دمبل قابل للتعديل 20 كجم',
      description: 'دمبلين بأوزان قابلة للتعديل من 2 إلى 10 كجم لكل دمبل، بمقبض مانع للانزلاق وتصميم موفر للمساحة.',
      price: 2490,
      comparePrice: 2990,
      images: ['/assets/themes/tpl-077-volt-sports/strength.jpg'],
      categoryId: 'strength',
      tags: ['دمبل', 'أوزان', 'تمرين منزلي'],
    },
    {
      id: 'resistance-band-set-5-levels',
      slug: 'resistance-band-set-5-levels',
      name: 'حبل مقاومة 5 مستويات',
      description: 'خمس أحزمة مقاومة بمستويات مختلفة مع شنطة تخزين، مناسبة للتسخين وتقوية عضلات الجسم كامل.',
      price: 349,
      comparePrice: 450,
      images: ['/assets/themes/tpl-077-volt-sports/strength.jpg'],
      categoryId: 'strength',
      tags: ['مقاومة', 'أحزمة', 'لياقة'],
    },
    {
      id: 'folding-treadmill-t500',
      slug: 'folding-treadmill-t500',
      name: 'مشاية كهربائية قابلة للطي',
      description: 'مشاية بسرعة تصل إلى 12 كم/س و12 برنامج تمرين، تتطوى بسهولة وتناسب المساحات الصغيرة.',
      price: 18900,
      comparePrice: 21500,
      images: ['/assets/themes/tpl-077-volt-sports/cardio.jpg'],
      categoryId: 'cardio',
      tags: ['مشاية', 'كارديو', 'جري'],
    },
    {
      id: 'home-exercise-bike-x3',
      slug: 'home-exercise-bike-x3',
      name: 'دراجة تمرين منزلية',
      description: 'دراجة ثابتة بمقاومة مغناطيسية و8 مستويات، بشاشة LCD لحساب الوقت والسعرات.',
      price: 7490,
      comparePrice: 8490,
      images: ['/assets/themes/tpl-077-volt-sports/cardio.jpg'],
      categoryId: 'cardio',
      tags: ['دراجة', 'كارديو', 'تمرين منزلي'],
    },
    {
      id: 'light-running-shoe',
      slug: 'light-running-shoe',
      name: 'حذاء جري خفيف',
      description: 'حذاء بوزن خفيف ونعل مرن لامتصاص الصدمات، مناسب للجري اليومي والمشي الطويل.',
      price: 1890,
      comparePrice: 2290,
      images: ['/assets/themes/tpl-077-volt-sports/wear.jpg'],
      categoryId: 'wear',
      tags: ['حذاء جري', 'رياضة', 'خفيف'],
    },
    {
      id: 'quick-dry-training-tee',
      slug: 'quick-dry-training-tee',
      name: 'تيشيرت تمرين سريع الجفاف',
      description: 'قماش خفيف يسحب العرق ويجف بسرعة، بقصة مريحة تسمح بحرية الحركة أثناء التمرين.',
      price: 549,
      comparePrice: 690,
      images: ['/assets/themes/tpl-077-volt-sports/wear.jpg'],
      categoryId: 'wear',
      tags: ['تيشيرت', 'تمرين', 'تهوية'],
    },
    {
      id: 'non-slip-yoga-mat',
      slug: 'non-slip-yoga-mat',
      name: 'مات يوغا مانع للانزلاق',
      description: 'مات بسماكة 6 مم وطبقة سفلية مانعة للانزلاق، مع حزام حمل خفيف.',
      price: 390,
      comparePrice: 490,
      images: ['/assets/themes/tpl-077-volt-sports/hero.jpg'],
      categoryId: 'accessories',
      tags: ['مات', 'يوغا', 'استشفاء'],
    },
    {
      id: 'protein-shaker-700ml',
      slug: 'protein-shaker-700ml',
      name: 'شيكر بروتين 700 مل',
      description: 'شيكر بسعة 700 مل مع كرة خلط وشفة محكمة، خالٍ من BPA وآمن للاستخدام اليومي.',
      price: 180,
      comparePrice: 240,
      images: ['/assets/themes/tpl-077-volt-sports/hero.jpg'],
      categoryId: 'accessories',
      tags: ['شيكر', 'مكملات', 'جيم'],
    },
  ],
};

export const AZIMUTH_CATALOG: ArchetypeCatalog = {
  categories: AZIMUTH_CATEGORIES.map((category) => ({
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    image: category.image,
  })),
  products: AZIMUTH_PRODUCTS.map((product) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    price: product.price,
    comparePrice: product.comparePrice,
    images: [
      product.image,
      ...(product.hoverImage ? [product.hoverImage] : []),
      ...(product.colors?.map((color) => color.swatch) || []),
    ].filter((image, index, list) => image && list.indexOf(image) === index),
    mainImage: product.image,
    categoryId: product.categoryId,
    tags: product.tags,
    productVariants: (product.colors?.length ? product.colors : [{ name: 'Default', swatch: product.image }]).map(
      (variant, index) => ({
        id: `${product.id}-${index}`,
        name: variant.name,
        price: product.price,
        comparePrice: product.comparePrice,
        image: variant.swatch,
        attributes: { Color: variant.name },
        attributeValues: { Color: variant.name },
      }),
    ),
  })),
};

export const RUFF_CATALOG: ArchetypeCatalog = {
  categories: RUFF_CATEGORIES.map((category) => ({
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    image: category.image,
  })),
  products: RUFF_PRODUCTS.map((product) => ({
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    price: product.price,
    comparePrice: product.comparePrice,
    images: product.images,
    mainImage: product.images[0],
    categoryId: product.type.toLowerCase(),
    tags: product.tags.split(' + '),
    productVariants: [
      {
        id: `${product.id}-default`,
        name: product.sizes?.[0] || product.colors?.[0] || 'Default',
        price: product.price,
        comparePrice: product.comparePrice,
        image: product.images[0],
      },
    ],
  })),
};

export const PETS_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'food',
      name: 'طعام ومكافآت',
      slug: 'food',
      description: 'أكل جاف ورطب ومكافآت بمكونات واضحة.',
      image: '/assets/themes/tpl-078-rafiq-pets/food.jpg',
    },
    {
      id: 'toys',
      name: 'ألعاب وترفيه',
      slug: 'toys',
      description: 'ألعاب ذهنية وحركية تقلل الملل وتحرك الطاقة.',
      image: '/assets/themes/tpl-078-rafiq-pets/toys.jpg',
    },
    {
      id: 'care',
      name: 'عناية ونظافة',
      slug: 'care',
      description: 'شامبو وفرش وتنظيف بلطف للجلد والفرو.',
      image: '/assets/themes/tpl-078-rafiq-pets/care.jpg',
    },
    {
      id: 'home',
      name: 'بيت ونوم',
      slug: 'home',
      description: 'سرائر وأدوات تنظيم وحملات سفر مريحة.',
      image: '/assets/themes/tpl-078-rafiq-pets/hero.jpg',
    },
  ],
  products: [
    {
      id: 'cat-dry-food-chicken-2kg',
      slug: 'cat-dry-food-chicken-2kg',
      name: 'طعام جاف للقطط بالدجاج 2 كجم',
      description: 'وصفة متكاملة بالدجاج والأرز لدعم الهضم وصحة الفرو، مناسبة للقطط البالغة.',
      price: 480,
      comparePrice: 560,
      images: ['/assets/themes/tpl-078-rafiq-pets/food.jpg'],
      categoryId: 'food',
      tags: ['قطط', 'طعام جاف', 'دجاج'],
    },
    {
      id: 'dog-wet-food-beef-12pack',
      slug: 'dog-wet-food-beef-12pack',
      name: 'طعام رطب للكلاب باللحم 12 عبوة',
      description: 'اثنتا عشرة عبوة طعام رطب باللحم مع الخضار، سهلة التقديم وغنية بالبروتين.',
      price: 360,
      comparePrice: 420,
      images: ['/assets/themes/tpl-078-rafiq-pets/food.jpg'],
      categoryId: 'food',
      tags: ['كلاب', 'طعام رطب', 'لحم'],
    },
    {
      id: 'interactive-cat-ball-toy',
      slug: 'interactive-cat-ball-toy',
      name: 'لعبة كرة متحركة للقطط',
      description: 'كرة تفاعلية بحركة عشوائية وإضاءة خفيفة تشغل القط وتحفزه على الحركة.',
      price: 220,
      comparePrice: 280,
      images: ['/assets/themes/tpl-078-rafiq-pets/care.jpg'],
      categoryId: 'toys',
      tags: ['قطط', 'ألعاب', 'تفاعل'],
    },
    {
      id: 'dog-rope-tug-toy',
      slug: 'dog-rope-tug-toy',
      name: 'حبل شد للكلاب',
      description: 'حبل قطني متين مناسب لشد الحبل وتنظيف الأسنان، بمقبضين لسهولة الاستخدام.',
      price: 190,
      comparePrice: 240,
      images: ['/assets/themes/tpl-078-rafiq-pets/toys.jpg'],
      categoryId: 'toys',
      tags: ['كلاب', 'حبل', 'ألعاب'],
    },
    {
      id: 'gentle-pet-shampoo-500ml',
      slug: 'gentle-pet-shampoo-500ml',
      name: 'شامبو لطيف للحيوانات 500 مل',
      description: 'شامبو بتركيبة لطيفة على الجلد، ينظف الفرو ويقلل الروائح دون تجفيف.',
      price: 280,
      comparePrice: 340,
      images: ['/assets/themes/tpl-078-rafiq-pets/care.jpg'],
      categoryId: 'care',
      tags: ['شامبو', 'عناية', 'نظافة'],
    },
    {
      id: 'soft-pet-grooming-brush',
      slug: 'soft-pet-grooming-brush',
      name: 'فرشاة تسريح ناعمة',
      description: 'فرشاة بشعيرات ناعمة تزيل الشعر المتساقط وتنعم الفرو بدون شد.',
      price: 160,
      comparePrice: 210,
      images: ['/assets/themes/tpl-078-rafiq-pets/care.jpg'],
      categoryId: 'care',
      tags: ['فرشاة', 'تسريح', 'فرو'],
    },
    {
      id: 'washable-round-pet-bed',
      slug: 'washable-round-pet-bed',
      name: 'سرير دائري قابل للغسيل',
      description: 'سرير ناعم بحواف مرتفعة يشعر الحيوان بالأمان، والغطاء قابل للفصل والغسيل.',
      price: 650,
      comparePrice: 790,
      images: ['/assets/themes/tpl-078-rafiq-pets/hero.jpg'],
      categoryId: 'home',
      tags: ['سرير', 'نوم', 'غسيل'],
    },
    {
      id: 'pet-travel-carrier-bag',
      slug: 'pet-travel-carrier-bag',
      name: 'حاملة سفر للحيوانات',
      description: 'حاملة بفتحات تهوية وحزام كتف، مناسبة للسفر والزيارات القصيرة.',
      price: 890,
      comparePrice: 1050,
      images: ['/assets/themes/tpl-078-rafiq-pets/hero.jpg'],
      categoryId: 'home',
      tags: ['سفر', 'حاملة', 'تهوية'],
    },
  ],
};

export const GIFTS_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'flowers',
      name: 'ورد وتنسيقات',
      slug: 'flowers',
      description: 'بوكيهات وتنسيقات طازجة تتجهز قبل التوصيل.',
      image: '/assets/themes/tpl-079-hadiya-gifts/flowers.jpg',
    },
    {
      id: 'gift-boxes',
      name: 'بوكسات هدايا',
      slug: 'gift-boxes',
      description: 'بوكسات جاهزة بتغليف وبطاقة إهداء.',
      image: '/assets/themes/tpl-079-hadiya-gifts/boxes.jpg',
    },
    {
      id: 'personalized',
      name: 'هدايا شخصية',
      slug: 'personalized',
      description: 'تخصيص بالاسم أو رسالة قصيرة.',
      image: '/assets/themes/tpl-079-hadiya-gifts/frame.jpg',
    },
    {
      id: 'occasions',
      name: 'مناسبات',
      slug: 'occasions',
      description: 'هدايا جاهزة لزفاف وتخرج وشكر.',
      image: '/assets/themes/tpl-079-hadiya-gifts/wedding.jpg',
    },
  ],
  products: [
    {
      id: 'mixed-flower-bouquet',
      slug: 'mixed-flower-bouquet',
      name: 'بوكيه ورد مشكل',
      description: 'تنسيق ورد طازج بألوان هادية، مع تغليف أنيق وبطاقة إهداء.',
      price: 650,
      comparePrice: 750,
      images: ['/assets/themes/tpl-079-hadiya-gifts/flowers.jpg'],
      categoryId: 'flowers',
      tags: ['ورد', 'بوكيه', 'هدية'],
    },
    {
      id: 'luxury-care-gift-box',
      slug: 'luxury-care-gift-box',
      name: 'بوكس عناية فاخر',
      description: 'شمعة عطرية، كريم يدين، وشوكولاتة فاخرة في بوكس هدية أنيق.',
      price: 850,
      comparePrice: 990,
      images: ['/assets/themes/tpl-079-hadiya-gifts/boxes.jpg'],
      categoryId: 'gift-boxes',
      tags: ['بوكس', 'عناية', 'فاخر'],
    },
    {
      id: 'belgian-chocolate-box',
      slug: 'belgian-chocolate-box',
      name: 'علبة شوكولاتة بلجيكية',
      description: 'تشكيلة شوكولاتة بلجيكية ب16 قطعة في علبة هدية.',
      price: 390,
      comparePrice: 450,
      images: ['/assets/themes/tpl-079-hadiya-gifts/chocolate.jpg'],
      categoryId: 'gift-boxes',
      tags: ['شوكولاتة', 'هدية', 'حلويات'],
    },
    {
      id: 'handmade-aroma-candle',
      slug: 'handmade-aroma-candle',
      name: 'شمعة عطرية يدوية',
      description: 'شمعة صويا برائحة الفانيليا والخشب، تحترق حتى 35 ساعة.',
      price: 260,
      comparePrice: 320,
      images: ['/assets/themes/tpl-079-hadiya-gifts/candle.jpg'],
      categoryId: 'gift-boxes',
      tags: ['شمعة', 'عطرية', 'هدية'],
    },
    {
      id: 'personalized-wooden-frame',
      slug: 'personalized-wooden-frame',
      name: 'برواز خشب بالاسم',
      description: 'برواز خشب طبيعي مع طباعة اسم أو تاريخ، جاهز للتغليف.',
      price: 420,
      comparePrice: 520,
      images: ['/assets/themes/tpl-079-hadiya-gifts/frame.jpg'],
      categoryId: 'personalized',
      tags: ['برواز', 'تخصيص', 'اسم'],
    },
    {
      id: 'luxury-wedding-gift-box',
      slug: 'luxury-wedding-gift-box',
      name: 'بوكس زفاف فاخر',
      description: 'بوكس هدية للعروسين بتغليف فاخر وبطاقة تهنئة.',
      price: 1250,
      comparePrice: 1450,
      images: ['/assets/themes/tpl-079-hadiya-gifts/wedding.jpg'],
      categoryId: 'occasions',
      tags: ['زفاف', 'بوكس', 'فاخر'],
    },
    {
      id: 'graduation-name-gift',
      slug: 'graduation-name-gift',
      name: 'هدية تخرج بالاسم',
      description: 'ميدالية تخرج وبرواز صغير بالاسم، بتغليف احتفالي.',
      price: 540,
      comparePrice: 640,
      images: ['/assets/themes/tpl-079-hadiya-gifts/graduation.jpg'],
      categoryId: 'occasions',
      tags: ['تخرج', 'اسم', 'احتفال'],
    },
    {
      id: 'thank-you-gift-box',
      slug: 'thank-you-gift-box',
      name: 'بوكس شكر وتقدير',
      description: 'بوكس هدايا صغير مع بطاقة شكر مكتوبة بخط اليد.',
      price: 590,
      comparePrice: 690,
      images: ['/assets/themes/tpl-079-hadiya-gifts/thankyou.jpg'],
      categoryId: 'occasions',
      tags: ['شكر', 'بوكس', 'بطاقة'],
    },
  ],
};

export const HOUSEWARES_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'kitchen',
      name: 'أدوات المطبخ',
      slug: 'kitchen',
      description: 'حلل وصواني وأدوات تحضير عملية تخلي المطبخ أسهل وأجمل.',
      image: '/assets/themes/tpl-053-haven-housewares/hero.jpg',
    },
    {
      id: 'table',
      name: 'المائدة والضيافة',
      slug: 'table',
      description: 'أطقم عشاء وأدوات مائدة وكوبايات لضيافة كل يوم ومناسبات البيت.',
      image: '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
    },
    {
      id: 'storage',
      name: 'التخزين والتنظيم',
      slug: 'storage',
      description: 'حلول تخزين هادية تخلي كل ركن في البيت له مكان.',
      image: '/assets/themes/tpl-053-haven-housewares/product-textiles.jpg',
    },
    {
      id: 'cleaning',
      name: 'التنظيف والعناية',
      slug: 'cleaning',
      description: 'أدوات تنظيف عملية بتوفر مجهود وتحافظ على خامات البيت.',
      image: '/assets/themes/tpl-053-haven-housewares/room-2.jpg',
    },
  ],
  products: [
    {
      id: 'haven-ceramic-dinner-set',
      slug: 'haven-ceramic-dinner-set',
      name: 'طقم عشاء سيراميك 12 قطعة',
      description: 'طقم عشاء سيراميك بلمسة مطفية، 12 قطعة تكفي 4 أفراد، آمن في الميكروويف وغسالة الأطباق.',
      price: 2450,
      comparePrice: 2890,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-dinnerware.png',
        '/assets/themes/tpl-053-haven-housewares/product-stoneware.jpg',
      ],
      categoryId: 'table',
      tags: ['سيراميك', 'طقم عشاء'],
    },
    {
      id: 'haven-stainless-cutlery',
      slug: 'haven-stainless-cutlery',
      name: 'طقم ملاعق ستانلس 16 قطعة',
      description: '16 قطعة ستانلس ستيل 18/10 بتشطيب مطفي، خفيفة على الإيد ومقاومة للصدأ.',
      price: 1290,
      comparePrice: 1590,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-flatware.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-plate-detail.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table-dark.jpg',
      ],
      categoryId: 'table',
      tags: ['ستانلس', 'أدوات مائدة'],
    },
    {
      id: 'haven-crystal-glasses',
      slug: 'haven-crystal-glasses',
      name: 'كوبايات كريستال 6 قطع',
      description: '6 كوبايات كريستال بتصميم مستقيم بسيط، مناسبة للعصير والمياه والتقديم اليومي.',
      price: 890,
      comparePrice: 1100,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-glass.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-glass-detail.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
      ],
      categoryId: 'table',
      tags: ['كريستال', 'كوبايات'],
    },
    {
      id: 'haven-serving-platter',
      slug: 'haven-serving-platter',
      name: 'صينية تقديم سيراميك',
      description: 'صينية تقديم بحواف عالية وخامة سيراميك صحية، مناسبة للمقبلات والفواكه والحلويات.',
      price: 1150,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-serveware.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-plate-detail.jpg',
      ],
      categoryId: 'kitchen',
      tags: ['تقديم', 'سيراميك'],
    },
    {
      id: 'haven-linen-napkins',
      slug: 'haven-linen-napkins',
      name: 'مفارش كتان طبيعي 4 قطع',
      description: '4 مفارش كتان طبيعي بلون بيج هادي، تتغسل في الغسالة وتدوم مع الاستخدام اليومي.',
      price: 690,
      comparePrice: 850,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-textiles.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-stoneware.jpg',
      ],
      categoryId: 'table',
      tags: ['كتان', 'مفارش'],
    },
    {
      id: 'haven-stoneware-plates',
      slug: 'haven-stoneware-plates',
      name: 'أطباق حجرية 8 قطع',
      description: '8 أطباق حجرية بمقاسات متدرجة، خامة تقيلة بتحافظ على حرارة الأكل وشكلها بسيط.',
      price: 1890,
      comparePrice: 2200,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-stoneware.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-dinnerware.png',
        '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
      ],
      categoryId: 'table',
      tags: ['أطباق', 'حجري'],
    },
    {
      id: 'haven-kitchen-bundle',
      slug: 'haven-kitchen-bundle',
      name: 'طقم مطبخ متكامل',
      description: 'حلة ستانلس + مقلاة جرانيت + أدوات خشب، كل قطعة مختارة تشتغل مع التانية في مطبخ صغير.',
      price: 3490,
      comparePrice: 4200,
      images: [
        '/assets/themes/tpl-053-haven-housewares/hero.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-plate-detail.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table-dark.jpg',
      ],
      categoryId: 'kitchen',
      tags: ['حلل', 'جرانيت', 'أدوات مطبخ'],
    },
    {
      id: 'haven-table-setting',
      slug: 'haven-table-setting',
      name: 'طقم مائدة كامل 24 قطعة',
      description: 'طقم مائدة 24 قطعة يشمل أطباق عشاء وأطباق تقديم وكوبايات، جاهز لاستقبال الضيوف.',
      price: 2890,
      comparePrice: 3400,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table-dark.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-stoneware.jpg',
      ],
      categoryId: 'table',
      tags: ['طقم مائدة', 'ضيافة'],
    },
    {
      id: 'haven-glass-carafe',
      slug: 'haven-glass-carafe',
      name: 'كارة مياه زجاج',
      description: 'كارة زجاج شفافة بغطاء محكم، 1.2 لتر، مناسبة المياه والعصير على السفرة.',
      price: 490,
      comparePrice: 620,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-glass-detail.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-glass.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table.jpg',
      ],
      categoryId: 'kitchen',
      tags: ['زجاج', 'كارة'],
    },
    {
      id: 'haven-storage-baskets',
      slug: 'haven-storage-baskets',
      name: 'صناديق تخزين كتان 3 قطع',
      description: '3 صناديق قماش بمقاسات متدرجة لتنظيم الدولاب أو رفوف الحمام، قابلة للطي.',
      price: 780,
      comparePrice: 950,
      images: [
        '/assets/themes/tpl-053-haven-housewares/product-textiles.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-stoneware.jpg',
        '/assets/themes/tpl-053-haven-housewares/product-table-dark.jpg',
      ],
      categoryId: 'storage',
      tags: ['تخزين', 'قماش'],
    },
  ],
};

export const FURNITURE_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'living',
      name: 'غرف معيشة وأنتريهات',
      slug: 'living',
      description: 'ركنات وأنتريهات مودرن بأقمشة معالجة وإسفنج عالي الكثافة.',
      image: unsplash('1555041469-a586c61ea9bc'),
    },
    {
      id: 'dining',
      name: 'طاولات وسفرة',
      slug: 'dining',
      description: 'طاولات خشب طبيعي وكراسي مريحة بتصاميم عصرية تناسب منزلك.',
      image: unsplash('1617806118233-18e1de247200'),
    },
    {
      id: 'office',
      name: 'مكاتب وكراسي مريحة',
      slug: 'office',
      description: 'مكاتب عمل وكراسي طبية مصممة لساعات الجلوس الطويلة براحة.',
      image: unsplash('1517336714731-489689fd1ca8'),
    },
    {
      id: 'decor',
      name: 'إضاءة وإكسسوارات منزلية',
      slug: 'decor',
      description: 'أباجورات وتحف ومرايا ديكورية تضفي لمسة فخامة على الغرف.',
      image: unsplash('1555041469-a586c61ea9bc'),
    },
  ],
  products: [
    {
      id: 'scandi-l-shape-sofa',
      slug: 'scandi-l-shape-sofa',
      name: 'ركنة مودرن حرف L قماش كتان تركي معالج مضاد للبقع',
      description: 'تصميم إسكندنافي هادئ، شاسيه خشب زان أحمر مجفف، إسفنج سوفت كثافة 35 لراحة استثنائية تدوم سنوات.',
      price: 18500,
      comparePrice: 22000,
      images: [unsplash('1555041469-a586c61ea9bc')],
      categoryId: 'living',
      tags: ['ركنة', 'معيشة'],
    },
    {
      id: 'solid-oak-dining-table',
      slug: 'solid-oak-dining-table',
      name: 'طاولة طعام خشب بلوط طبيعي 6 كراسي بتصميم عصري',
      description: 'سطح طاولة صلب معالج ضد الحرارة والخدوش، أرجل معدنية أنيقة مطلية إلكتروستاتيك مع 6 كراسي مريحة.',
      price: 16900,
      comparePrice: 19500,
      images: [unsplash('1617806118233-18e1de247200')],
      categoryId: 'dining',
      tags: ['سفرة', 'خشب طبيعي'],
    },
  ],
};

export const KIDS_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'boys',
      name: 'ملابس وأطقم أولادي',
      slug: 'boys',
      description: 'أطقم كاجوال وهوديز وبناطيل مريحة للأولاد بخامات قطنية ناعمة.',
      image: unsplash('1503919545889-aef636e10ad4'),
    },
    {
      id: 'girls',
      name: 'فساتين وأطقم بناتي',
      slug: 'girls',
      description: 'فساتين وتنانير مناسبات وأطقم يومية مبهجة بتطريزات رقيقة.',
      image: unsplash('1518831959646-742c3a14ebf7'),
    },
    {
      id: 'baby',
      name: 'مواليد وحديثي الولادة',
      slug: 'baby',
      description: 'سالوبيتات وبافتات وبطاطين قطن طبيعي معقم لبشرة المواليد.',
      image: unsplash('1515488042361-ee00e0ddd4e4'),
    },
    {
      id: 'shoes',
      name: 'أحذية وسنيكرز أطفال',
      slug: 'shoes',
      description: 'أحذية مرنة وسنيكرز خفيف داعم لخطوات الأطفال بنعل مانع للانزلاق.',
      image: unsplash('1514989940723-e8e51635b782'),
    },
  ],
  products: [
    {
      id: 'boys-cotton-set-hoodie',
      slug: 'boys-cotton-set-hoodie',
      name: 'طقم أطفال أولادي قطن شتوي (هودي وبنطلون رياضي)',
      description: 'ميلتون قطني دافئ 100% مبطن وبر ناعم مع جيوب وأساور مرنة مريحة للحركة اليومية والمدرسة.',
      price: 580,
      comparePrice: 690,
      images: [unsplash('1503919545889-aef636e10ad4')],
      categoryId: 'boys',
      tags: ['أولادي', 'شتوي', 'قطن'],
    },
    {
      id: 'girls-tulle-party-dress',
      slug: 'girls-tulle-party-dress',
      name: 'فستان بناتي تول ناعم للمناسبات مبطن بقطن طبيعي',
      description: 'تصميم أميرات رقيق مع طبقات تول خفيف بدون أي ملمس خشن، وسحاب خلفي ناعم سهل الارتداء.',
      price: 650,
      comparePrice: 780,
      images: [unsplash('1518831959646-742c3a14ebf7')],
      categoryId: 'girls',
      tags: ['بناتي', 'مناسبات', 'فستان'],
    },
    {
      id: 'baby-romper-organic-cotton',
      slug: 'baby-romper-organic-cotton',
      name: 'سالوبيت أطفال مواليد قطن عضوي 100% مع كاب',
      description: 'أزرار كبس سهلة لتبديل الحفاض بدون إزعاج الطفل، خامة فائقة النعومة معقمة ومضادة للحساسية.',
      price: 380,
      comparePrice: 450,
      images: [unsplash('1515488042361-ee00e0ddd4e4')],
      categoryId: 'baby',
      tags: ['مواليد', 'بيبي', 'عضوي'],
    },
    {
      id: 'kids-lightweight-sneaker',
      slug: 'kids-lightweight-sneaker',
      name: 'سنيكرز أطفال خفيف الوزن بنعل مرن مانع للانزلاق',
      description: 'شريط لاصق فيلكرو سهل الارتداء للأطفال، قماش شبكي يسمح بالتنفس ونعل ماص للصدمات.',
      price: 420,
      comparePrice: 500,
      images: [unsplash('1514989940723-e8e51635b782')],
      categoryId: 'shoes',
      tags: ['أحذية', 'أطفال', 'سنيكرز'],
    },
  ],
};

export const SHOES_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'sneakers',
      name: 'سنيكرز وكاجوال مريح',
      slug: 'sneakers',
      description: 'أحذية رياضية وسنيكرز جلد طبيعي خفيف للمشي والارتداء اليومي.',
      image: unsplash('1552346154-21d32810aba3'),
    },
    {
      id: 'formal',
      name: 'أحذية كلاسيك ورسمية',
      slug: 'formal',
      description: 'أحذية أوكسفورد وديربي جلد طبيعي إيطالي للمناسبات والبدل الرسمية.',
      image: unsplash('1614252235316-8c857d38b9f4'),
    },
    {
      id: 'heels',
      name: 'كعب وسواريه نسائي',
      slug: 'heels',
      description: 'أحذية كعب عالي بتصاميم سواريه ومخملية مريحة مع دعامة للقوس.',
      image: unsplash('1543163521-1bf539c55dd2'),
    },
    {
      id: 'loafers',
      name: 'لوفر وفلات طبي',
      slug: 'loafers',
      description: 'لوفرز جلد بدون رباط بفرش ميموري فوم مريح لساعات العمل الطويلة.',
      image: unsplash('1595950653106-6c9ebd614d3a'),
    },
  ],
  products: [
    {
      id: 'classic-white-leather-sneaker',
      slug: 'classic-white-leather-sneaker',
      name: 'سنيكرز جلد طبيعي أبيض كاجوال بنعل مريح ممتص للصدمات',
      description: 'جلد بقري مرن مقاوم للتشقق مع نعل مطاطي خفيف وفرش ميموري فوم يمنحك راحة تامة طوال اليوم.',
      price: 1250,
      comparePrice: 1500,
      images: [unsplash('1552346154-21d32810aba3')],
      categoryId: 'sneakers',
      tags: ['سنيكرز', 'جلد طبيعي', 'أبيض'],
    },
    {
      id: 'mens-oxford-italian-leather',
      slug: 'mens-oxford-italian-leather',
      name: 'حذاء أوكسفورد رجالي كلاسيك جلد طبيعي أسود مصقول',
      description: 'تصميم كلاسيكي راقٍ للبدل والمناسبات الرسمية مع نعل جلد مدبوغ مريح ومقاوم للتآكل.',
      price: 1850,
      comparePrice: 2200,
      images: [unsplash('1614252235316-8c857d38b9f4')],
      categoryId: 'formal',
      tags: ['كلاسيك', 'رسمي', 'رجالي'],
    },
    {
      id: 'women-velvet-pointed-heels',
      slug: 'women-velvet-pointed-heels',
      name: 'حذاء كعب عالي سواريه بتصميم مدبب راقٍ ولون نود',
      description: 'كعب مريح 7 سم مع بطانة ناعمة لمنع الاحتكاك وتصميم إيطالي يضفي لمسة فخامة على إطلالتك.',
      price: 1450,
      comparePrice: 1750,
      images: [unsplash('1543163521-1bf539c55dd2')],
      categoryId: 'heels',
      tags: ['كعب', 'سواريه', 'نسائي'],
    },
    {
      id: 'soft-cushioned-penny-loafer',
      slug: 'soft-cushioned-penny-loafer',
      name: 'حذاء لوفر طبي كاجوال جلد طبيعي محبب سهل الارتداء',
      description: 'خياطة يدوية دقيقة وفرش طبي مرن داعم للقدم لساعات المشي والعمل الممتدة.',
      price: 980,
      comparePrice: 1180,
      images: [unsplash('1595950653106-6c9ebd614d3a')],
      categoryId: 'loafers',
      tags: ['لوفر', 'طبي', 'مريح'],
    },
  ],
};

export const BAGS_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'totes',
      name: 'حقائب توت باج واسعة',
      slug: 'totes',
      description: 'حقائب كتف وتوت جلد طبيعي تتسع للابتوب والمستلزمات اليومية بأناقة.',
      image: unsplash('1584917865442-de89df76afd3'),
    },
    {
      id: 'crossbody',
      name: 'حقائب كروس عملية',
      slug: 'crossbody',
      description: 'حقائب كروس بودي بحزام مريح وسحاب آمن للخروجات السريعة والسفر.',
      image: unsplash('1548036328-c9fa89d128fa'),
    },
    {
      id: 'backpacks',
      name: 'حقائب ظهر فاخرة',
      slug: 'backpacks',
      description: 'حقائب ظهر عصرية للعمل والجامعة بجيوب مخصصة ومبطنة للأجهزة.',
      image: unsplash('1553062407-98eeb64c6a62'),
    },
    {
      id: 'clutches',
      name: 'كلاتش وسواريه',
      slug: 'clutches',
      description: 'كلاتشات سهرة ومناسبات مرصعة ومطعمة بإكسسوارات ذهبية راقية.',
      image: unsplash('1566150905458-1bf1fc113f0d'),
    },
  ],
  products: [
    {
      id: 'structured-leather-tote-bag',
      slug: 'structured-leather-tote-bag',
      name: 'حقيبة توت جلد بقري طبيعي مبطنة تتسع للابتوب 14 بوصة',
      description: 'تصميم هندسي متماسك لا يفقد شكله مع مقابض مريحة للكتف وسحاب معدني متين يضمن أمان أغراضك.',
      price: 2100,
      comparePrice: 2450,
      images: [unsplash('1584917865442-de89df76afd3')],
      categoryId: 'totes',
      tags: ['حقائب', 'توت', 'جلد طبيعي'],
    },
    {
      id: 'minimalist-crossbody-flap-bag',
      slug: 'minimalist-crossbody-flap-bag',
      name: 'حقيبة كروس بودي جلد ناعم بقفل مغناطيسي وسلسلة ذهبية',
      description: 'حجم مثالي للهاتف والمحفظة والمفاتيح مع حزام قابل للتعديل وألوان نود هادئة تناسب كل الإطلالات.',
      price: 1350,
      comparePrice: 1600,
      images: [unsplash('1548036328-c9fa89d128fa')],
      categoryId: 'crossbody',
      tags: ['كروس', 'حقيبة', 'يومي'],
    },
    {
      id: 'urban-waterproof-laptop-backpack',
      slug: 'urban-waterproof-laptop-backpack',
      name: 'حقيبة ظهر عصرية مقاومة للماء مع جيب لابتوب مبطن 15.6',
      description: 'ظهر شبكي مسامي للتهوية ومقاومة التعرق، مخرج USB خارجي وجيوب سرية للأمان أثناء التنقل.',
      price: 1150,
      comparePrice: 1400,
      images: [unsplash('1553062407-98eeb64c6a62')],
      categoryId: 'backpacks',
      tags: ['باك باك', 'ظهر', 'لابتوب'],
    },
    {
      id: 'satin-evening-clutch',
      slug: 'satin-evening-clutch',
      name: 'حقيبة كلاتش سواريه ساتان فاخر بقفل مرصع بالكريستال',
      description: 'إكسسوار راقٍ للمناسبات المسائية والأفراح مع سلسلة كتف داخلية قابلة للإزالة.',
      price: 850,
      comparePrice: 1050,
      images: [unsplash('1566150905458-1bf1fc113f0d')],
      categoryId: 'clutches',
      tags: ['كلاتش', 'سواريه', 'مناسبات'],
    },
  ],
};

export const BEAUTY_SKINCARE_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'serums',
      name: 'سيرومات وعلاجات مركزة',
      slug: 'serums',
      description: 'سيرومات حمض الهيالورونيك وفيتامين سي والنياسيناميد لنضارة وتوحيد البشرة.',
      image: unsplash('1620916566398-39f1143ab7be'),
    },
    {
      id: 'moisturizers',
      name: 'مرطبات وترميم الحاجز',
      slug: 'moisturizers',
      description: 'كريمات سيراميد وببتيدات لترطيب عميق وحماية حاجز البشرة الواقي.',
      image: unsplash('1556228720-195a672e8a03'),
    },
    {
      id: 'cleansers',
      name: 'غسول ومزيلات مكياج',
      slug: 'cleansers',
      description: 'غسول رغوي وجل لطيف ينظف المسام بعمق بدون تجريد البشرة من ترطيبها الطبيعي.',
      image: unsplash('1571781926291-c477ebfd024b'),
    },
    {
      id: 'suncare',
      name: 'واقيات شمس خفيفة',
      slug: 'suncare',
      description: 'حماية واسعة النطاق SPF 50+ بتركيبة فلويد شفافة بدون لمعان أو أثر أبيض.',
      image: unsplash('1598440947619-2c35fc9aa908'),
    },
  ],
  products: [
    {
      id: 'pure-hyaluronic-acid-b5-serum',
      slug: 'pure-hyaluronic-acid-b5-serum',
      name: 'سيروم حمض الهيالورونيك النقي المركز مع فيتامين B5 (30 مل)',
      description: 'ترطيب ثلاثي الطبقات يملأ الخطوط الدقيقة ويعيد للبشرة مرونتها وإشراقتها الطبيعية خلال أسبوع.',
      price: 480,
      comparePrice: 580,
      images: [unsplash('1620916566398-39f1143ab7be')],
      categoryId: 'serums',
      tags: ['سيروم', 'هيالورونيك', 'نضارة'],
    },
    {
      id: 'barrier-repair-ceramide-cream',
      slug: 'barrier-repair-ceramide-cream',
      name: 'كريم سيراميد مرمم لحاجز البشرة وترطيب مكثف 48 ساعة (50 مل)',
      description: 'تركيبة غنية بالسيراميدات الأساسية والأحماض الدهنية لتهدئة الاحمرار والجفاف وتقوية مناعة الجلد.',
      price: 560,
      comparePrice: 660,
      images: [unsplash('1556228720-195a672e8a03')],
      categoryId: 'moisturizers',
      tags: ['مرطب', 'سيراميد', 'ترميم'],
    },
    {
      id: 'gentle-foaming-cleanser-sensitive',
      slug: 'gentle-foaming-cleanser-sensitive',
      name: 'غسول جل رغوي لطيف للبشرة الحساسة والمختلطة (200 مل)',
      description: 'خالٍ تماماً من الصابون والعطور والكحول، ينقي المسام ويحافظ على توازن درجة الحموضة pH 5.5.',
      price: 340,
      comparePrice: 400,
      images: [unsplash('1571781926291-c477ebfd024b')],
      categoryId: 'cleansers',
      tags: ['غسول', 'بشرة حساسة', 'تنظيف'],
    },
    {
      id: 'invisible-fluid-sunscreen-spf50',
      slug: 'invisible-fluid-sunscreen-spf50',
      name: 'واقي شمس فلويد شفاف فائق الخفة SPF 50+ مقاوم للمياه',
      description: 'امتصاص فوري بدون أي ملمس دهني أو علامات بيضاء، مناسب للاستخدام اليومي تحت المكياج.',
      price: 450,
      comparePrice: 520,
      images: [unsplash('1598440947619-2c35fc9aa908')],
      categoryId: 'suncare',
      tags: ['صن بلوك', 'واقي شمس', 'SPF50'],
    },
  ],
};

export const PRODUCE_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'fruits',
      name: 'فواكه طازجة وموسمية',
      slug: 'fruits',
      description: 'تفاح وموز وبرتقال وفواكه صيفية وشتوية طازجة يومياً من البستان.',
      image: unsplash('1619566636858-adf3ef46400b'),
    },
    {
      id: 'vegetables',
      name: 'خضروات الطهي اليومية',
      slug: 'vegetables',
      description: 'طماطم وخيار وبطاطس وبصل فرز أول طازج جاهز للطبخ والسلطة.',
      image: unsplash('1592924357228-91a4daadcfea'),
    },
    {
      id: 'greens',
      name: 'ورقيات وأعشاب خضراء',
      slug: 'greens',
      description: 'جرجير وبقدونس وشبت وخس كابوتشا طازج مغسول ومنقى بعناية.',
      image: unsplash('1540420773420-3366772f4999'),
    },
    {
      id: 'citrus',
      name: 'موالح وحمضيات طازجة',
      slug: 'citrus',
      description: 'ليمون بلدي وبرتقال عصير ويوسفي سكري غني بفيتامين سي.',
      image: unsplash('1610832958506-aa56368176cf'),
    },
  ],
  products: [
    {
      id: 'fresh-red-apples-1kg',
      slug: 'fresh-red-apples-1kg',
      name: 'تفاح أحمر فاخر سكري مقرمش فرز أول (1 كجم)',
      description: 'محصول طازج بحبات صلبة ومذاق سكري مميز غني بالألياف ومثالي للوجبات الخفيفة والعصائر.',
      price: 75,
      comparePrice: 90,
      images: [unsplash('1619566636858-adf3ef46400b')],
      categoryId: 'fruits',
      tags: ['تفاح', 'فواكه', 'طازج'],
    },
    {
      id: 'organic-farm-tomatoes-1kg',
      slug: 'organic-farm-tomatoes-1kg',
      name: 'طماطم بلدي فرز أول حمراء صلبة من المزرعة (1 كجم)',
      description: 'طماطم طازجة صلبة ممتازة للسلطات والطهي والتسبيك بدون أي مبيدات ضارة.',
      price: 25,
      comparePrice: 30,
      images: [unsplash('1592924357228-91a4daadcfea')],
      categoryId: 'vegetables',
      tags: ['طماطم', 'خضار', 'بلدي'],
    },
    {
      id: 'citrus-valencia-oranges-1kg',
      slug: 'citrus-valencia-oranges-1kg',
      name: 'برتقال عصير صيفي سكري مليء بالعصارة (1 كجم)',
      description: 'حبات مختارة غنية بالعصير الطبيعي وفيتامين سي لإنعاش يومك بكوب عصير طازج.',
      price: 30,
      comparePrice: 38,
      images: [unsplash('1610832958506-aa56368176cf')],
      categoryId: 'citrus',
      tags: ['برتقال', 'عصير', 'موالح'],
    },
    {
      id: 'mixed-fresh-greens-bundle',
      slug: 'mixed-fresh-greens-bundle',
      name: 'باقة ورقيات خضراء طازجة (جرجير، بقدونس، كزبرة، شبت)',
      description: 'حزم خضراء مورقة مقطوفة فجراً ومحفوظة بعناية لتزيين مائدتك وسلطاتك اليومية.',
      price: 15,
      comparePrice: 20,
      images: [unsplash('1540420773420-3366772f4999')],
      categoryId: 'greens',
      tags: ['ورقيات', 'جرجير', 'خضرة'],
    },
  ],
};

export const CAFE_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'specialty-coffee',
      name: 'قهوة مختصة وإسبريسو',
      slug: 'specialty-coffee',
      description: 'محاصيل بن مختصة V60 وفلات وايت وإسبريسو محمص طازجاً بدرجات متوازنة.',
      image: unsplash('1501339847302-ac426a4a7cbb'),
    },
    {
      id: 'bakery',
      name: 'مخبوزات وكرواسون فرنسي',
      slug: 'bakery',
      description: 'كرواسون زبدة مورق، دانماركي بالتوت، وكوكيز شوكولاتة مخبوز يومياً.',
      image: unsplash('1555507036-ab1f4038808a'),
    },
    {
      id: 'iced-drinks',
      name: 'مشروبات مثلجة وماتشا',
      slug: 'iced-drinks',
      description: 'آيس سبانش لاتيه، ماتشا يابانية فاخرة، وشاي مثلج بالفواكه المنعشة.',
      image: unsplash('1536256263959-770b48d82b0a'),
    },
    {
      id: 'breakfast',
      name: 'فطور وتوست خفيف',
      slug: 'breakfast',
      description: 'توست ساوردو بالأفوكادو والبيض البوشيه وساندوتشات كافيهات مميزة.',
      image: unsplash('1525351484163-7529414344d8'),
    },
  ],
  products: [
    {
      id: 'specialty-v60-ethiopian-coffee',
      slug: 'specialty-v60-ethiopian-coffee',
      name: 'قهوة مختصة V60 محصول إثيوبي فاخر (إيحاءات ياسمين وفواكه)',
      description: 'تقطير يدوي احترافي بماء متوازن وحبوب بن طازجة التحميص لمذاق نقي ومعقد.',
      price: 120,
      comparePrice: 140,
      images: [unsplash('1501339847302-ac426a4a7cbb')],
      categoryId: 'specialty-coffee',
      tags: ['قهوة مختصة', 'V60', 'كافيه'],
    },
    {
      id: 'butter-croissant-almond-french',
      slug: 'butter-croissant-almond-french',
      name: 'كرواسون فرنسي بالزبدة الطبيعية محشو ومغطى باللوز المقرمش',
      description: 'طبقات مورقة هشة ومقرمشة ومحشوة بكريمة اللوز الغنية مع رشة سكر بودرة خفيفة.',
      price: 75,
      comparePrice: 90,
      images: [unsplash('1555507036-ab1f4038808a')],
      categoryId: 'bakery',
      tags: ['كرواسون', 'مخبوزات', 'حلويات'],
    },
    {
      id: 'ceremonial-iced-matcha-latte',
      slug: 'ceremonial-iced-matcha-latte',
      name: 'آيس ماتشا لاتيه احتفالية يابانية بحليب الشوفان أو اللوز',
      description: 'بودرة ماتشا أوغانيك يابانية نقية مخفوقة بالفرشاة التقليدية ومقدمة مع حليبك المفضل ومكعبات الثلج.',
      price: 135,
      comparePrice: 155,
      images: [unsplash('1536256263959-770b48d82b0a')],
      categoryId: 'iced-drinks',
      tags: ['ماتشا', 'مشروبات باردة', 'لاتيه'],
    },
    {
      id: 'avocado-sourdough-poached-egg',
      slug: 'avocado-sourdough-poached-egg',
      name: 'توست ساوردو بالأفوكادو المهروس والبيض البوشيه ورقائق الفلفل',
      description: 'خبز ساوردو مخمر طبيعياً ومحمص مع هريس أفوكادو طازج، بيضتان بوشيه طريتان وبذور الشيا والجرجير.',
      price: 165,
      comparePrice: 195,
      images: [unsplash('1525351484163-7529414344d8')],
      categoryId: 'breakfast',
      tags: ['فطور', 'ساوردو', 'أفوكادو'],
    },
  ],
};

export const WOODMART_ORGANIC_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'ice-cream',
      name: 'آيس كريم فواكه',
      slug: 'ice-cream',
      description: 'آيس كريم فواكه طبيعي 100% بدون سكر مضاف أو ألوان صناعية.',
      image: '/assets/themes/tpl-064-mazra3a-produce/banner-berry-icecream.jpg',
    },
    {
      id: 'fruit-tea',
      name: 'شاي فواكه',
      slug: 'fruit-tea',
      description: 'خلطات شاي فواكه وأعشاب طبيعية مجففة بالشمس غنية بمضادات الأكسدة.',
      image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-tea.jpg',
    },
    {
      id: 'fruit-jam',
      name: 'مربى طبيعية',
      slug: 'fruit-jam',
      description: 'مربى فواكه عضوية محضّرة على نار هادئة بنسبة فاكهة طبيعية عالية.',
      image: '/assets/themes/tpl-064-mazra3a-produce/prod-berry-jam.jpg',
    },
    {
      id: 'juice',
      name: 'عصائر طازجة',
      slug: 'juice',
      description: 'عصائر طبيعية معصورة على البارد يومياً في عبوات زجاجية محكمة.',
      image: '/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-juice.jpg',
    },
    {
      id: 'powder',
      name: 'بودرة سوبرفود',
      slug: 'powder',
      description: 'مساحيق فواكه وأوراق عضوية نقية لتعزيز المناعة والنشاط اليومي.',
      image: '/assets/themes/tpl-064-mazra3a-produce/how-it-works-superfood.jpg',
    },
  ],
  products: [
    {
      id: 'wm-organic-apple-sorbet',
      slug: 'wm-organic-apple-sorbet',
      name: 'آيس كريم التفاح الأخضر العضوي (460 جم)',
      description: 'سوربيه فواكه طبيعي 100% من التفاح الأخضر والكمثرى العضوية بدون سكر مضاف أو مواد حافظة.',
      price: 185,
      comparePrice: 220,
      images: ['/assets/themes/tpl-064-mazra3a-produce/hero-apple-icecream.jpg'],
      categoryId: 'ice-cream',
      tags: ['آيس كريم فواكه', 'أورجانيك', 'بدون سكر'],
    },
    {
      id: 'wm-organic-berry-sorbet',
      slug: 'wm-organic-berry-sorbet',
      name: 'آيس كريم التوت والفراولة الطبيعي (460 جم)',
      description: 'مزيج غني من الفراولة وتوت العليق والتوت الأزرق العضوي بـ 135 سعرة حرارية فقط.',
      price: 195,
      comparePrice: 230,
      images: ['/assets/themes/tpl-064-mazra3a-produce/banner-berry-icecream.jpg'],
      categoryId: 'ice-cream',
      tags: ['آيس كريم فواكه', 'توت', 'أورجانيك'],
    },
    {
      id: 'wm-organic-blend-apricot',
      slug: 'wm-organic-blend-apricot',
      name: 'مشروب الفواكه الطبيعي — مشمش وأناناس (300 مل)',
      description: 'عصير طبيعي معصور على البارد من المشمش والأناناس والتفاح الأخضر في عبوة زجاجية.',
      price: 95,
      comparePrice: 115,
      images: ['/assets/themes/tpl-064-mazra3a-produce/spotlight-blend-drink.jpg'],
      categoryId: 'juice',
      tags: ['عصائر طازجة', 'معصور على البارد', 'أورجانيك'],
    },
    {
      id: 'wm-organic-orange-juice',
      slug: 'wm-organic-orange-juice',
      name: 'عصير البرتقال البلدي المعصور على البارد (500 مل)',
      description: 'عصير برتقال طبيعي طازج 100% غني بفيتامين سي بدون أي إضافات أو سكريات.',
      price: 85,
      comparePrice: 105,
      images: ['/assets/themes/tpl-064-mazra3a-produce/hero-orange-juice.jpg'],
      categoryId: 'juice',
      tags: ['عصائر طازجة', 'برتقال', 'فيتامين سي'],
    },
    {
      id: 'wm-organic-hibiscus-tea',
      slug: 'wm-organic-hibiscus-tea',
      name: 'شاي الفواكه والكركديه والتفاح المجفف (150 جم)',
      description: 'توليفة عطرية من بتلات الكركديه وقطع التفاح والقرفة الطبيعية لمذاق منعش ساخن أو مثلج.',
      price: 145,
      comparePrice: 170,
      images: ['/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-tea.jpg'],
      categoryId: 'fruit-tea',
      tags: ['شاي فواكه', 'أعشاب', 'أورجانيك'],
    },
    {
      id: 'wm-organic-citrus-chamomile-tea',
      slug: 'wm-organic-citrus-chamomile-tea',
      name: 'شاي الحمضيات والبابونج بالعسل الطبيعي (120 جم)',
      description: 'أزهار البابونج العضوي مع قشر الليمون الطبيعي لتهدئة الأعصاب وتحسين الهضم.',
      price: 135,
      comparePrice: 160,
      images: ['/assets/themes/tpl-064-mazra3a-produce/mosaic-citrus-tea.jpg'],
      categoryId: 'fruit-tea',
      tags: ['شاي فواكه', 'حمضيات', 'بابونج'],
    },
    {
      id: 'wm-organic-raspberry-jam',
      slug: 'wm-organic-raspberry-jam',
      name: 'مربى التوت الأحمر العضوي بقطع الفاكهة (350 جم)',
      description: 'مربى توت وفراولة عضوية بنسبة 75% فاكهة طبيعية محلاة بعصير العنب الطبيعي.',
      price: 125,
      comparePrice: 150,
      images: ['/assets/themes/tpl-064-mazra3a-produce/prod-berry-jam.jpg'],
      categoryId: 'fruit-jam',
      tags: ['مربى طبيعية', 'توت', 'فطور'],
    },
    {
      id: 'wm-organic-superfood-greens',
      slug: 'wm-organic-superfood-greens',
      name: 'بودرة السوبرفود الخضراء العضوية — مورينجا وسبيرولينا (250 جم)',
      description: 'مسحوق عضوي نقي غني بمضادات الأكسدة والكلوروفيل لإضافته إلى السموذي والعصائر اليومية.',
      price: 265,
      comparePrice: 310,
      images: ['/assets/themes/tpl-064-mazra3a-produce/how-it-works-superfood.jpg'],
      categoryId: 'powder',
      tags: ['بودرة سوبرفود', 'مناعة', 'أورجانيك'],
    },
    {
      id: 'wm-organic-kiwi-green-juice',
      slug: 'wm-organic-kiwi-green-juice',
      name: 'عصير الكيوي والتفاح الأخضر والنعناع (500 مل)',
      description: 'مزيج ديتوكس طبيعي منعش من الكيوي الطازج والتفاح الأخضر وأوراق النعناع البلدي.',
      price: 110,
      comparePrice: 130,
      images: ['/assets/themes/tpl-064-mazra3a-produce/mosaic-fruit-juice.jpg'],
      categoryId: 'juice',
      tags: ['عصائر طازجة', 'ديتوكس', 'كيوي'],
    },
    {
      id: 'wm-organic-mixed-berries-pack',
      slug: 'wm-organic-mixed-berries-pack',
      name: 'باقة التوت والفراولة العضوية الطازجة (500 جم)',
      description: 'تشكيلة يومية طازجة من الفراولة والتوت الأزرق وتوت العليق مقطوفة فجراً من المزرعة.',
      price: 165,
      comparePrice: 195,
      images: ['/assets/themes/tpl-064-mazra3a-produce/mosaic-berries.jpg'],
      categoryId: 'fruit-jam',
      tags: ['توت', 'فواكه طازجة', 'مربى طبيعية'],
    },
    {
      id: 'wm-organic-exotic-dried-fruits',
      slug: 'wm-organic-exotic-dried-fruits',
      name: 'فواكه استوائية مجففة بالشمس — مانجو وتين ودراجون (300 جم)',
      description: 'شرائح فواكه استوائية طبيعية مجففة بدون كبريت أو سكر مضاف لوجبة خفيفة صحية.',
      price: 175,
      comparePrice: 210,
      images: ['/assets/themes/tpl-064-mazra3a-produce/hero-exotic-fruits.jpg'],
      categoryId: 'powder',
      tags: ['فواكه مجففة', 'بودرة سوبرفود', 'سناك صحي'],
    },
    {
      id: 'wm-organic-red-apples-crate',
      slug: 'wm-organic-red-apples-crate',
      name: 'تفاح أحمر عضوي فرز أول من المزرعة (1 كجم)',
      description: 'تفاح عضوي مقرمش ومذاق سكري طبيعي خالٍ تماماً من المبيدات الكيميائية.',
      price: 75,
      comparePrice: 90,
      images: [unsplash('1619566636858-adf3ef46400b')],
      categoryId: 'ice-cream',
      tags: ['تفاح', 'فواكه طازجة', 'أورجانيك'],
    },
  ],
};

/**
 * English product/category copy for the WoodMart Organic preview.
 * Kept as an overlay so the Arabic catalog remains the single source of
 * truth for ids, prices, imagery, and links.
 */
const WOODMART_ORGANIC_EN_CATEGORIES: Record<string, { name: string; description: string }> = {
  'ice-cream': {
    name: 'Fruit Ice Cream',
    description: '100% natural fruit ice cream with no added sugar or artificial colors.',
  },
  'fruit-tea': {
    name: 'Fruit Tea',
    description: 'Sun-dried fruit and herbal tea blends rich in natural antioxidants.',
  },
  'fruit-jam': {
    name: 'Natural Jam',
    description: 'Organic fruit jam slow-cooked with a high natural fruit ratio.',
  },
  juice: {
    name: 'Fresh Juices',
    description: 'Cold-pressed natural juices bottled fresh every day in sealed glass.',
  },
  powder: {
    name: 'Superfood Powder',
    description: 'Pure organic fruit and leaf powders for daily immunity and energy.',
  },
};

const WOODMART_ORGANIC_EN_PRODUCTS: Record<
  string,
  { name: string; description: string; tags: string[] }
> = {
  'wm-organic-apple-sorbet': {
    name: 'Green Apple Organic Ice Cream (460 g)',
    description:
      '100% natural fruit sorbet made from organic green apples and pears with no added sugar or preservatives.',
    tags: ['Fruit Ice Cream', 'Organic', 'Sugar-Free'],
  },
  'wm-organic-berry-sorbet': {
    name: 'Berry & Strawberry Natural Ice Cream (460 g)',
    description:
      'A rich blend of organic strawberries, raspberries, and blueberries with only 135 calories.',
    tags: ['Fruit Ice Cream', 'Berries', 'Organic'],
  },
  'wm-organic-blend-apricot': {
    name: 'Natural Fruit Blend Drink — Apricot & Pineapple (300 ml)',
    description:
      'Cold-pressed natural juice of apricot, pineapple, and green apple in a glass bottle.',
    tags: ['Fresh Juices', 'Cold-Pressed', 'Organic'],
  },
  'wm-organic-orange-juice': {
    name: 'Cold-Pressed Fresh Orange Juice (500 ml)',
    description:
      '100% fresh natural orange juice rich in vitamin C with no additives or added sugar.',
    tags: ['Fresh Juices', 'Orange', 'Vitamin C'],
  },
  'wm-organic-hibiscus-tea': {
    name: 'Hibiscus & Dried Apple Fruit Tea (150 g)',
    description:
      'An aromatic blend of hibiscus petals, apple pieces, and natural cinnamon for a refreshing hot or iced drink.',
    tags: ['Fruit Tea', 'Herbal', 'Organic'],
  },
  'wm-organic-citrus-chamomile-tea': {
    name: 'Citrus & Chamomile Tea with Natural Honey (120 g)',
    description:
      'Organic chamomile flowers with natural lemon peel to soothe and support digestion.',
    tags: ['Fruit Tea', 'Citrus', 'Chamomile'],
  },
  'wm-organic-raspberry-jam': {
    name: 'Organic Red Berry Jam with Fruit Pieces (350 g)',
    description:
      'Organic berry and strawberry jam with 75% natural fruit, sweetened with natural grape juice.',
    tags: ['Natural Jam', 'Berries', 'Breakfast'],
  },
  'wm-organic-superfood-greens': {
    name: 'Organic Green Superfood Powder — Moringa & Spirulina (250 g)',
    description:
      'Pure organic powder rich in antioxidants and chlorophyll for smoothies and daily juices.',
    tags: ['Superfood Powder', 'Immunity', 'Organic'],
  },
  'wm-organic-kiwi-green-juice': {
    name: 'Kiwi, Green Apple & Mint Juice (500 ml)',
    description:
      'A refreshing natural detox blend of fresh kiwi, green apple, and fresh mint leaves.',
    tags: ['Fresh Juices', 'Detox', 'Kiwi'],
  },
  'wm-organic-mixed-berries-pack': {
    name: 'Fresh Organic Berry & Strawberry Pack (500 g)',
    description:
      'A fresh daily selection of strawberries, blueberries, and raspberries picked at dawn.',
    tags: ['Berries', 'Fresh Fruit', 'Organic'],
  },
  'wm-organic-exotic-dried-fruits': {
    name: 'Sun-Dried Exotic Fruits — Mango, Fig & Dragon Fruit (300 g)',
    description:
      'Naturally sun-dried tropical fruit slices with no sulfur or added sugar for a healthy snack.',
    tags: ['Dried Fruit', 'Superfood Powder', 'Healthy Snack'],
  },
  'wm-organic-red-apples-crate': {
    name: 'Organic Red Apples, Premium Grade (1 kg)',
    description:
      'Crisp organic apples with natural sweetness, completely free of chemical pesticides.',
    tags: ['Apples', 'Fresh Fruit', 'Organic'],
  },
};

export const STATIONERY_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'books',
      name: 'كتب وروايات',
      slug: 'books',
      description: 'طبعات أصلية مختارة بعناية — روايات وأدب وكتاب مرجعي.',
      image: unsplash('1544947950-fa07a98d237f'),
    },
    {
      id: 'notebooks',
      name: 'دفاتر وأجندات',
      slug: 'notebooks',
      description: 'ورق ٨٠ جرام وتغليف يتحمّل الاستخدام اليومي.',
      image: unsplash('1512820790803-83ca734da794'),
    },
    {
      id: 'pens',
      name: 'أقلام وكتابة',
      slug: 'pens',
      description: 'أقلام حبر وأطقم مكتبية للكتابة الطويلة.',
      image: unsplash('1519682337058-a94d519337bc'),
    },
    {
      id: 'school',
      name: 'مستلزمات مدرسية',
      slug: 'school',
      description: 'بوكسات ومستلزمات جاهزة لأول يوم دراسة.',
      image: unsplash('1456513080510-7bf3a84b82f8'),
    },
  ],
  products: [
    {
      id: 'nile-road-novel',
      slug: 'nile-road-novel',
      name: 'رواية «سكة النيل» — طبعة أصلية',
      description: 'رواية عربية معاصرة، ورق شمواه ٨٠ جرام وغلاف مقوى، ٣٢٠ صفحة.',
      price: 220,
      comparePrice: 260,
      images: [unsplash('1544947950-fa07a98d237f')],
      categoryId: 'books',
      tags: ['رواية', 'أدب', 'كتاب'],
    },
    {
      id: 'fast-reading-guide',
      slug: 'fast-reading-guide',
      name: 'دليل القراءة السريعة — نسخة مشروحة',
      description: 'كتاب عملي بتمارين يومية لتحسين سرعة القراءة والاستيعاب.',
      price: 180,
      comparePrice: 210,
      images: [unsplash('1497633762265-9d179a990aa6')],
      categoryId: 'books',
      tags: ['تطوير', 'قراءة', 'كتاب'],
    },
    {
      id: 'wire-notebook-a5',
      slug: 'wire-notebook-a5',
      name: 'دفتر سلك A5 — ورق ٨٠ جرام',
      description: '١٢٠ ورقة مسطرة، غلاف كرتوني مقوى، يفتح مسطح تمامًا.',
      price: 55,
      comparePrice: 70,
      images: [unsplash('1512820790803-83ca734da794')],
      categoryId: 'notebooks',
      tags: ['دفتر', 'ورق', 'مدرسة'],
    },
    {
      id: 'linen-year-agenda',
      slug: 'linen-year-agenda',
      name: 'أجندة سنوية بغلاف كتان',
      description: 'أجندة ٣٦٥ يوم بفواصل شهرية وصفحة ملاحظات أسبوعية.',
      price: 240,
      comparePrice: 295,
      images: [unsplash('1543002588-bfa74002ed7e')],
      categoryId: 'notebooks',
      tags: ['أجندة', 'تنظيم', 'هدية'],
    },
    {
      id: 'gel-pen-set-6',
      slug: 'gel-pen-set-6',
      name: 'طقم أقلام جل ٦ قطع',
      description: 'حبر سريع الجفاف، سن ٠.٧ مم، ألوان أساسية للكتابة والتحشير.',
      price: 90,
      comparePrice: 110,
      images: [unsplash('1519682337058-a94d519337bc')],
      categoryId: 'pens',
      tags: ['أقلام', 'كتابة', 'مكتب'],
    },
    {
      id: 'metal-fountain-pen-case',
      slug: 'metal-fountain-pen-case',
      name: 'قلم حبر معدني مع علبة إهداء',
      description: 'جسم معدني مصقول، خرطوشة قابلة للتغيير، وعلبة هدية.',
      price: 320,
      comparePrice: 380,
      images: [unsplash('1456513080510-7bf3a84b82f8')],
      categoryId: 'pens',
      tags: ['قلم حبر', 'هدية', 'مكتب'],
    },
    {
      id: 'school-starter-box',
      slug: 'school-starter-box',
      name: 'بوكس مستلزمات مدرسية كامل',
      description: 'كشاكيل ودفاتر وأقلام ومسطرة ومبراة في بوكس واحد.',
      price: 260,
      comparePrice: 320,
      images: [unsplash('1456513080510-7bf3a84b82f8')],
      categoryId: 'school',
      tags: ['مدرسة', 'بوكس', 'مستلزمات'],
    },
    {
      id: 'light-school-backpack',
      slug: 'light-school-backpack',
      name: 'شنطة مدرسية خفيفة',
      description: 'قماش مقاوم للماء، جيب لاب توب ١٤ بوصة، وحمالات مبطنة.',
      price: 450,
      comparePrice: 520,
      images: [unsplash('1583485088034-697b5bc54ccd')],
      categoryId: 'school',
      tags: ['شنطة', 'مدرسة', 'مستلزمات'],
    },
  ],
};

// 085–088 (قطع غيار سيارات): كانت بترجع FASHION_CATALOG (منتجات نسائية على قالب
// قطع غيار). الكتالوج ده بيغطي الـ٦ أقسام اللي القوالب نفسها بتشاور عليها في
// لينكات /shop?category=... و categoryTitles: brakes · filters · oils · ignition ·
// suspension · tires — والصور من أصول قالب 087 نفسها (متاحة لكل القوالب).
const AUTOMOTIVE_ASSET_BASE = '/assets/themes/tpl-087-souq-auto-market';

export const AUTOMOTIVE_CATALOG: ArchetypeCatalog = {
  categories: [
    {
      id: 'brakes',
      name: 'فرامل',
      nameEn: 'Brakes',
      slug: 'brakes',
      description: 'أقراص وتيل فرامل أمامي وخلفي بمقاسات المصنع.',
      image: `${AUTOMOTIVE_ASSET_BASE}/p-brake-disc-1.jpg`,
    },
    {
      id: 'filters',
      name: 'فلاتر',
      nameEn: 'Filters',
      slug: 'filters',
      description: 'فلاتر هواء وزيت وتكييف بأرقام OEM.',
      image: `${AUTOMOTIVE_ASSET_BASE}/p-air-filter-1.jpg`,
    },
    {
      id: 'oils',
      name: 'زيوت وسوائل',
      nameEn: 'Oils & Fluids',
      slug: 'oils',
      description: 'زيوت محرك تخليقية ومعدنية بمواصفات معتمدة.',
      image: `${AUTOMOTIVE_ASSET_BASE}/p-oil-1.jpg`,
    },
    {
      id: 'ignition',
      name: 'كهرباء وإشعال',
      nameEn: 'Ignition & Electrical',
      slug: 'ignition',
      description: 'بوجيهات وموبينة وحساسات إشعال.',
      image: `${AUTOMOTIVE_ASSET_BASE}/p-spark-plugs-1.jpg`,
    },
    {
      id: 'suspension',
      name: 'تعليق ومساعدين',
      nameEn: 'Suspension',
      slug: 'suspension',
      description: 'مساعدين وسوست وقطع تعليق أمامي وخلفي.',
      image: `${AUTOMOTIVE_ASSET_BASE}/p-shock-1.jpg`,
    },
    {
      id: 'tires',
      name: 'إطارات وجنوط',
      nameEn: 'Tires & Wheels',
      slug: 'tires',
      description: 'إطارات بمقاسات شائعة ضمان سنة ضد عيوب الصناعة.',
      image: `${AUTOMOTIVE_ASSET_BASE}/p-tire-1.jpg`,
    },
  ],
  products: [
    {
      id: 'brake-pads-ceramic',
      slug: 'brake-pads-ceramic',
      name: 'طقم فحمات فرامل سيراميك — أمامي',
      description: 'طقم ٤ فحمات سيراميك بمستوى ضوضاء منخفض ومقاومة حرارة عالية، مع ملحقات التركيب.',
      price: 1250,
      comparePrice: 1450,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-brake-pads-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-brake-pads-2.jpg`,
      ],
      categoryId: 'brakes',
      tags: ['فرامل', 'سيراميك', 'أمامي'],
    },
    {
      id: 'brake-disc-front-pair',
      slug: 'brake-disc-front-pair',
      name: 'زوج أقراص فرامل أمامية مهوّاة',
      description: 'قرصان مهوّيان ٢٨٠ مم بطبقة ضد الصدأ — للتركيب على المحور الأمامي.',
      price: 2450,
      comparePrice: 2800,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-brake-disc-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-brake-disc-2.jpg`,
      ],
      categoryId: 'brakes',
      tags: ['فرامل', 'أقراص', 'أمامي'],
    },
    {
      id: 'air-filter-panel',
      slug: 'air-filter-panel',
      name: 'فلتر هواء بمقاس المصنع',
      description: 'ورق مُلبّد بطبقتين وترشيح ٩٩٪ — يتغير كل ١٥ ألف كم.',
      price: 380,
      comparePrice: 440,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-air-filter-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-air-filter-2.jpg`,
      ],
      categoryId: 'filters',
      tags: ['فلاتر', 'هواء', 'OEM'],
    },
    {
      id: 'engine-oil-5w30-4l',
      slug: 'engine-oil-5w30-4l',
      name: 'زيت محرك تخليقي 5W-30 — ٤ لتر',
      description: 'زيت تخليقي بالكامل بمواصفات API SP و ACEA C3 — مناسب للبنزين والديزل الحديث.',
      price: 1450,
      comparePrice: 1650,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-oil-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-oil-2.jpg`,
      ],
      categoryId: 'oils',
      tags: ['زيوت', '5W-30', 'تخليقي'],
    },
    {
      id: 'spark-plugs-iridium-set',
      slug: 'spark-plugs-iridium-set',
      name: 'طقم بوجيهات إيريديوم — ٤ قطع',
      description: 'سن إيريديوم بعمر افتراضي ٦٠ ألف كم واحتراق أنظف واستهلاك أقل.',
      price: 620,
      comparePrice: 720,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-spark-plugs-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-spark-plugs-2.jpg`,
      ],
      categoryId: 'ignition',
      tags: ['بوجيهات', 'إشعال', 'إيريديوم'],
    },
    {
      id: 'rear-shock-absorber-pair',
      slug: 'rear-shock-absorber-pair',
      name: 'زوج مساعدين خلفي — غاز',
      description: 'مساعدان بغاز مضغوط لثبات أعلى على المطبات، ضمان ٦ شهور.',
      price: 2900,
      comparePrice: 3300,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-shock-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-shock-2.jpg`,
      ],
      categoryId: 'suspension',
      tags: ['مساعدين', 'خلفي', 'تعليق'],
    },
    {
      id: 'front-coil-spring-pair',
      slug: 'front-coil-spring-pair',
      name: 'زوج سوستة (ياي) أمامي',
      description: 'سوستتان أماميتان بارتفاع المصنع ومقاومة أعلى للصدا.',
      price: 1150,
      comparePrice: 1350,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-spring-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-spring-2.jpg`,
      ],
      categoryId: 'suspension',
      tags: ['سوست', 'أمامي', 'تعليق'],
    },
    {
      id: 'tire-205-55-r16',
      slug: 'tire-205-55-r16',
      name: 'إطار 205/55 R16 — صيفي',
      description: 'إطار صيفي بمزيج مقاوم للحرارة وضمان سنة ضد عيوب الصناعة.',
      price: 1850,
      comparePrice: 2100,
      images: [
        `${AUTOMOTIVE_ASSET_BASE}/p-tire-1.jpg`,
        `${AUTOMOTIVE_ASSET_BASE}/p-tire-2.jpg`,
      ],
      categoryId: 'tires',
      tags: ['إطارات', 'R16', 'صيفي'],
    },
  ],
};

export const localizeArchetypeCatalog = (
  catalog: ArchetypeCatalog,
  themeId: string,
  locale: 'ar' | 'en',
): ArchetypeCatalog => {
  if (locale !== 'en' || themeId.toLowerCase() !== 'tpl-064-mazra3a-produce') {
    return catalog;
  }

  return {
    categories: catalog.categories.map((category) => {
      const translated = WOODMART_ORGANIC_EN_CATEGORIES[category.id];
      return translated ? { ...category, ...translated } : category;
    }),
    products: catalog.products.map((product) => {
      const translated = WOODMART_ORGANIC_EN_PRODUCTS[product.id];
      return translated ? { ...product, ...translated } : product;
    }),
  };
};

export const resolveArchetypeCatalog = (themeId: string): ArchetypeCatalog => {
  const tid = themeId.toLowerCase();

  // The 080–099 templates ship with their own category, but the substring
  // heuristics below are too loose for them: "friendly-craft-stationery"
  // contains `craft` and previewed a bookstore with the housewares catalogue,
  // and every other new template fell through to the fashion fallback — which
  // is why all of them showed the same women-fashion products in preview.
  // Resolve the delivered range explicitly, before the fuzzy checks.
  const delivered = /^tpl-(08[0-9]|09[0-9])-/.exec(tid);
  if (delivered) {
    const DELIVERED_CATALOG: Record<string, ArchetypeCatalog> = {
      "080": CAFE_CATALOG, // حلويات ومخبوزات
      "081": PETS_CATALOG,
      "082": PETS_CATALOG,
      "083": PETS_CATALOG,
      "084": PETS_CATALOG,
      "085": AUTOMOTIVE_CATALOG, // قطع غيار سيارات
      "086": AUTOMOTIVE_CATALOG,
      "087": AUTOMOTIVE_CATALOG,
      "088": AUTOMOTIVE_CATALOG,
      "089": SPORTS_CATALOG,
      "090": SPORTS_CATALOG,
      "091": SPORTS_CATALOG,
      "092": SPORTS_CATALOG,
      "093": STATIONERY_CATALOG,
      "094": STATIONERY_CATALOG,
      "095": STATIONERY_CATALOG,
      "096": STATIONERY_CATALOG,
      "097": GIFTS_CATALOG,
      "098": GIFTS_CATALOG,
      "099": GIFTS_CATALOG,
    };
    const catalog = DELIVERED_CATALOG[delivered[1]];
    if (catalog) return catalog;
  }

  // The ids of tpl-041 and tpl-051 still say mobiles and furniture, but the themes are
  // SPARK fashion and Layan beauty.
  if (tid.startsWith('tpl-041')) {
    return SPARK_CATALOG;
  }
  if (tid.startsWith('tpl-051') || tid.includes('sadou')) {
    return BEAUTY_SKINCARE_CATALOG;
  }

  if (tid.startsWith('tpl-077') || tid.includes('volt-sports')) {
    return AZIMUTH_CATALOG;
  }

  if (tid.startsWith('tpl-078') || tid.includes('rafiq-pets')) {
    return RUFF_CATALOG;
  }

  if (tid.startsWith('tpl-079') || tid.includes('hadiya-gifts')) {
    return GIFTS_CATALOG;
  }

  if (tid === 'tpl-064-mazra3a-produce') {
    return WOODMART_ORGANIC_CATALOG;
  }
  
  if (tid.includes('pharmacy') || tid.startsWith('tpl-069') || tid.startsWith('tpl-070') || tid.startsWith('tpl-071') || tid.startsWith('tpl-072')) {
    return PHARMACY_CATALOG;
  }
  
  if (tid.includes('produce') || tid.includes('khudra') || tid.includes('bustan') || tid.includes('rawda') || tid.includes('mazra3a') ||
      (tid.startsWith('tpl-06') && parseInt(tid.slice(4, 7) || '0') >= 61 && parseInt(tid.slice(4, 7) || '0') <= 64)) {
    return PRODUCE_CATALOG;
  }

  if (tid.includes('grocery') || 
      (tid.startsWith('tpl-05') && parseInt(tid.slice(4, 7) || '0') >= 57) || 
      (tid.startsWith('tpl-06') && parseInt(tid.slice(4, 7) || '0') <= 60)) {
    return GROCERY_CATALOG;
  }
  
  if (tid === 'tpl-065-qassab-noir') {
    return QASSAB_BUTCHERY_CATALOG;
  }

  if (tid.includes('meat') || tid.includes('butchery') || tid.includes('qassab') ||
      (tid.startsWith('tpl-06') && parseInt(tid.slice(4, 7) || '0') >= 65 && parseInt(tid.slice(4, 7) || '0') <= 68)) {
    return BUTCHERY_CATALOG;
  }

  if (tid.includes('cafe') || tid.startsWith('tpl-074')) {
    return CAFE_CATALOG;
  }
  
  if (tid.includes('dining') || tid.includes('kitchen') || tid.includes('grill') ||
      (tid.startsWith('tpl-07') && parseInt(tid.slice(4, 7) || '0') >= 73 && parseInt(tid.slice(4, 7) || '0') <= 76)) {
    return FOOD_DINING_CATALOG;
  }

  if (tid.includes('kids') || tid.startsWith('tpl-009') || tid.startsWith('tpl-010') || tid.startsWith('tpl-011') || tid.startsWith('tpl-012')) {
    return KIDS_CATALOG;
  }

  if (tid.includes('shoes') || (tid.startsWith('tpl-01') && parseInt(tid.slice(4, 7) || '0') >= 17 && parseInt(tid.slice(4, 7) || '0') <= 20)) {
    return SHOES_CATALOG;
  }

  if (tid.includes('bags') || (tid.startsWith('tpl-02') && parseInt(tid.slice(4, 7) || '0') >= 21 && parseInt(tid.slice(4, 7) || '0') <= 24)) {
    return BAGS_CATALOG;
  }

  if (tid.includes('skincare') || tid.includes('beauty') ||
      (tid.startsWith('tpl-02') && parseInt(tid.slice(4, 7) || '0') >= 29) ||
      (tid.startsWith('tpl-03') && parseInt(tid.slice(4, 7) || '0') <= 36)) {
    return BEAUTY_SKINCARE_CATALOG;
  }
  
  if (tid.includes('perfume') || tid.includes('fragrance') ||
      (tid.startsWith('tpl-02') && parseInt(tid.slice(4, 7) || '0') >= 25 && parseInt(tid.slice(4, 7) || '0') <= 28)) {
    return PERFUME_CATALOG;
  }
  
  if (tid.includes('electronics') || tid.includes('mobiles') || tid.includes('gaming') ||
      (tid.startsWith('tpl-03') && parseInt(tid.slice(4, 7) || '0') >= 37) ||
      tid.startsWith('tpl-04')) {
    return ELECTRONICS_CATALOG;
  }
  
  if (tid.includes('housewares') || tid.includes('craft') || tid === 'marketplace-avenue-ar' ||
      (tid.startsWith('tpl-05') && parseInt(tid.slice(4, 7) || '0') >= 53 && parseInt(tid.slice(4, 7) || '0') <= 56)) {
    return HOUSEWARES_CATALOG;
  }

  if (tid.includes('furniture') ||
      (tid.startsWith('tpl-04') && parseInt(tid.slice(4, 7) || '0') >= 49) ||
      (tid.startsWith('tpl-05') && parseInt(tid.slice(4, 7) || '0') <= 52)) {
    return FURNITURE_CATALOG;
  }

  if (tid.includes('fashion') || tid.includes('modest') || tid.includes('abaya') ||
      tid.startsWith('tpl-001') || tid.startsWith('tpl-002') || tid.startsWith('tpl-003') || tid.startsWith('tpl-004') ||
      tid.startsWith('tpl-013') || tid.startsWith('tpl-014') || tid.startsWith('tpl-015') || tid.startsWith('tpl-016')) {
    return FASHION_CATALOG;
  }

  return FASHION_CATALOG;
};
