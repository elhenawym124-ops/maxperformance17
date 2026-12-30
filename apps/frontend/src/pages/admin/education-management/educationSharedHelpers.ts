// Education Shared Helpers: Age Levels, Credentials, Installments, Discounts, Timetables

export interface AgeLevel {
  id: string;
  name: string;
  code?: string;
  levelNumber: number;
  bracketLabel?: string;
  ageRange?: string;
}

export interface AgeBracket {
  key: string;
  label: string;
  ageFrom: number;
  ageTo: number;
  levels: AgeLevel[];
}

export type AgeLevelsResult = AgeLevel[] & {
  bracket: AgeBracket | null;
  levels: AgeLevel[];
};

export const AGE_BRACKETS: AgeBracket[] = [
  {
    key: "EARLY",
    label: "مرحلة البراعم (4 - 6 سنوات)",
    ageFrom: 4,
    ageTo: 6,
    levels: [
      { id: "early-1", name: "تمهيدي أ (Pre-1) - استكشاف وأساسيات", levelNumber: 1 },
      { id: "early-2", name: "تمهيدي ب (Pre-2) - تهيئة وتفاعل", levelNumber: 2 },
      { id: "early-3", name: "تأسيس مبكر (Early Foundation)", levelNumber: 3 },
    ],
  },
  {
    key: "JUNIOR",
    label: "مرحلة الناشئين (7 - 9 سنوات)",
    ageFrom: 7,
    ageTo: 9,
    levels: [
      { id: "junior-1", name: "المستوى 1: مبتدئ (Beginner)", levelNumber: 1 },
      { id: "junior-2", name: "المستوى 2: ابتدائي (Elementary)", levelNumber: 2 },
      { id: "junior-3", name: "المستوى 3: مشاريع تطبيقية", levelNumber: 3 },
    ],
  },
  {
    key: "INTERMEDIATE",
    label: "مرحلة اليافعين (10 - 13 سنة)",
    ageFrom: 10,
    ageTo: 13,
    levels: [
      { id: "mid-1", name: "المستوى 1: استكشاف ومنطق برمجيات", levelNumber: 1 },
      { id: "mid-2", name: "المستوى 2: متوسط (Intermediate)", levelNumber: 2 },
      { id: "mid-3", name: "المستوى 3: حل مشكلات وتطبيقات ذكية", levelNumber: 3 },
      { id: "mid-4", name: "المستوى 4: متقدم يافعين", levelNumber: 4 },
    ],
  },
  {
    key: "SENIOR",
    label: "مرحلة المتقدمين والشباب (14 - 18+ سنة)",
    ageFrom: 14,
    ageTo: 99,
    levels: [
      { id: "senior-1", name: "المستوى التأسيسي المكثف", levelNumber: 1 },
      { id: "senior-2", name: "المستوى المتوسط المتقدم", levelNumber: 2 },
      { id: "senior-3", name: "المستوى المتقدم والاحتراف", levelNumber: 3 },
      { id: "senior-4", name: "مستوى مشاريع التخرج والشهادات", levelNumber: 4 },
    ],
  },
];

export function getLevelsForAge(
  age?: number | string | null,
  packages?: Array<{ id: string; name: string; levelNumber?: number | null; ageFrom?: number | null; ageTo?: number | null }>
): AgeLevelsResult {
  // المسار الحقيقي للمركز هو الباقات المسجلة (كل باقة = مستوى برقم ومدى سن).
  // القائمة الثابتة تحت كانت تخالف باقات المركز الفعلية، فكانت شاشة الطالب
  // تعرض مستويات لا وجود لها في الباقات.
  const companyLevels = (packages || [])
    .filter((pkg) => pkg && Number(pkg.levelNumber) > 0)
    .map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      code: pkg.id,
      levelNumber: Number(pkg.levelNumber),
      ageFrom: pkg.ageFrom ?? undefined,
      ageTo: pkg.ageTo ?? undefined,
      bracketLabel: undefined,
      ageRange: undefined,
    }))
    .sort((a, b) => a.levelNumber - b.levelNumber);

  if (companyLevels.length > 0) {
    const num = Number(age);
    const hasAge = Boolean(age) && !Number.isNaN(num);
    const matching = hasAge
      ? companyLevels.filter(
        (lvl) =>
          (lvl.ageFrom === undefined || num >= Number(lvl.ageFrom)) &&
          (lvl.ageTo === undefined || num <= Number(lvl.ageTo))
      )
      : companyLevels;
    const levels = (matching.length > 0 ? matching : companyLevels).map((lvl) => {
      const range =
        lvl.ageFrom !== undefined && lvl.ageTo !== undefined
          ? `${lvl.ageFrom}-${lvl.ageTo} سنة`
          : undefined;
      return {
        id: lvl.id,
        name: lvl.name,
        code: lvl.code,
        levelNumber: lvl.levelNumber,
        bracketLabel: range,
        ageRange: range,
      } as AgeLevel;
    });
    const result = [...levels] as AgeLevelsResult;
    result.bracket = null;
    result.levels = levels;
    return result;
  }

  let bracket: AgeBracket | null = null;
  let levels: AgeLevel[] = [];

  if (!age || isNaN(Number(age))) {
    bracket = null;
    levels = AGE_BRACKETS.flatMap((b) =>
      b.levels.map((l) => ({
        ...l,
        code: l.id,
        bracketLabel: b.label,
        ageRange: `${b.ageFrom}-${b.ageTo}`,
      }))
    );
  } else {
    const num = Number(age);
    const matched = AGE_BRACKETS.find((b) => num >= b.ageFrom && num <= b.ageTo);
    if (matched) {
      bracket = matched;
      levels = matched.levels.map((l) => ({
        ...l,
        code: l.id,
        bracketLabel: matched.label,
        ageRange: `${matched.ageFrom}-${matched.ageTo}`,
      }));
    } else if (num < 4) {
      bracket = AGE_BRACKETS[0];
      levels = AGE_BRACKETS[0].levels.map((l) => ({
        ...l,
        code: l.id,
        bracketLabel: AGE_BRACKETS[0].label,
        ageRange: `${AGE_BRACKETS[0].ageFrom}-${AGE_BRACKETS[0].ageTo}`,
      }));
    } else {
      const senior = AGE_BRACKETS[AGE_BRACKETS.length - 1];
      bracket = senior;
      levels = senior.levels.map((l) => ({
        ...l,
        code: l.id,
        bracketLabel: senior.label,
        ageRange: `${senior.ageFrom}+`,
      }));
    }
  }

  const result = [...levels] as AgeLevelsResult;
  result.bracket = bracket;
  result.levels = levels;
  return result;
}

