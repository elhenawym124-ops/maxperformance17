/**
 * Enum options for the customer list filters.
 * Values must match the backend enums (lead_source / lead_stage / lead_priority / customers_customerRating).
 */

export interface FilterOption {
  value: string;
  label: string;
}

export const CUSTOMER_SOURCE_OPTIONS: FilterOption[] = [
  { value: "WHATSAPP", label: "واتساب" },
  { value: "FACEBOOK", label: "فيسبوك / ماسنجر" },
  { value: "INSTAGRAM", label: "إنستغرام" },
  { value: "TIKTOK", label: "تيك توك" },
  { value: "WEBSITE", label: "المتجر / الموقع" },
  { value: "CALL", label: "مكالمة هاتفية" },
  { value: "REFERRAL", label: "ترشيح عميل" },
  { value: "WALK_IN", label: "زيارة للفرع" },
  { value: "OTHER", label: "أخرى" },
];

export const CUSTOMER_STAGE_OPTIONS: FilterOption[] = [
  { value: "NEW_LEAD", label: "ليد جديد" },
  { value: "CONTACTED", label: "تم التواصل" },
  { value: "INTERESTED", label: "مهتم" },
  { value: "FOLLOW_UP_SCHEDULED", label: "متابعة مجدولة" },
  { value: "PROPOSAL_SENT", label: "عرض مرسل" },
  { value: "NEGOTIATION", label: "تفاوض" },
  { value: "CONVERTED", label: "تم التحويل" },
  { value: "NOT_INTERESTED", label: "غير مهتم" },
  { value: "LOST", label: "مفقود" },
];

export const CUSTOMER_PRIORITY_OPTIONS: FilterOption[] = [
  { value: "HOT", label: "ساخن" },
  { value: "WARM", label: "متوسط" },
  { value: "COLD", label: "بارد" },
];

export const CUSTOMER_RATING_OPTIONS: FilterOption[] = [
  { value: "EXCELLENT", label: "ممتاز" },
  { value: "GOOD", label: "جيد" },
  { value: "AVERAGE", label: "متوسط" },
  { value: "POOR", label: "ضعيف" },
  { value: "UNKNOWN", label: "غير مُقيّم" },
];

const labelOf = (options: FilterOption[], value?: string | null) =>
  options.find((option) => option.value === value)?.label || "";

export const getSourceLabel = (value?: string | null) =>
  labelOf(CUSTOMER_SOURCE_OPTIONS, value);

export const getSourceOption = (value?: string | null) =>
  CUSTOMER_SOURCE_OPTIONS.find((option) => option.value === value);
