/**
 * أدوات الربط اليدوي للحساب الإعلاني — بدون أي اتصال بميتا.
 * الصيغة الموحّدة المحفوظة: `act_<digits>`.
 */

export const normalizeAdAccountDigits = (value: string): string =>
  String(value || "")
    .trim()
    .replace(/^act_/i, "")
    .replace(/\s+/g, "");

/** يقبل `123456789` أو `act_123456789` ويرجّع `act_123456789`. */
export const normalizeAdAccountIdInput = (value: string): string => {
  const digits = normalizeAdAccountDigits(value);
  return digits && /^\d+$/.test(digits) ? `act_${digits}` : String(value || "").trim();
};

/** فاضي = مسموح (يعني بدون ربط). غير كده لازم 5 أرقام على الأقل. */
export const isValidAdAccountIdInput = (value: string): boolean => {
  const raw = String(value || "").trim();
  if (!raw) return true;
  const digits = normalizeAdAccountDigits(raw);
  return /^\d{5,}$/.test(digits);
};

/** قيمة موحّدة للمقارنة بين ID محفوظ في ميتا و ID العميل. */
export const toComparableAdAccountId = (value: string): string =>
  normalizeAdAccountDigits(value);

/** يحوّل accountId الراجع من Meta (أرقام) إلى الصيغة المحفوظة `act_...`. */
export const toStoredAdAccountId = (value: string): string => {
  const digits = normalizeAdAccountDigits(value);
  return digits ? `act_${digits}` : "";
};
