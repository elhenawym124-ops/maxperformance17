export const BABY_SHOP_ASSETS = '/assets/themes/tpl-010-multi-department-kids-fashion';

export interface BabyServiceItem {
  title: string;
  description: string;
  icon: string;
  tone: string;
}

export interface BabyCategoryItem {
  title: string;
  countLabel: string;
  link: string;
  tone: string;
  heightClass: string;
}

export interface BabyBlogPost {
  title: string;
  excerpt: string;
  image: string;
  author: string;
  date: string;
  comments: string;
}

export interface BabyTestimonial {
  quote: string;
  name: string;
  role: string;
  avatar: string;
}

export const BABY_SERVICES: BabyServiceItem[] = [
  {
    title: 'عربيات أطفال',
    description: 'عربيات خفيفة وآمنة لكل يوم مع ضمان سنة كاملة.',
    icon: `${BABY_SHOP_ASSETS}/services-icon-1.png`,
    tone: 'text-[var(--baby-service-1)]',
  },
  {
    title: 'خياطة وتعديل',
    description: 'تعديل مقاسات وتركيب قطع الغيار في نفس اليوم.',
    icon: `${BABY_SHOP_ASSETS}/services-icon-2.png`,
    tone: 'text-[var(--baby-service-2)]',
  },
  {
    title: 'سرير خشبي',
    description: 'أسرة خشبية طبيعية بمراتب قطنية مريحة وآمنة.',
    icon: `${BABY_SHOP_ASSETS}/services-icon-3.png`,
    tone: 'text-[var(--baby-service-3)]',
  },
  {
    title: 'لهايات فاخرة',
    description: 'لهايات سيليكون طبي آمنة على لثة الطفل.',
    icon: `${BABY_SHOP_ASSETS}/services-icon-4-opt.png`,
    tone: 'text-[var(--baby-service-4)]',
  },
  {
    title: 'ألعاب صديقة للبيئة',
    description: 'ألعاب خشبية تعليمية تنمي مهارات طفلك.',
    icon: `${BABY_SHOP_ASSETS}/services-icon-5.png`,
    tone: 'text-[var(--baby-service-5)]',
  },
];

export const BABY_CATEGORIES: BabyCategoryItem[] = [
  {
    title: 'أجهزة مراقبة',
    countLabel: '8 منتجات',
    link: '/shop?category=monitors',
    tone: 'bg-[var(--baby-cat-cyan)]',
    heightClass: 'min-h-[13.75rem] md:min-h-[19.375rem]',
  },
  {
    title: 'زجاجات',
    countLabel: '24 منتج',
    link: '/shop?category=bottles',
    tone: 'bg-[var(--baby-cat-pink)]',
    heightClass: 'min-h-[13.75rem] md:min-h-[15.625rem]',
  },
  {
    title: 'عربيات أطفال',
    countLabel: '16 منتج',
    link: '/shop?category=strollers',
    tone: 'bg-[var(--baby-cat-yellow)]',
    heightClass: 'min-h-[13.75rem] md:min-h-[17.5rem]',
  },
  {
    title: 'كراسي طعام',
    countLabel: '12 منتج',
    link: '/shop?category=highchairs',
    tone: 'bg-[var(--baby-cat-green)]',
    heightClass: 'min-h-[13.75rem] md:min-h-[17.5rem]',
  },
  {
    title: 'أطقم مواليد',
    countLabel: '32 منتج',
    link: '/shop?category=baby-sets',
    tone: 'bg-[var(--baby-cat-purple)]',
    heightClass: 'min-h-[13.75rem] md:min-h-[15.5rem]',
  },
  {
    title: 'ألعاب تعليمية',
    countLabel: '48 منتج',
    link: '/shop?category=toys',
    tone: 'bg-[var(--baby-cat-coral)]',
    heightClass: 'min-h-[13.75rem] md:min-h-[19.5rem]',
  },
];

export const BABY_BLOG_POSTS: BabyBlogPost[] = [
  {
    title: 'ألوان طعام آمنة للرضع',
    excerpt:
      'دليل بسيط لاختيار الألوان والمواد الآمنة على بشرة الرضيع، مع نصائح لتجربة أكل هادئة وممتعة.',
    image: `${BABY_SHOP_ASSETS}/16-600x550.jpg`,
    author: 'سارة أحمد',
    date: '22 فبراير 2026',
    comments: '4 تعليقات',
  },
  {
    title: 'اللعب الحسي مع الأطفال',
    excerpt:
      'أنشطة حسية بسيطة بالمنزل تساعد طفلك على الاستكشاف وتقوية المهارات الحركية والدقيقة.',
    image: `${BABY_SHOP_ASSETS}/18-600x550.jpg`,
    author: 'منى حسن',
    date: '18 فبراير 2026',
    comments: '7 تعليقات',
  },
];

export const BABY_TESTIMONIALS: BabyTestimonial[] = [
  {
    quote:
      'طلبت عربية وعربية سفر ووصلوا قبل الميعاد. الخامة ممتازة والتعامل راقي جدًا، وابني مرتاح فيهم.',
    name: 'منة عبد الرحمن',
    role: 'أم لطفلين',
    avatar: `${BABY_SHOP_ASSETS}/testimonial-img.jpg`,
  },
  {
    quote:
      'أول مرة أشتري مستلزمات البيبي أونلاين وأخاف. الحمد لله كل حاجة وصلت زي الصور بالظبط والتغليف محترم.',
    name: 'سارة محمود',
    role: 'أم جديدة',
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&q=80',
  },
  {
    quote:
      'خدمة العملاء ساعدوني أختار المقاس المناسب والمنتج اللي يناسب عمر بنتي. تجربة تستاهل التكرار.',
    name: 'نورهان علي',
    role: 'أم لثلاثة أطفال',
    avatar: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=200&q=80',
  },
];

export const BABY_BRANDS = [1, 2, 3, 4, 5, 6].map(
  (index) => `${BABY_SHOP_ASSETS}/logo-${index}.png`,
);

export const BABY_FALLBACK_TABS = [
  'أجهزة مراقبة',
  'زجاجات',
  'عربيات أطفال',
  'كراسي طعام',
];