export function generateAutoCredentials(
  studentName = "",
  phone = "",
  code = ""
): { username: string; password: string } {
  const cleanCode = String(code || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  let username = "";
  if (cleanCode.length >= 2) {
    username = cleanCode;
  }

  let clean = "";
  if (studentName) {
    clean = String(studentName)
      .trim()
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase();
  }

  const digits = String(phone || "").replace(/\D/g, "");
  const rnd = Math.floor(1000 + Math.random() * 9000);

  if (!username) {
    if (clean && clean.length >= 2) {
      username = `stu_${clean}_${rnd}`;
    } else if (digits.length >= 4) {
      username = `stu_${digits.slice(-4)}_${rnd}`;
    } else {
      username = `stu_${rnd}`;
    }
  }

  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let token = "";
  for (let i = 0; i < 4; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const password = `Edu@${token}${Math.floor(10 + Math.random() * 90)}`;

  return { username, password };
}

/**
 * توليد بريد إلكتروني افتراضي صحيح ومعتمد لولي الأمر
 * يضمن عدم وجود أي إيميل منقوص مثل @student.maxp.online
 */
export function generateGuardianDefaultEmail({
  phone = "",
  name = "",
  code = "",
}: {
  phone?: string;
  name?: string;
  code?: string;
} = {}): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length >= 7) {
    return `parent.${digits}@maxp.online`;
  }

  const cleanCode = String(code || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (cleanCode.length >= 2) {
    return `parent.${cleanCode}@maxp.online`;
  }

  let cleanName = "";
  if (name) {
    cleanName = String(name)
      .trim()
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase();
  }
  const rnd = Math.floor(10000 + Math.random() * 90000);
  if (cleanName && cleanName.length >= 2) {
    return `parent.${cleanName}_${rnd}@maxp.online`;
  }

  return `parent.p${rnd}@maxp.online`;
}

export interface InstallmentPlan {
  installmentNumber: number;
  amount: number;
  dueDate: string;
  status: "PAID" | "PENDING";
  paidAt?: string;
  notes?: string;
}

export function calculateInstallmentSchedule(
  totalAmount: number,
  count: number,
  startDate?: string
): InstallmentPlan[] {
  const baseDate = startDate ? new Date(startDate) : new Date();
  const safeTotal = Math.max(0, Number(totalAmount) || 0);
  // أي عدد أقساط من 1 لـ24 (مثال: ليفل مدته 3 شهور = 3 أقساط شهرية)
  const total = Math.min(24, Math.max(1, Math.floor(Number(count) || 1)));
  const plans: InstallmentPlan[] = [];

  if (total === 1) {
    plans.push({
      installmentNumber: 1,
      amount: safeTotal,
      dueDate: baseDate.toISOString().split("T")[0],
      status: "PAID",
      paidAt: baseDate.toISOString(),
      notes: "دفعة كاملة عند التسجيل",
    });
    return plans;
  }

  const part = Math.round(safeTotal / total);
  for (let i = 1; i <= total; i += 1) {
    // From the 29th on, a shorter month takes its last day instead of moving into the next one.
    const due = new Date(baseDate);
    due.setMonth(due.getMonth() + (i - 1));
    if (due.getDate() !== baseDate.getDate()) due.setDate(0);
    plans.push({
      installmentNumber: i,
      amount: i === total ? safeTotal - part * (total - 1) : part,
      dueDate: due.toISOString().split("T")[0],
      status: i === 1 ? "PAID" : "PENDING",
      ...(i === 1 ? { paidAt: baseDate.toISOString() } : {}),
      notes: i === 1 ? "دفعة أولى عند التسجيل" : `القسط ${i} بعد ${i - 1} شهر`,
    });
  }

  return plans;
}

import type { EducationCustomDiscount } from "./types";

/** تاريخ انتهاء التجديد: يمتد من الأبعد بين "الآن" و"تاريخ الانتهاء الحالي".
 *  التواريخ المحلية (YYYY-MM-DD) تُفسَّر وتُعاد بتوقيت المستخدم - بدون انزياح يوم بسبب UTC. */
export function computeRenewalExpiry(
  currentExpiry: string | Date | null | undefined,
  months: number,
  now: Date = new Date()
): string {
  const safeMonths = Math.min(24, Math.max(1, Math.floor(Number(months) || 1)));
  const toLocalISO = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseLocal = (value: string | Date): Date => {
    if (value instanceof Date) return new Date(value.getTime());
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return new Date(value);
  };
  const current = currentExpiry ? parseLocal(currentExpiry) : null;
  const base = current && !Number.isNaN(current.getTime()) && current > now ? current : new Date(now.getTime());
  const next = new Date(base);
  next.setMonth(next.getMonth() + safeMonths);
  return toLocalISO(next);
}

export const DEFAULT_EDUCATION_DISCOUNTS: EducationCustomDiscount[] = [
  {
    id: "disc_sibling",
    nameAr: "خصم الأخوات (15%)",
    nameEn: "Sibling Discount (15%)",
    type: "PERCENTAGE",
    value: 15,
    minSiblings: 2,
    isActive: true,
    description: "خصم تلقائي عند تسجيل أكثر من طالب لنفس ولي الأمر",
  },
  {
    id: "disc_seasonal",
    nameAr: "عرض ترويجي / مواسم (20%)",
    nameEn: "Seasonal Promo (20%)",
    type: "PERCENTAGE",
    value: 20,
    code: "SEASON20",
    isActive: true,
    description: "خصم العروض والمواسم الدراسية",
  },
  {
    id: "disc_cash",
    nameAr: "خصم الدفع النقدي الفوري",
    nameEn: "Full Cash Payment",
    type: "FIXED",
    value: 100,
    isActive: false,
    description: "خصم ثابت عند سداد كامل الاشتراك كاش",
  },
];

export const DISCOUNT_TYPES = [
  { id: "NONE", labelAr: "بدون خصم", labelEn: "No Discount" },
  { id: "SIBLING", labelAr: "خصم أخوات (15%)", labelEn: "Sibling Discount (15%)", defaultPercent: 15 },
  { id: "SEASONAL", labelAr: "خصم مواسم / عروض (20%)", labelEn: "Seasonal Promo (20%)", defaultPercent: 20 },
  { id: "CUSTOM", labelAr: "خصم مخصص (قيمة يدوية)", labelEn: "Custom Discount", defaultPercent: 0 },
];

export function computeDiscountAndFinal(
  price: number,
  discountType: string,
  customAmount?: number,
  customDiscounts?: EducationCustomDiscount[]
): { discountAmount: number; finalAmount: number } {
  const base = Math.max(0, Number(price) || 0);
  if (!discountType || discountType === "NONE") {
    return { discountAmount: 0, finalAmount: base };
  }

  // Check custom dynamic discounts first
  if (Array.isArray(customDiscounts) && customDiscounts.length > 0) {
    const matched = customDiscounts.find((d) => d && d.id === discountType);
    if (matched) {
      let disc = 0;
      if (customAmount !== undefined && customAmount > 0) {
        disc = Math.min(base, Number(customAmount));
      } else if (matched.type === "PERCENTAGE") {
        const rate = Math.min(100, Math.max(0, Number(matched.value) || 0)) / 100;
        disc = Math.round(base * rate);
      } else if (matched.type === "FIXED") {
        disc = Math.min(base, Math.round(Number(matched.value) || 0));
      }
      return { discountAmount: disc, finalAmount: Math.max(0, base - disc) };
    }
  }

  // Legacy fallback types
  if (discountType === "SIBLING" || discountType === "SIBLINGS") {
    const disc = customAmount !== undefined && customAmount > 0 ? customAmount : Math.round(base * 0.15);
    return { discountAmount: disc, finalAmount: Math.max(0, base - disc) };
  }

  if (discountType === "SEASONAL") {
    const disc = customAmount !== undefined && customAmount > 0 ? customAmount : Math.round(base * 0.20);
    return { discountAmount: disc, finalAmount: Math.max(0, base - disc) };
  }

  if (discountType === "CUSTOM") {
    const disc = Math.min(base, Math.max(0, Number(customAmount) || 0));
    return { discountAmount: disc, finalAmount: Math.max(0, base - disc) };
  }

  return { discountAmount: 0, finalAmount: base };
}
