import {
  Monitor,
  Smartphone,
  Apple,
  LucideIcon,
  Laptop,
  Bot,
  Truck,
  Package,
  Puzzle,
  ScanSearch,
  Store,
} from "lucide-react";

export interface DownloadFileSpec {
  id: string;
  label: string;
  size: string;
  sizeBytes?: number;
  url: string;
  extension: string;
  isPrimary?: boolean;
}

export interface DownloadPackage {
  id: string;
  slug: string;
  name: string;
  nameEn: string;
  category: "desktop" | "mobile";
  categoryLabel: string;
  platform: string;
  platformEn: string;
  version: string;
  releaseDate: string;
  icon: LucideIcon;
  summary: string;
  primaryActionLabel: string;
  telemetry: {
    targetSystem: string;
    primarySize: string;
    ramConsumption?: string;
    protocol?: string;
  };
  files: DownloadFileSpec[];
  tags: string[];
  drawerDetails: {
    overview: string;
    features: string[];
    minRequirements: string[];
    recommendedSpecs: string[];
    pairingNotes?: string;
    iosGuide?: {
      step1: string;
      step2: string;
      step3: string;
      step4: string;
    };
    sha256?: string;
    changelog: {
      version: string;
      date: string;
      changes: string[];
    }[];
  };
}

