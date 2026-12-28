export interface ReleaseHighlight {
  title: string;
  description: string;
  tag: 'جديد' | 'تحسين' | 'أمان' | 'سرعة';
}

export interface ReleaseNoteEntry {
  version: string;
  title: string;
  date: string;
  highlights: ReleaseHighlight[];
}

/**
 * Structured Arabic release notes shown automatically after every update
 * and available anytime from Settings → "ما الجديد في هذا الإصدار".
 */
export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '3.6.13',
    title: 'تحكم كامل في المهام المجدولة',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'تعديل المهام المجدولة وحذفها',
        description: 'غيّر الموعد أو اليوم أو المطلوب من الوكيل، أو احذف المهمة، من شاشة «المجدول».',
      },
      {
        tag: 'تحسين',
        title: 'أكثر من مهمة لنفس الوكيل',
        description: 'لم تعد المهمة الجديدة التي تكتبها بنفسك مرفوضة لأن للوكيل مهمة أخرى.',
      },
      {
        tag: 'تحسين',
        title: 'الأتمتة تعرض ما يعمل فقط',
        description: 'أُزيلت خمسة أحداث كانت تُحفظ ولا تنفذ. المتاح الآن هو تغيّر سعر منافس.',
      },
    ],
  },
  {
    version: '3.6.12',
    title: 'مفاتيح الخوادم المحلية في أمان',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'أمان',
        title: 'تعريفات الخوادم المحلية محفوظة مشفّرة',
        description: 'أوامر الخوادم المحلية ومفاتيحها تُحفظ الآن مشفّرة على جهازك مثل بيانات الدخول، والمحفوظ من قبل يُشفَّر تلقائيًا عند أول تشغيل.',
      },
    ],
  },
  {
    version: '3.6.11',
    title: 'ما يعمل تلقائيًا أمامك',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'شاشة «يعمل تلقائيًا» في الموافقات',
        description: 'كل ما يُعتمد دون سؤالك، والقواعد التي يتبعها الوكلاء في كل شركاتك، مع زر إيقاف لكل منها.',
      },
      {
        tag: 'أمان',
        title: 'الموافقة التلقائية تُحفظ في شركة الطلب',
        description: 'كانت الموافقة التلقائية على طلب من شركة أخرى تُحفظ في الشركة المفتوحة. الآن تُحفظ في شركة الطلب نفسه.',
      },
      {
        tag: 'تحسين',
        title: 'الرسالة التي لم تصل تحتفظ بمرفقاتها',
        description: 'إذا فشل الإرسال تعود المرفقات إلى مربع الكتابة. والطلب الذي أوقفته بنفسك لم يعد يظهر كأنه خطأ.',
      },
      {
        tag: 'تحسين',
        title: 'الموافقات التي لم تكتمل تبقى أمامك',
        description: 'عند اعتماد عدة إجراءات معًا، يبقى ما فشل منها في القائمة. وإذا تعذر تحميل الطلبات يظهر السبب مع زر إعادة المحاولة.',
      },
    ],
  },
  {
    version: '3.6.10',
    title: 'تحديث بلا رسائل خطأ',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'تحسين',
        title: 'انقطاع الإنترنت لا يوقف التحديث',
        description: 'إذا انقطع الاتصال أثناء تنزيل التحديث، كانت تظهر نافذة خطأ. الآن يعيد التطبيق التنزيل بنفسه.',
      },
    ],
  },
  {
    version: '3.6.9',
    title: 'متصفح الوكيل وخوادمك لك وحدك',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'أمان',
        title: 'لكل شخص وشركة متصفحه وخوادمه',
        description: 'سجّل الدخول من جديد مرة واحدة في المواقع التي يفتحها الوكيل، مثل Meta وTikTok. الخوادم المحلية المضافة سابقًا تجدها في الشركة المفتوحة وقت التحديث.',
      },
      {
        tag: 'تحسين',
        title: 'أوامر كل شركاتك من أول دخول',
        description: 'كان أمر الوكيل في شركة أخرى يفشل بعد تسجيل الدخول لأول مرة، والآن يعمل مباشرة.',
      },
    ],
  },
  {
    version: '3.6.8',
    title: 'تعليمات الوكيل في أمان',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'تحسين',
        title: 'لا حفظ قبل تحميل التعليمات',
        description: 'إذا تعذر تحميل تعليمات الوكيل يظهر زر «إعادة المحاولة»، ولا يُحفظ شيء مكان تعليماته الحالية.',
      },
    ],
  },
  {
    version: '3.6.7',
    title: 'محرك أحدث للبرنامج',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'أمان',
        title: 'آخر تحديثات الأمان للمتصفح',
        description: 'يعمل البرنامج ومتصفح الوكيل الآن على إصدار حديث يحصل على تحديثات الأمان باستمرار.',
      },
    ],
  },
  {
    version: '3.6.6',
    title: 'الخوادم المحلية تعمل على ويندوز',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'تحسين',
        title: 'خوادم npx تعمل الآن',
        description: 'كانت الخوادم المحلية التي تعمل بـ npx لا تبدأ على ويندوز. يلزم وجود Node.js على جهازك.',
      },
      {
        tag: 'تحسين',
        title: 'وقت كافٍ لأول تشغيل',
        description: 'ينتظر البرنامج حتى دقيقتين إلى أن يبدأ الخادم، ويغلقه معه عند الخروج.',
      },
    ],
  },
  {
    version: '3.6.5',
    title: 'موافقتك أولًا قبل تشغيل أي خادم محلي',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'أمان',
        title: 'نافذة موافقة للخوادم المحلية',
        description: 'عند إضافة خادم محلي تظهر نافذة فيها أمر التشغيل كاملًا، ولا يعمل إلا إذا سمحت به.',
      },
      {
        tag: 'أمان',
        title: 'مجلد العمل كما اخترته',
        description: 'لا يُقرأ أي ملف من خارج المجلد الذي اخترته، ولا يتغير المجلد إلا باختيارك.',
      },
    ],
  },
  {
    version: '3.6.4',
    title: 'زر + الكبير يضيف وكيلًا',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'تحسين',
        title: 'إضافة وكيل من الزر الرئيسي',
        description: 'زر + بجوار البحث يضيف وكيلًا جديدًا، والزر الصغير بجوار «الفريق» يبدأ محادثة جديدة.',
      },
    ],
  },
  {
    version: '3.6.3',
    title: 'إضافة وكيل من البرنامج وإعادة التحميل',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'أضف وكيلًا جديدًا من البرنامج',
        description: 'زر «إضافة وكيل» بجوار «الفريق» أو من Ctrl + K: اختر قالبًا أو وكيلًا مخصصًا، وتُفتح محادثته فور إضافته.',
      },
      {
        tag: 'تحسين',
        title: 'تحديث القائمة وإعادة التحميل',
        description: 'زر «تحديث» يجلب قائمة الوكلاء من جديد، وCtrl + R أو F5 يعيد تحميل البرنامج.',
      },
    ],
  },
  {
    version: '3.6.2',
    title: 'متصفح وكيل أكثر أمانًا',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'أمان',
        title: 'حماية أقوى أثناء تصفح الوكيل',
        description: 'المواقع التي يفتحها الوكيل لا تستخدم الكاميرا أو الإشعارات ولا تفتح برامج على جهازك.',
      },
      {
        tag: 'تحسين',
        title: 'مواقع كانت لا تُفتح',
        description: 'كان متصفح الوكيل يرفض بعض المواقع السليمة، والآن يفتحها بشكل طبيعي.',
      },
    ],
  },
  {
    version: '3.6.1',
    title: 'إصلاح تكرار أوامر الوكيل وحفظ تصحيحاتك',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'تحسين',
        title: 'أمر الوكيل يُنفَّذ مرة واحدة',
        description: 'كان أمر الوكيل على جهازك يتكرر بعد التبديل بين الشركات، والآن يُنفَّذ مرة واحدة فقط.',
      },
      {
        tag: 'تحسين',
        title: 'تصحيح الرد يُحفظ كقاعدة',
        description: 'كان حفظ التصحيح يفشل دائمًا، والآن يُحفظ كقاعدة دائمة للوكيل تظهر في لوحته.',
      },
    ],
  },
  {
    version: '3.6.0',
    title: 'شاشة «ما الجديد» بعد كل تحديث + تحسينات تعدد الشاشات والويب',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'شاشة «ما الجديد» التلقائية بعد كل تحديث',
        description: 'بعد أي تحديث للتطبيق تظهر لك خلاصة الميزات والتحسينات الجديدة تلقائيًا مرة واحدة، ويمكنك مراجعة سجل الإصدارات في أي وقت من الإعدادات.',
      },
      {
        tag: 'جديد',
        title: 'اختيار الشاشة في قص وطمس اللقطات (تعدد الشاشات)',
        description: 'لو تعمل على أكثر من شاشة، يمكنك الآن التبديل بين الشاشة الأساسية والشاشات الأخرى مباشرة داخل محرر قص الشاشة وطمس البيانات الحساسة.',
      },
      {
        tag: 'تحسين',
        title: 'روابط مباشرة وتنسيق أنظف على الويب',
        description: 'إضافة روابط الموافقات والجدولة ومحفزات الأحداث في القائمة الجانبية على الويب، وإصلاح عرض التواريخ وتخطيط لوحة المخرجات (Artifacts) على شاشات اللابتوب.',
      },
    ],
  },
  {
    version: '3.5.0',
    title: 'الاستكمال التلقائي للمهام + جسر المتصفح وLocal MCP السريع',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'الاستكمال التلقائي لحلقات المهام (Task Loop Auto-Resume)',
        description: 'الوكلاء يستكملون المهام متعددة الخطوات تلقائيًا مع متابعة واضحة للخطوات وحالة التنفيذ.',
      },
      {
        tag: 'سرعة',
        title: 'جلسات Local MCP دافئة وجسر المتصفح',
        description: 'تجميع جلسات خادم MCP المحلي لاستجابة فورية بدل إعادة التشغيل في كل طلب، مع ربط مباشر لأدوات الوكالات والإعلانات متعددة المنصات.',
      },
    ],
  },
  {
    version: '3.4.0',
    title: 'قص وطمس الشاشة وأدوات Local MCP وتدقيق الجودة',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'قص منطقة الشاشة وطمس البيانات الحساسة',
        description: 'حدّد الجزء المطلوب من الشاشة واطمس الأرقام والبيانات السرية قبل إرفاق الصورة للوكيل مباشرة من قائمة +.',
      },
      {
        tag: 'جديد',
        title: 'اكتشاف وتشغيل أدوات Local MCP من المحادثة',
        description: 'استعرض أدوات خوادم MCP المحلية وشغّلها وأرفق نتائجها في المحادثة بضغطة زر مع حماية صارمة للأوامر المسموحة.',
      },
      {
        tag: 'تحسين',
        title: 'ملاحظات تدقيق الجودة داخل مركز القرارات',
        description: 'متابعة ملاحظات جودة ردود الوكلاء من الإنتاج مباشرة بجانب الموافقات وتعارضات البيانات.',
      },
    ],
  },
  {
    version: '3.3.0',
    title: 'لوحة المخرجات (Artifacts) وقنوات Google والبريد المعزول',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'جديد',
        title: 'لوحة المخرجات الجانبية (Artifacts)',
        description: 'استعرض الجداول والتقارير المنظمة بجانب المحادثة وصدّرها مباشرة إلى Excel أو PDF.',
      },
      {
        tag: 'جديد',
        title: 'قنوات Google Drive وCalendar والبريد الوارد المعزول',
        description: 'اربط Drive وCalendar وSMTP والبريد المعزول لشركتك مع حماية من حقن التعليمات وبوابة موافقة إلزامية للإرسال.',
      },
    ],
  },
  {
    version: '3.2.0',
    title: 'سياسات الثقة التلقائية والأتمتة بالأحداث وغرفة الفريق',
    date: 'ديسمبر 2026',
    highlights: [
      {
        tag: 'أمان',
        title: 'سياسات الثقة للاعتماد التلقائي المشروط',
        description: 'ضع سقفًا رقميًا وحدًا يوميًا للاعتماد التلقائي للأدوات الروتينية مع حظر دائم للأدوات المالية والحساسة.',
      },
      {
        tag: 'جديد',
        title: 'محفزات الأحداث وغرفة الفريق (Team Room)',
        description: 'شغّل الوكلاء تلقائيًا عند تغيّر سعر منافس أو تأخر شحنة أو هبوط ROAS، وتعاون مع أكثر من وكيل في غرفة واحدة.',
      },
    ],
  },
];

