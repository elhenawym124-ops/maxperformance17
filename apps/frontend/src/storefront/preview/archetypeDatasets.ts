// Auto-generated archetype datasets for authentic storefront theme previews
import type { ThemePreviewDataset, ThemePreviewCategory, ThemePreviewProduct } from './themePreviewData';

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
  ],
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
      image: unsplash('1607083206869-4c7672e72a8a'),
    },
    {
      id: 'sets',
      name: 'أطقم كاجوال وأتيليه',
      slug: 'sets',
      description: 'أطقم عملية مريحة مناسبة للعمل والخروجات اليومية.',
      image: unsplash('1596704017254-9b121068fb31'),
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
      images: [unsplash('1596704017254-9b121068fb31')],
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
      images: [unsplash('1607083206869-4c7672e72a8a')],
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

export const resolveArchetypeCatalog = (themeId: string): ArchetypeCatalog => {
  const tid = themeId.toLowerCase();
  
  if (tid.includes('pharmacy') || tid.startsWith('tpl-069') || tid.startsWith('tpl-070') || tid.startsWith('tpl-071') || tid.startsWith('tpl-072')) {
    return PHARMACY_CATALOG;
  }
  
  if (tid.includes('grocery') || tid.includes('produce') || 
      (tid.startsWith('tpl-05') && parseInt(tid.slice(4, 7) || '0') >= 57) || 
      (tid.startsWith('tpl-06') && parseInt(tid.slice(4, 7) || '0') <= 64)) {
    return GROCERY_CATALOG;
  }
  
  if (tid.includes('meat') || tid.includes('butchery') || tid.includes('qassab') ||
      (tid.startsWith('tpl-06') && parseInt(tid.slice(4, 7) || '0') >= 65 && parseInt(tid.slice(4, 7) || '0') <= 68)) {
    return BUTCHERY_CATALOG;
  }
  
  if (tid.includes('dining') || tid.includes('kitchen') || tid.includes('grill') || tid.includes('cafe') ||
      (tid.startsWith('tpl-07') && parseInt(tid.slice(4, 7) || '0') >= 73 && parseInt(tid.slice(4, 7) || '0') <= 76)) {
    return FOOD_DINING_CATALOG;
  }
  
  if (tid.includes('fashion') || tid.includes('modest') || tid.includes('abaya') ||
      tid.startsWith('tpl-001') || tid.startsWith('tpl-002') || tid.startsWith('tpl-003') || tid.startsWith('tpl-004') ||
      tid.startsWith('tpl-013') || tid.startsWith('tpl-014') || tid.startsWith('tpl-015') || tid.startsWith('tpl-016')) {
    return FASHION_CATALOG;
  }
  
  if (tid.includes('kids') || tid.startsWith('tpl-009') || tid.startsWith('tpl-010') || tid.startsWith('tpl-011') || tid.startsWith('tpl-012')) {
    return FASHION_CATALOG;
  }
  
  if (tid.includes('perfume') || tid.includes('beauty') || tid.includes('skincare') || tid.includes('fragrance') ||
      (tid.startsWith('tpl-02') && parseInt(tid.slice(4, 7) || '0') >= 25) ||
      (tid.startsWith('tpl-03') && parseInt(tid.slice(4, 7) || '0') <= 36)) {
    return PERFUME_CATALOG;
  }
  
  if (tid.includes('electronics') || tid.includes('mobiles') || tid.includes('gaming') ||
      (tid.startsWith('tpl-03') && parseInt(tid.slice(4, 7) || '0') >= 37) ||
      tid.startsWith('tpl-04')) {
    return ELECTRONICS_CATALOG;
  }
  
  if (tid.includes('furniture') || tid.includes('housewares') ||
      (tid.startsWith('tpl-04') && parseInt(tid.slice(4, 7) || '0') >= 49) ||
      (tid.startsWith('tpl-05') && parseInt(tid.slice(4, 7) || '0') <= 56)) {
    return FURNITURE_CATALOG;
  }

  return FASHION_CATALOG;
};