export const DOWNLOAD_PACKAGES: DownloadPackage[] = [
  {
    id: "courier-android-app",
    slug: "maxp-courier-driver-app",
    name: "تطبيق كابتن ومندوب الشحن - MaxP Courier",
    nameEn: "MaxP Courier & Delivery Driver App",
    category: "mobile",
    categoryLabel: "مندوب الشحن",
    platform: "أندرويد (Android 8.0+)",
    platformEn: "Android APK",
    version: "v1.1.1",
    releaseDate: "2026-12",
    icon: Truck,
    summary: "تطبيق أندرويد المستقل لمناديب التوصيل؛ مسح باركود فائق السرعة بالكاميرا، مشاركة الموقع أثناء فتح التطبيق، إثبات التسليم بـ OTP، وحساب عهدة الكاش COD.",
    primaryActionLabel: "تحميل تطبيق المندوب (APK)",
    telemetry: {
      targetSystem: "Android 8.0+ (ARM64 & x86)",
      primarySize: "4.4 MB",
      ramConsumption: "< 35 MB RAM",
    },
    files: [
      {
        id: "courier-apk",
        label: "تطبيق المندوب الرسمي (APK)",
        size: "4.4 MB",
        url: "https://maxp.online/downloads/maxp-courier.apk",
        extension: ".apk",
        isPrimary: true,
      },
      {
        id: "courier-portal-web",
        label: "بوابة المندوب المباشرة (Web View)",
        size: "سحابي",
        url: "https://maxp.online/courier-portal/login",
        extension: "Web",
        isPrimary: false,
      },
    ],
    tags: ["courier", "driver", "android", "apk", "shipping", "delivery", "qr", "barcode", "مندوب", "كابتن", "شحن", "توصيل", "باركود", "أندرويد"],
    drawerDetails: {
      overview: "تطبيق أندرويد مستقل مخصص لمناديب وكباتن أسطول الشحن والتوصيل الميداني، يدعم مسح بوالص الشحن فائق السرعة عبر الكاميرا، والتوجيه الذكي للمحطات عبر الخرائط، وإثبات التسليم بكود OTP وتوقيع المستلم، وتسوية العهدة النقدية اليومية.",
      features: [
        "ماسح باركود بصري بالكاميرا بسرعة 60 إطار في الثانية للتعرف التلقائي على الشحنات.",
        "مشاركة موقع المندوب مع الإدارة أثناء فتح رحلة التوصيل، عند تفعيلها من إعدادات الشركة.",
        "إثبات تسليم آمن بـ OTP وتوقيع المستلم وصورة باب العميل لمنع التسليم الوهمي.",
        "محفظة كاش فورية لعرض العهدة النقدية في جيب المندوب وتوليد QR التوريد للخزينة.",
        "دعم العمل الكامل بدون إنترنت (Offline-First) لمناطق البدروم وانقطاع الشبكة.",
      ],
      minRequirements: [
        "هاتف أندرويد بنظام Android 8.0 Oreo أو أحدث.",
        "كاميرا خلفية مزودة بخاصية التركيز التلقائي لمسح الباركود.",
        "مستشعر GPS لتسجيل إحداثيات التسليم.",
      ],
      recommendedSpecs: [
        "Android 11.0 أو أحدث.",
        "اتصال 4G/5G لمزامنة البيانات اللحظية.",
      ],
      pairingNotes: "يقوم المندوب بتسجيل الدخول السريع برقم هاتفه وكود PIN الخاص به المعتمد من لوحة إدارة الأسطول.",
      changelog: [
        {
          version: "v1.1.0",
          date: "2026-12",
          changes: ["إشعارات على الهاتف عند إسناد وردية توصيل جديدة."],
        },
        {
          version: "v1.0.0",
          date: "2026-11",
          changes: [
            "الإطلاق الرسمي لتطبيق مندوب ماكس بي المستقل للأندرويد.",
            "إضافة ماسح الكاميرا البصري عالي السرعة (60fps) لبوالص الشحن.",
            "دعم التحقق من OTP المستلم وتسجيل عهدة الـ COD اليومية.",
          ],
        },
      ],
    },
  },
  {
    id: "customer-android-app",
    slug: "maxp-shipping-customer-app",
    name: "تطبيق عميل الشحن وتتبع الطرود - MaxP Shipping",
    nameEn: "MaxP Shipping & Customer Tracking App",
    category: "mobile",
    categoryLabel: "شحن وتتبع",
    platform: "أندرويد (Android 8.0+)",
    platformEn: "Android APK",
    version: "v1.1.1",
    releaseDate: "2026-12",
    icon: Package,
    summary: "تطبيق أندرويد للتجار والمستلمين؛ إضافة ومتابعة الطرود، تتبع حالة الشحنة خطوة بخطوة، طلبات البيك أب، وكشوف حسابات الـ COD.",
    primaryActionLabel: "تحميل تطبيق الشحن والعملاء (APK)",
    telemetry: {
      targetSystem: "Android 8.0+ (ARM64 & x86)",
      primarySize: "4.4 MB",
      ramConsumption: "< 30 MB RAM",
    },
    files: [
      {
        id: "customer-apk",
        label: "تطبيق الشحن والعملاء (APK)",
        size: "4.4 MB",
        url: "https://maxp.online/downloads/maxp-customer.apk",
        extension: ".apk",
        isPrimary: true,
      },
      {
        id: "customer-portal-web",
        label: "بوابة التاجر المباشرة (Web View)",
        size: "سحابي",
        url: "https://maxp.online/client-portal/shipping",
        extension: "Web",
        isPrimary: false,
      },
      {
        id: "public-tracking-web",
        label: "تتبع شحنة برقم البوليصة (Track)",
        size: "سحابي",
        url: "https://maxp.online/track",
        extension: "Web",
        isPrimary: false,
      },
    ],
    tags: ["customer", "merchant", "android", "apk", "shipping", "tracking", "pickups", "cod", "عميل", "تاجر", "شحن", "تتبع", "بوليصة", "أندرويد"],
    drawerDetails: {
      overview: "تطبيق متكامل لأصحاب المتاجر والمستلمين، يتيح للتاجر إضافة الشحنات فردياً ومجمعاً وطلب سيارات البيك أب ومتابعة أموال التحصيل، ويتيح للمستلم تتبع حالة شحنته خطوة بخطوة.",
      features: [
        "لوحة متابعة فورية لكافة الشحنات ومراحل التوصيل ونسب التسليم.",
        "تتبع محطات الشحنة وحالتها أول بأول.",
        "كشوف حسابات دورية لمبالغ الدفع عند الاستلام (COD) مع تفاصيل الرسوم وصافي الأرباح.",
        "طباعة بوالص الشحن الحرارية مقاس 4x6 وتصدير بيانات الشحنات.",
        "خدمة ذاتية للمستلم لتأكيد الاستلام أو طلب تغيير موعد التسليم.",
      ],
      minRequirements: [
        "هاتف أندرويد بنظام Android 8.0 Oreo أو أحدث.",
        "ذاكرة عشوائية (RAM) 500 MB فارغة.",
      ],
      recommendedSpecs: [
        "Android 11.0 أو أحدث.",
      ],
      pairingNotes: "يدخل التاجر بحساب متجره، أو يدخل المشتري برقم هاتفه أو رقم البوليصة لمتابعة الشحنات.",
      changelog: [
        {
          version: "v1.1.1",
          date: "2026-12",
          changes: ["زر الدخول بدون كود المؤسسة يفتح البوابة المختارة."],
        },
        {
          version: "v1.1.0",
          date: "2026-12",
          changes: ["إشعارات على الهاتف بتحديثات الشحنات."],
        },
        {
          version: "v1.0.0",
          date: "2026-11",
          changes: [
            "الإطلاق الرسمي لتطبيق ماكس بي للشحن والعملاء على أندرويد.",
            "دعم الروابط العميقة (Deep Links) لفتح تتبع الشحنة فوراً من واتساب.",
            "ربط كشوف الحسابات والتسويات المالية للتحصيل COD.",
          ],
        },
      ],
    },
  },
  {
    id: "windows-agent-studio",
    slug: "maxp-agent-studio",
    name: "MaxP Agent Studio - مساحة محادثة وكلاء شركتك",
    nameEn: "MaxP Agent Studio — Desktop AI Agents Chat & Approvals",
    category: "desktop",
    categoryLabel: "سطح المكتب (AI)",
    platform: "ويندوز (Windows 10 / 11 x64)",
    platformEn: "Windows 64-bit",
    version: "v3.4.0",
    releaseDate: "2026-12",
    icon: Bot,
    summary: "مركز قيادة سطح المكتب لوكلاء شركاتك: محادثة بث حي، شاشة اليوم، صندوق قرارات موحّد (موافقات + أسئلة عملاء + تعلّم)، تحكم فوري بالقنوات والمهارات، وتصدير Excel وPDF.",
    primaryActionLabel: "تحميل مثبت استوديو الوكلاء",
    telemetry: {
      targetSystem: "Windows 10 / 11 (x64)",
      primarySize: "82.9 MB",
    },
    files: [
      {
        id: "agent-setup",
        label: "مثبت استوديو الوكلاء (Setup .exe)",
        size: "82.9 MB",
        url: "https://maxp.online/download/MaxP-Agent-Studio-Setup.exe",
        extension: ".exe",
        isPrimary: true,
      },
    ],
    tags: ["windows", "agent", "ai", "chat", "approvals", "desktop", "ذكاء اصطناعي", "وكيل", "محادثة", "اعتمادات", "ويندوز"],
    drawerDetails: {
      overview: "تطبيق سطح مكتب خفيف لمحادثة وكلاء شركتك على منصة MaxP: الرد يصل كلمة بكلمة، وخطوات الأدوات تظهر أثناء التنفيذ، وكل محادثة محفوظة على الخادم لتكملها في أي وقت. اعتمد إجراءات الوكلاء أو ارفضها من داخل المحادثة، وأرفق صورًا وملفات أو لقطة شاشة للتحليل البصري.",
      features: [
        "محادثة بث حي مع وكلاء شركتك: الرد يصل كلمة بكلمة وخطوات الأدوات تظهر أثناء التنفيذ، مع زر إيقاف يوقف الوكيل على الخادم.",
        "جلسات محفوظة على الخادم: استكمال المحادثة، إعادة تسميتها أو حذفها، والبحث فيها؛ وكل وكيل له سجل محادثاته المستقل.",
        "اعتماد الإجراءات أو رفضها من لوحة بجوار المحادثة تعرض كل ما سيُنفَّذ، وتنبيهات سطح المكتب عند وجود طلب معلّق.",
        "مرفقات متعددة (صور، صوت، PDF، Excel، Word) ولقطة شاشة بضغطة زر للتحليل البصري، مع استعادة الصور عند فتح المحادثة.",
        "هوية شركتك وشعارها، وضع ليلي/نهاري، اختصار Alt + Space للاستدعاء الفوري، ولوحة أوامر Ctrl + K، وتحديث تلقائي من قناة مستقلة.",
      ],
      minRequirements: [
        "نظام تشغيل Windows 10 أو Windows 11 (x64).",
        "ذاكرة عشوائية (RAM) فارغة بحجم 150 MB.",
        "مساحة قرص صلب فارغة بحجم 300 MB.",
      ],
      recommendedSpecs: [
        "Windows 11 x64 أحدث تحديث.",
        "اتصال إنترنت مستقر للمزامنة الفورية مع وكلاء المنصة.",
      ],
      pairingNotes: "سجل الدخول بنفس بريدك وكلمة مرورك في منصة MaxP للوصول الفوري لكافة وكلاء شركتك ومحادثاتهم واعتماداتهم.",
      changelog: [
        {
          version: "v3.4.0",
          date: "2026-12",
          changes: [
            "محرر تفاعلي لقص منطقة الشاشة وطمس البيانات الحساسة (Region Snip + Blur) قبل الإرفاق في شات الديسكتوب.",
            "اكتشاف وتشغيل أدوات خوادم MCP المحلية (stdio) من داخل الشات بموافقة التاجر وإرفاق نتائجها مباشرة.",
            "إظهار ملاحظات تدقيق جودة الوكلاء (audit/findings) داخل تبويب «مراجعات وتعلّم» بجانب التعارضات ومقترحات Hermes.",
            "تزامن كامل على الويب: لوحة المخرجات (Artifacts Pane) وقائمة الإشارات الموسّعة (@وكيل / @حملة / @شحنة) داخل شات الويب.",
          ],
        },
        {
          version: "v3.3.0",
          date: "2026-12",
          changes: [
            "لوحة المخرجات والملفات (Artifacts Pane) بجانب المحادثة لمعاينة الجداول والبطاقات والصور وتصديرها فورًا لـ Excel.",
            "أدوات تشغيل حقيقية لإرسال البريد عبر SMTP (بموافقة إلزامية)، وقراءة مجلدات Google Drive وتقاويم Google Calendar.",
            "ترقية شاشة اتصالات الديسكتوب بعرض عنوان البريد الوارد المعزول للشركة واختبار Ping المباشر لخوادم Remote MCP ودعم SMTP.",
          ],
        },
        {
          version: "v3.2.0",
          date: "2026-12",
          changes: [
            "إرفاق مباشر لملفات المجلد المحلي الآمن وقص منطقة الشاشة (Region Snip) من داخل شات الديسكتوب + اختصار «وجّه الفريق كله» في شاشة اليوم.",
            "تفعيل تنفيذي كامل لسياسات الثقة التلقائية، محفزات الأحداث (بما فيها تغيّر أسعار المنافسين)، وبوابة الحماية ضد SSRF.",
            "أدوات AI-Service حقيقية لقراءة Google Sheets والبريد الوارد المعزول وخوادم Remote MCP (مع بوابة موافقات إلزامية).",
            "تزامن كامل على الويب: اعتماد جماعي وسياسات الثقة، منشئ Event Triggers، مركز اتصالات الشركة، وتتبع أدوات AG-UI وبطاقات A2UI.",
          ],
        },
        {
          version: "v3.1.0",
          date: "2026-12",
          changes: [
            "مجلد العمل المحلي الآمن (Local Workspace Sandbox) لمعالجة شيتات CSV/Excel الضخمة ومجلدات صور المنتجات دون أوامر Shell.",
            "سياق الحافظة الاختياري داخل نافذة السؤال السريع (Alt + Space) ودعم التقاط منطقة محددة من الشاشة.",
            "تكامل البريد الإلكتروني الوارد المعزول ضد Prompt Injection + بوابة MCP (سحابية للويب والديسكتوب ومحلية stdio للديسكتوب).",
            "كاش قراءة أوفلاين مشفّر عبر safeStorage (باحترام خصوصية كل مستخدم) وتسمية إصدارات تدعم التحديث التفاضلي.",
          ],
        },
        {
          version: "v3.0.0",
          date: "2026-12",
          changes: [
            "غرفة الفريق (Multi-Agent Orchestrator): وجّه هدفًا تجاريًا واحدًا ليتعاون عليه عدة وكلاء بخطة عمل حية وحزمة اعتمادات موحّدة (Ctrl + 5).",
            "توسيع إشارات @ لتشمل @وكيل و@حملة إعلانية و@شحنة بالإضافة للأوردر والمنتج والعميل.",
            "بطاقات كيانات MaxP التفاعلية (A2UI) داخل المحادثة، وتوسيع شاشة الاتصالات لتشمل Google Drive (مجلد محدد) وGoogle Calendar.",
          ],
        },
        {
          version: "v2.9.0",
          date: "2026-12",
          changes: [
            "قناة أحداث لحظية (SSE) متعددة الشركات مع إشعارات فورية للموافقات وأسئلة العملاء وفشل الجداول وتغيرات المنافسين.",
            "اعتماد جماعي للمعاملات المحددة + سياسات الاعتماد التلقائي المشروط (Trust Policies) بسقف وحد يومي لمالك الشركة.",
            "منشئ مرئي للأتمتة بالأحداث (Event Triggers: تأخر شحنة، انخفاض مخزون، هبوط ROAS، تغير سعر منافس، مرتجع مرتفع).",
            "استيراد مهارات قياسية (SKILL.md) من هاب المهارات ببوابة فحص أمني ومواءمة أدوات، وشاشة اتصالات الشركة (Google Sheets)، وتتبع أدوات AG-UI قابل للتوسيع.",
          ],
        },
        {
          version: "v2.8.0",
          date: "2026-12",
          changes: [
            "صندوق قرارات موحّد يجمع الموافقات، أسئلة العملاء المعلّقة عبر كل شركاتك، ومقترحات تعلّم الوكلاء وتعارضات البيانات.",
            "استوديو تحكم حي في لوحة الوكيل: إيقاف طارئ (Kill Switch)، تشغيل/إيقاف القنوات، إدارة القواعد المتعلّمة، محرر ملفات التعليمات، مكتبة المهارات، نسخ الوكيل لشركة أخرى، ومتابعة رصيد الذكاء الاصطناعي.",
            "تصدير مباشر لجداول الردود بصيغة Excel (CSV) وحفظ التقارير بصيغة PDF.",
            "اعتماد مباشر وتبديل الشركة داخل نافذة السؤال السريع (Alt + Space)، وبحث شامل داخل نصوص المحادثات من Ctrl + K.",
          ],
        },
        {
          version: "v2.7.0",
          date: "2026-12",
          changes: [
            "تصميم مبني حول الفريق بوجوه تفاعلية للوكلاء، شاشة اليوم المحدثة، ومعلومات الوكيل بجوار المحادثة.",
          ],
        },
        {
          version: "v2.6.1",
          date: "2026-12",
          changes: [
            "فحص التحديثات وتنزيلها لا يتوقفان إذا تأخر رد الخادم، والبرنامج يعيد المحاولة وحده.",
          ],
        },
        {
          version: "v2.6.0",
          date: "2026-12",
          changes: [
            "موافقات كل شركاتك في قائمة واحدة، واسم الشركة على كل طلب، مع عرض شركة واحدة عند الحاجة.",
            "القرار يذهب إلى شركة الطلب نفسها دون تبديل الشركة، وبصلاحيتك فيها.",
            "العداد والإشعارات وشاشة «اليوم» تشمل طلبات كل شركاتك.",
          ],
        },
        {
          version: "v2.5.1",
          date: "2026-12",
          changes: [
            "البرنامج يستمر في البحث عن التحديثات حتى مع وجود تحديث ينتظر إعادة التشغيل.",
            "زر التثبيت لا يختفي إذا انقطع الاتصال أثناء فحص التحديثات.",
          ],
        },
        {
          version: "v2.5.0",
          date: "2026-12",
          changes: [
            "أكثر من شركة: التبديل بين شركاتك من اسم الشركة أعلى القائمة أو من Ctrl + K، دون تسجيل خروج.",
            "الوكيل الذي تركته يعمل في شركة أخرى يُكمل عمله، ويصلك إشعار باسم شركته عند وصول الرد.",
          ],
        },
        {
          version: "v2.4.0",
          date: "2026-12",
          changes: [
            "المهام المجدولة: جداول الوكلاء والرسائل الجماعية المتكررة في قائمة واحدة، مع الإيقاف والتشغيل ونتيجة آخر مرة.",
            "التقارير: تقارير الوكلاء ونتائج المهام المجدولة، مع النسخ والحفظ كملف.",
            "شاشة «اليوم» تعرض المهام القادمة في نفس اليوم.",
          ],
        },
        {
          version: "v2.3.0",
          date: "2026-12",
          changes: [
            "إشعار عند وصول رد الوكيل وأنت في محادثة أخرى أو خارج البرنامج، مع عرض خطوته الحالية أثناء العمل.",
            "سؤال سريع: اختصار لوحة المفاتيح يفتح نافذة صغيرة فوق أي برنامج، وفيها الرد.",
            "إملاء بالصوت، ولصق الملفات والصور وسحبها، وعلامة @ لاختيار أوردر أو منتج أو عميل.",
          ],
        },
        {
          version: "v2.2.0",
          date: "2026-12",
          changes: [
            "شاشة «اليوم»: ما يحتاج قرارك، ومن يعمل الآن، والردود التي لم تفتحها، وما اعتُمد اليوم.",
            "مركز موافقات واحد لكل الوكلاء: يجمع الطلبات المكررة، ويعرض الرسالة كما تصل للعميل، مع 5 ثوانٍ للتراجع قبل التنفيذ.",
            "النص المكتوب أثناء تحميل محادثات الوكيل لا يضيع.",
          ],
        },
        {
          version: "v2.1.0",
          date: "2026-12",
          changes: [
            "تصميم جديد: قائمة جانبية تعرض حالة كل وكيل ومحادثاته، مع تثبيت المحادثات المهمة وطي القائمة.",
            "الموافقات في لوحة بجوار المحادثة، وخط أكبر للقراءة، ومربع كتابة واحد يجمع المرفقات والأوامر.",
            "اختصارات تعمل مع لوحة المفاتيح العربية: Ctrl + K للبحث، Ctrl + N لمحادثة جديدة، Ctrl + B لطي القائمة.",
          ],
        },
        {
          version: "v2.0.6",
          date: "2026-12",
          changes: [
            "الاعتماد البطيء أو الفاشل يظهر بنتيجته الحقيقية، وبطاقة الموافقة تعرض سبب الوكيل وموعد انتهاء الطلب.",
            "الوكيل يكمل عمله عند فتح وكيل آخر، والمسودات محفوظة لكل محادثة، والحذف يطلب تأكيدًا.",
            "عرض الروابط والصور والأكواد في الردود، ورسائل خطأ واضحة، وحفظ مكان النافذة وحجمها.",
          ],
        },
        {
          version: "v2.0.5",
          date: "2026-12",
          changes: [
            "فحص التحديثات كل ساعة أثناء عمل البرنامج، وتنبيه عند جاهزية إصدار جديد للتثبيت.",
          ],
        },
        {
          version: "v2.0.4",
          date: "2026-12",
          changes: [
            "بطاقة الموافقة تعرض كل ما سيُنفَّذ قبل اعتماده: نص الرسالة، والمستلمون، والموعد والتكرار، وبيانات الطلب.",
          ],
        },
        {
          version: "v2.0.3",
          date: "2026-12",
          changes: [
            "استعادة الاتصال فورًا بعد سكون الجهاز أو تغيّر الشبكة، وإعادة المحاولة عند تعذر الوصول إلى أحد عناوين الخادم.",
          ],
        },
        {
          version: "v2.0.2",
          date: "2026-12",
          changes: [
            "إرفاق لقطة الشاشة بضغطة زر من شريط الكتابة، واستعادة الصور والمرفقات عند فتح المحادثة من السجل.",
            "الاعتمادات المعلّقة لا تُسجَّل في محادثة خاطئة، وتحديث فوري لعدّاد التنبيهات عند وصول طلب اعتماد جديد.",
            "جلسة سطح المكتب الطويلة (365 يومًا) وتمديد مهلة الردود الطويلة إلى 10 دقائق، وعدم تكرار الإرسال عند بطء الاستجابة.",
            "معالجة انقطاع الاتصال المبكر، وتنظيف المسودة عند تبديل المحادثة، وحد 12,000 حرف للرسالة، وإعادة المحاولة عند تعذر تحميل الوكلاء.",
            "نشر التحديثات من قناة Agent Studio المنفصلة مع حارس إصدار بعد النشر.",
          ],
        },
        {
          version: "v2.0.0",
          date: "2026-12",
          changes: [
            "إعادة بناء كاملة كعميل سطح مكتب لمحادثة وكلاء الشركة بث حي (SSE) وخطوات أدوات مباشرة.",
            "جلسات محفوظة على الخادم، اعتماد الإجراءات داخل المحادثة، مرفقات وصوت، هوية الشركة، إشعارات سطح المكتب، وتحديث تلقائي.",
          ],
        },
        {
          version: "v1.0.0",
          date: "2026-09",
          changes: [
            "الإطلاق الأول لتطبيق MaxP Agent Studio لسطح المكتب.",
          ],
        },
      ],
    },
  },
  {
    id: "windows-cashier",
    slug: "maxp-cashier",
    name: "كاشير MaxP للمحلات والمطاعم - نسخة تجريبية",
    nameEn: "MaxP Cashier (Beta)",
    category: "desktop",
    categoryLabel: "كاشير",
    platform: "ويندوز (Windows 10 / 11 x64)",
    platformEn: "Windows 64-bit",
    version: "v0.1.5",
    releaseDate: "2026-12",
    icon: Store,
    summary: "بيع وإيصالات وورديات للمحل، وطاولات وتذاكر مطبخ للمطعم والكافيه، ويستمر البيع إذا انقطع الإنترنت.",
    primaryActionLabel: "تحميل الكاشير",
    telemetry: {
      targetSystem: "Windows 10 / 11 (x64)",
      primarySize: "78.9 MB",
    },
    files: [
      {
        id: "cashier-setup",
        label: "مثبت الكاشير (Setup .exe)",
        size: "78.9 MB",
        url: "https://maxp.online/download/cashier/MaxP-Cashier-Setup.exe",
        extension: ".exe",
        isPrimary: true,
      },
    ],
    tags: ["windows", "pos", "cashier", "restaurant", "cafe", "كاشير", "نقطة بيع", "محل", "مطعم", "كافيه", "وردية", "ويندوز"],
    drawerDetails: {
      overview: "برنامج كاشير لويندوز بوضعين: محل، ومطعم أو كافيه. النسخة تجريبية، فجرّب الطابعة والدرج وقارئ الباركود عندك قبل الاعتماد عليها. قد يعرض ويندوز رسالة «ناشر غير معروف» عند التثبيت.",
      features: [
        "بيع كاش وفيزا ودفع مقسّم، مع إيصال بمقاس 80 أو 58 مم.",
        "طاولات وإضافات وتقسيم الحساب، وتذكرة المطبخ تطبع الأصناف الجديدة فقط.",
        "البيع يستمر دون إنترنت، وتُرفع الفواتير تلقائيًا عند رجوع الاتصال.",
        "مرتجع واستبدال برقم الفاتورة، وفتح وقفل الوردية بحساب الدرج.",
        "ملصقات باركود للمنتجات والمقاسات بالاسم والسعر، تُطبع دفعة واحدة.",
        "تقارير للمدير، وتحديث تلقائي لا يقطع البيع.",
      ],
      minRequirements: [
        "نظام تشغيل Windows 10 أو Windows 11 (x64).",
        "حساب على MaxP واشتراك الكاشير مفعّل.",
      ],
      recommendedSpecs: [],
      changelog: [
        {
          version: "v0.1.5",
          date: "2026-12",
          changes: [
            "طباعة ملصقات المنتجات دفعة واحدة بالاسم والمقاس والسعر والباركود، حتى للمنتج الذي ليس له كود.",
            "الأكواد القصيرة لا تؤكد البيعة إذا قُرئت أثناء الدفع.",
          ],
        },
        {
          version: "v0.1.4",
          date: "2026-12",
          changes: [
            "اختيار في الإعدادات للطابعات التي تقص طرف الإيصال، وخط أوضح على الورق الحراري.",
            "فتح الدرج يعمل مع منفذي التوصيل.",
            "تذاكر المطبخ التي لم تُطبع تبقى محفوظة بعد إغلاق البرنامج.",
          ],
        },
        {
          version: "v0.1.3",
          date: "2026-12",
          changes: [
            "قراءة باركود أثناء الدفع لا تؤكد البيعة، ودعم قارئات الباركود التي تنتهي بـ Tab.",
            "تذكرة المطبخ التي لم تُطبع تبقى ظاهرة حتى تُعاد طباعتها للقسم الذي لم تصله فقط.",
            "أمر فتح الدرج لا ينتظر في الطابور إذا كانت الطابعة مغلقة.",
          ],
        },
        {
          version: "v0.1.2",
          date: "2026-12",
          changes: ["التحديثات تنزّل الجزء المتغيّر فقط."],
        },
        {
          version: "v0.1.1",
          date: "2026-12",
          changes: ["تنبيه واضح إذا لم يُطبع الإيصال."],
        },
      ],
    },
  },
  {
    id: "windows-monitor",
    slug: "maxp-desktop-monitor",
    name: "برنامج مراقبة وإنتاجية فريق العمل",
    nameEn: "MaxP Workstation & Productivity Agent",
    category: "desktop",
    categoryLabel: "سطح المكتب",
    platform: "ويندوز (Windows 10 / 11 x64)",
    platformEn: "Windows 64-bit",
    version: "v1.0.110",
    releaseDate: "2026-12",
    icon: Monitor,
    summary: "تسجيل دقيق لساعات العمل والإنتاجية مع طابور تخزين محلي يعمل دون اتصال بالإنترنت وتحديثات تلقائية صامتة.",
    primaryActionLabel: "تحميل مثبت البرنامج",
    telemetry: {
      targetSystem: "Windows 10 / 11 (x64)",
      primarySize: "80.1 MB",
      ramConsumption: "< 45 MB RAM",
    },
    files: [
      {
        id: "win-setup",
        label: "مثبت البرنامج (Setup .exe)",
        size: "80.1 MB",
        url: "https://maxp.online/download/MaxP-Workspace-Setup.exe",
        extension: ".exe",
        isPrimary: true,
      },
      {
        id: "win-portable",
        label: "نسخة محمولة (Portable .zip)",
        size: "113.2 MB",
        url: "https://maxp.online/downloads/MaxP-Monitor-Portable.zip",
        extension: ".zip",
        isPrimary: false,
      },
    ],
    tags: ["windows", "monitor", "exe", "zip", "sqlite", "productivity", "مراقبة", "إنتاجية", "ويندوز"],
    drawerDetails: {
      overview: "عميل تشغيل محلي خفيف الوزن مصمم لمراقبة إنتاجية المحطات واحتساب ساعات الدوام الفعلية بدقة الثواني دون استهلاك لموارد المعالج أو الذاكرة.",
      features: [
        "لوحة مهام تفاعلية متزامنة لحظياً تتيح عرض مهامك والمهام الموكلة منك وكافة مهام المنشأة.",
        "عداد زمني دقيق لساعات العمل والمهام مع إمكانية التبديل بين مهام متعددة بسلاسة.",
        "تسجيل الحضور والانصراف الموثق وطلب فترات الاستراحة مع بيان الأسباب للإدارة.",
        "تخزين مؤقت بدون إنترنت لمزامنة النشاط تلقائياً فور استعادة الاتصال بالسيرفر.",
        "إشعارات سطح مكتب فورية وتنبيهات صوتية فور تكليفك بمهمة جديدة أو تعديلها.",
      ],
      minRequirements: [
        "نظام تشغيل Windows 10 أو Windows 11 بمعمارية 64-bit.",
        "معالج رباعي النواة مع 4 GB RAM.",
        "اتصال إنترنت مستقر للمزامنة الفورية.",
      ],
      recommendedSpecs: [
        "Windows 11 x64 أحدث تحديث.",
        "معالج رباعي النواة مع 4 GB RAM.",
        "اتصال إنترنت مستقر للمزامنة الفورية.",
      ],
      pairingNotes: "بعد تثبيت البرنامج، افتح نافذة الإعدادات وألصق معرّف المنشأة المرجعي لحسابك لتفعيل المزامنة التلقائية فوراً.",
      changelog: [
        {
          version: "v1.0.95",
          date: "2026-10",
          changes: [
            "تحديث أداء واستقرار النواة، تسريع المزامنة التلقائية اللحظية وحل مشكلات الجلسات العالقة.",
            "تحسين دقة عداد الوقت الحقيقي واحتساب ساعات العمل للمهام.",
          ],
        },
      ],
    },
  },
  {
    id: "chrome-copilot-extension",
    slug: "maxp-copilot-extension",
    name: "إضافة MaxP Copilot للمتصفح",
    nameEn: "MaxP Copilot Browser Extension",
    category: "desktop",
    categoryLabel: "إضافة متصفح",
    platform: "Chrome / Edge",
    platformEn: "Chrome / Edge (MV3)",
    version: "v2.0.1",
    releaseDate: "2026-12",
    icon: Puzzle,
    summary: "محادثة وكلاء MaxP من اللوحة الجانبية للمتصفح، مع السماح للوكيل بفتح وقراءة وتعبئة الصفحات على المواقع التي تحددها أنت فقط.",
    primaryActionLabel: "تحميل الإضافة (ZIP)",
    telemetry: {
      targetSystem: "Chrome 116+ / Edge 116+",
      primarySize: "110 KB",
      protocol: "WebSocket",
    },
    files: [
      {
        id: "copilot-extension-zip",
        label: "ملف الإضافة (ZIP)",
        size: "110 KB",
        url: "https://maxp.online/downloads/maxp-copilot-extension.zip",
        extension: ".zip",
        isPrimary: true,
      },
    ],
    tags: ["chrome", "edge", "extension", "copilot", "browser", "zip", "إضافة", "متصفح", "كروم", "وكيل"],
    drawerDetails: {
      overview: "لوحة جانبية داخل المتصفح تتحدث منها مع وكلاء MaxP، وتربط متصفحك بحسابك ليعمل الوكيل على الصفحات المفتوحة أمامك.",
      features: [
        "محادثة المساعد التنفيذي وباقي الوكلاء من أي صفحة.",
        "الوكيل يفتح التبويبات ويقرأ الصفحات والجداول على المواقع المسموح بها فقط.",
        "التعبئة والضغط وإرسال النماذج تنتظر موافقتك قبل التنفيذ.",
        "حقول كلمات المرور وأكواد التحقق والبطاقات لا تُقرأ ولا تُعبأ.",
        "زر إيقاف فوري، وسجل بكل أمر نُفّذ على متصفحك.",
        "المتصفح يطيع صاحبه فقط؛ لا يتحكم فيه زميل ولا مدير.",
      ],
      minRequirements: [
        "Google Chrome أو Microsoft Edge إصدار 116 أو أحدث.",
        "حساب موظف على MaxP.",
      ],
      recommendedSpecs: [
        "آخر إصدار من Chrome أو Edge.",
      ],
      pairingNotes: "فك ضغط الملف، افتح chrome://extensions، فعّل «وضع المطوّر»، ثم اضغط «تحميل إضافة غير مضغوطة» واختر المجلد. بعدها سجّل الدخول من اللوحة الجانبية واضغط «ربط المتصفح»، ثم أضف المواقع التي تسمح للوكيل بالعمل عليها.",
      changelog: [
        {
          version: "v2.0.1",
          date: "2026-12",
          changes: ["إصلاح تسجيل الدخول والمحادثة من داخل الإضافة."],
        },
        {
          version: "v2.0.0",
          date: "2026-12",
          changes: [
            "ربط المتصفح بالحساب وتحكم الوكيل في التبويبات والصفحات على المواقع المسموح بها.",
            "لوحة جانبية ثابتة بدل النافذة المنبثقة.",
          ],
        },
        {
          version: "v1.0.0",
          date: "2026-10",
          changes: ["محادثة الوكلاء مع إرسال عنوان ورابط الصفحة الحالية."],
        },
      ],
    },
  },
  {
    id: "chrome-competitor-clipper",
    slug: "maxp-competitor-clipper",
    name: "إضافة حفظ إعلانات المنافسين",
    nameEn: "MaxP Competitor Clipper",
    category: "desktop",
    categoryLabel: "إضافة متصفح",
    platform: "Chrome / Edge",
    platformEn: "Chrome / Edge (MV3)",
    version: "v1.0.0",
    releaseDate: "2026-12",
    icon: ScanSearch,
    summary: "حفظ إعلانات المنافسين من Meta Ad Library و TikTok Creative Center في ملف الإعلانات، والتقاط صفحات أسعارهم من متصفحك.",
    primaryActionLabel: "تحميل الإضافة (ZIP)",
    telemetry: {
      targetSystem: "Chrome / Edge",
      primarySize: "5 KB",
    },
    files: [
      {
        id: "competitor-clipper-zip",
        label: "ملف الإضافة (ZIP)",
        size: "5 KB",
        url: "https://maxp.online/downloads/maxp-competitor-clipper.zip",
        extension: ".zip",
        isPrimary: true,
      },
    ],
    tags: ["chrome", "edge", "extension", "competitor", "ads", "swipe", "zip", "إضافة", "منافسين", "إعلانات"],
    drawerDetails: {
      overview: "أداة صغيرة تعمل على صفحات مكتبة إعلانات Meta و TikTok لترسل الإعلان المفتوح إلى تطبيق المنافسين في MaxP.",
      features: [
        "حفظ الإعلان بعنوانه ونصه ورابطه بضغطة واحدة.",
        "نسخ صور الإعلان إلى MaxP قبل انتهاء صلاحية روابطها.",
        "التقاط نص صفحات الأسعار التي لا تفتح إلا من داخل مصر.",
      ],
      minRequirements: [
        "Google Chrome أو Microsoft Edge.",
        "تطبيق المنافسين مفعّل لشركتك.",
      ],
      recommendedSpecs: [
        "آخر إصدار من Chrome أو Edge.",
      ],
      pairingNotes: "فك ضغط الملف، افتح chrome://extensions، فعّل «وضع المطوّر»، ثم اضغط «تحميل إضافة غير مضغوطة» واختر المجلد. بعدها افتح الإضافة وألصق رمز الدخول الخاص بحسابك مرة واحدة.",
      changelog: [
        {
          version: "v1.0.0",
          date: "2026-12",
          changes: ["الإصدار الأول."],
        },
      ],
    },
  },
  {
    id: "android-app",
    slug: "maxp-android-companion",
    name: "تطبيق أندرويد للموظفين والميدان",
    nameEn: "MaxP Android Mobile & Attendance App",
    category: "mobile",
    categoryLabel: "أندرويد",
    platform: "أندرويد (Android 7.0+)",
    platformEn: "Android APK",
    version: "v1.3.1",
    releaseDate: "2026-12",
    icon: Smartphone,
    summary: "تسجيل الحضور بالموقع، والمحادثات والطلبات والمهام، مع إشعارات فورية على الهاتف.",
    primaryActionLabel: "تحميل تطبيق أندرويد (APK)",
    telemetry: {
      targetSystem: "Android 7.0+ (ARM64 & x86)",
      primarySize: "~5 MB",
      ramConsumption: "Cloud Direct Access",
    },
    files: [
      {
        id: "android-apk",
        label: "تطبيق أندرويد الرسمي (APK)",
        size: "~5 MB",
        url: "https://maxp.online/downloads/maxp.apk",
        extension: ".apk",
        isPrimary: true,
      },
    ],
    tags: ["android", "mobile", "apk", "attendance", "موبايل", "أندرويد", "بصمة", "حضور", "مناديب"],
    drawerDetails: {
      overview: "تطبيق متكامل لموظفي الفروع والميدان، يدعم إثبات الحضور داخل النطاق الجغرافي للفرع واستلام إشعارات المهام لحظياً.",
      features: [
        "تسجيل الحضور والانصراف مع التحقق من الموقع الجغرافي للفرع.",
        "إشعارات فورية بحالات الطلبات والمهام المستجدة.",
        "إرسال الرسائل الصوتية، وحفظ ملفات PDF و Excel والطباعة من الهاتف.",
        "تثبيت مباشر وسريع لملف الـ APK دون الحاجة لتسجيل حساب على متجر خارجي.",
      ],
      minRequirements: [
        "امسح أي نسخة أقدم من 1.3.1 من الهاتف قبل التثبيت.",
        "أجهزة أندرويد بنظام Android 7.0 أو أحدث مع خدمات الموقع الجغرافي.",
        "اتصال إنترنت.",
        "إذن الموقع الجغرافي (GPS) لتسجيل الحضور.",
      ],
      recommendedSpecs: [
        "Android 11.0 أو أحدث.",
      ],
      changelog: [
        {
          version: "v1.3.1",
          date: "2026-12",
          changes: [
            "حجم أصغر بكثير، مع تفعيل بصمة الموقع والرسائل الصوتية وحفظ الملفات والطباعة.",
          ],
        },
      ],
    },
  },
  {
    id: "parent-portal-android-app",
    slug: "maxp-parent-portal-app",
    name: "تطبيق بوابات التعليم والأولياء (APK) - MaxP Portals",
    nameEn: "MaxP Portals Mobile App (Parents, Teachers & Students)",
    category: "mobile",
    categoryLabel: "بوابات التعليم",
    platform: "أندرويد (Android 8.0+)",
    platformEn: "Android APK",
    version: "v1.0.0",
    releaseDate: "2026-11",
    icon: Smartphone,
    summary: "تطبيق مستقل لأولياء الأمور والمدرسين والطلاب؛ تنبيهات فورية للحضور والحصص والنتائج، والتبديل السريع بين أكثر من مركز تعليمي.",
    primaryActionLabel: "تحميل تطبيق البوابات (APK)",
    telemetry: {
      targetSystem: "Android 8.0+ (ARM64 & x86)",
      primarySize: "~5 MB",
      ramConsumption: "< 40 MB RAM",
    },
    files: [
      {
        id: "parent-portal-apk",
        label: "تطبيق بوابات التعليم والأولياء (APK)",
        size: "~5 MB",
        url: "https://maxp.online/downloads/maxp-parent.apk",
        extension: ".apk",
        isPrimary: true,
      },
      {
        id: "parent-portal-connect-web",
        label: "اختيار المؤسسة والدخول المباشر (Web)",
        size: "سحابي",
        url: "https://maxp.online/portal-connect",
        extension: "Web",
        isPrimary: false,
      },
    ],
    tags: ["parent", "teacher", "student", "education", "portal", "android", "apk", "أولياء الأمور", "مدرس", "طالب", "تعليم", "أندرويد"],
    drawerDetails: {
      overview: "تطبيق أندرويد خفيف ومخصص لمتابعة البوابات التعليمية والصحية (ولي الأمر، المدرس، الطالب، الطبيب والمريض)، مع دعم التنبيهات الفورية عبر FCM والربط السريع بكود المؤسسة.",
      features: [
        "ربط فوري بالمؤسسة أو السنتر عبر رابط الدعوة أو الكود العام.",
        "إشعارات FCM فورية بمواعيد الحصص والغياب والمدفوعات.",
        "إمكانية حفظ والتبديل بين أكثر من مؤسسة أو مركز من شاشة واحدة.",
        "هوية مرئية وشعار مخصص للمؤسسة بمجرد الاتصال.",
      ],
      minRequirements: [
        "هاتف أندرويد بنظام Android 8.0 Oreo أو أحدث.",
        "اتصال إنترنت لتزامن الحصص والإشعارات.",
      ],
      recommendedSpecs: [
        "Android 11.0 أو أحدث.",
      ],
      pairingNotes: "افتح التطبيق وأدخل كود المؤسسة أو افتح رابط الدعوة المرسل من السنتر أو الأكاديمية للاتصال المباشر.",
      changelog: [
        {
          version: "v1.0.0",
          date: "2026-11",
          changes: [
            "الإطلاق الأول لتطبيق بوابات MaxP المستقل للأندرويد.",
            "دعم الربط الذكي بكود المؤسسة وإشعارات FCM الفورية.",
          ],
        },
      ],
    },
  },
  {
    id: "ios-companion",
    slug: "maxp-ios-companion",
    name: "تطبيق الآيفون ونظام iOS",
    nameEn: "MaxP iOS Mobile App & Safari Web Clip",
    category: "mobile",
    categoryLabel: "آبل iOS",
    platform: "آيفون وآيباد (Apple iOS 14.0+)",
    platformEn: "iOS Safari & PWA Web Clip",
    version: "v1.1.0",
    releaseDate: "2026-10",
    icon: Apple,
    summary: "تطبيق متكامل للآيفون يثبت مباشرة على الشاشة الرئيسية عبر متصفح Safari مع إشعارات فورية.",
    primaryActionLabel: "تثبيت للآيفون (iOS)",
    telemetry: {
      targetSystem: "iOS 14+ / iPadOS",
      primarySize: "تثبيت فوري",
      ramConsumption: "Safari Web App Engine",
    },
    files: [
      {
        id: "ios-webclip",
        label: "تثبيت تطبيق الآيفون (Safari PWA)",
        size: "0 MB",
        url: "https://maxp.online",
        extension: "iOS",
        isPrimary: true,
      },
    ],
    tags: ["ios", "apple", "iphone", "ipad", "safari", "pwa", "آيفون", "آبل", "موبايل", "بصمة", "تثبيت"],
    drawerDetails: {
      overview: "تطبيق مهيأ خصيصاً لأجهزة آبل iPhone و iPad ليعمل كتطبيق أصيل كامل الشاشة عبر متصفح Safari، مع دعم الإشعارات الفورية اللحظية والعمل الميداني وسرعة الاستجابة.",
      features: [
        "تشغيل بكامل الشاشة دون شريط عنوان المتصفح كأي تطبيق أصيل من متجر التطبيقات.",
        "استلام إشعارات الدفع الفورية (Web Push Notifications) بحالات الطلبات وتكليفات المناديب.",
        "تسجيل الحضور والانصراف بالبصمة ومطابقة النطاق الجغرافي (GPS).",
        "تحديثات تلقائية لحظية دون الحاجة لتحديث يدوي عبر App Store.",
      ],
      minRequirements: [
        "جهاز آيفون يعمل بنظام iOS 14.0 أو أحدث.",
        "متصفح Safari الافتراضي لإضافة التطبيق إلى الشاشة الرئيسية.",
        "تفعيل صلاحيات الموقع الجغرافي عند أول تشغيل.",
      ],
      recommendedSpecs: [
        "iOS 16.4 أو أحدث لدعم كامل للإشعارات الفورية على شاشة القفل.",
        "Face ID أو Touch ID لتسجيل الدخول اللحظي.",
      ],
      iosGuide: {
        step1: "افتح الرابط maxp.online في متصفح Safari على الآيفون.",
        step2: "اضغط على زر المشاركة (أيقونة المربع والسهم لأعلى) في شريط المتصفح.",
        step3: "اختر من القائمة 'إضافة إلى الصفحة الرئيسية' (Add to Home Screen).",
        step4: "اضغط 'إضافة' في الزاوية العلوية، وستظهر أيقونة MaxP فوراً على شاشتك الرئيسية.",
      },
      changelog: [
        {
          version: "v1.1.0",
          date: "2026-10",
          changes: [
            "دعم كامل لإشعارات Web Push اللحظية.",
            "تحسينات شاملة في سرعة المزامنة والربط مع الحساب وسلاسة الواجهة.",
          ],
        },
      ],
    },
  },
];