/** Returns true when the app updated to a version the user hasn't seen notes for yet. */
export function shouldShowWhatsNew(currentVersion: string, lastSeenVersion?: string | null): boolean {
  const clean = String(currentVersion || '').trim();
  if (!clean) return false;
  return clean !== String(lastSeenVersion || '').trim();
}

/** Finds release notes matching `version`, with a clean fallback for future unlisted patch versions. */
export function getReleaseNotesForVersion(version: string): {
  current: ReleaseNoteEntry;
  previous: ReleaseNoteEntry[];
} {
  const clean = String(version || '').trim();
  const exactIndex = RELEASE_NOTES.findIndex((r) => r.version === clean);
  if (exactIndex >= 0) {
    return {
      current: RELEASE_NOTES[exactIndex],
      previous: RELEASE_NOTES.filter((_, idx) => idx !== exactIndex),
    };
  }
  // Match same major.minor (e.g. 3.5.1 -> 3.5.0 notes with updated badge), or clean generic entry.
  const minorPrefix = clean.split('.').slice(0, 2).join('.');
  const minorMatch = minorPrefix ? RELEASE_NOTES.find((r) => r.version.startsWith(`${minorPrefix}.`)) : undefined;
  if (minorMatch) {
    return {
      current: { ...minorMatch, version: clean || minorMatch.version },
      previous: RELEASE_NOTES.filter((r) => r.version !== minorMatch.version),
    };
  }
  return {
    current: {
      version: clean || RELEASE_NOTES[0].version,
      title: `تحديث جديد للبرنامج (v${clean || RELEASE_NOTES[0].version})`,
      date: 'حديثًا',
      highlights: [
        {
          tag: 'تحسين',
          title: 'تحسينات في الأداء والاستقرار والأمان',
          description: 'يتضمن هذا التحديث إصلاحات وتحسينات مستمرة لتجربة عمل أسرع وأكثر ثباتًا مع وكلاء شركتك.',
        },
      ],
    },
    previous: RELEASE_NOTES,
  };
}
