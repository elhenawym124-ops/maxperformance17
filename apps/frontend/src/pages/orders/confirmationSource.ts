import type { TFunction } from "i18next";

export const CONFIRMATION_SOURCE_KEYS = [
  "CUSTOMER_WHATSAPP",
  "EMPLOYEE",
  "UNCONFIRMED",
  "ONLINE_PAYMENT",
  "AI_AGENT",
  "EMPLOYEE_LEGACY",
] as const;

export type ConfirmationSourceKey = (typeof CONFIRMATION_SOURCE_KEYS)[number];

export type ManualConfirmationSource = "EMPLOYEE" | "UNCONFIRMED";

/** An order nobody really confirmed yet, so confirming it has to say how. */
export const needsConfirmationChoice = (source?: string | null): boolean =>
  !source || source === "UNCONFIRMED";

const CONFIRMATION_SOURCE_LABELS: Record<
  ConfirmationSourceKey,
  { i18nKey: string; defaultValue: string }
> = {
  CUSTOMER_WHATSAPP: {
    i18nKey: "orders.confirmationSourceCustomerWhatsapp",
    defaultValue: "العميل أكد من واتساب",
  },
  EMPLOYEE: {
    i18nKey: "orders.confirmationSourceEmployee",
    defaultValue: "تأكيد الموظف",
  },
  UNCONFIRMED: {
    i18nKey: "orders.confirmationSourceUnconfirmed",
    defaultValue: "بدون تأكيد",
  },
  ONLINE_PAYMENT: {
    i18nKey: "orders.confirmationSourceOnlinePayment",
    defaultValue: "مدفوع أونلاين",
  },
  AI_AGENT: {
    i18nKey: "orders.confirmationSourceAiAgent",
    defaultValue: "وكيل الذكاء الاصطناعي",
  },
  EMPLOYEE_LEGACY: {
    i18nKey: "orders.confirmationSourceEmployeeLegacy",
    defaultValue: "موظف (قبل التحديث)",
  },
};

export function getConfirmationSourceLabel(
  key: string | null | undefined,
  t: TFunction | ((k: string, opts?: any) => string),
): string {
  if (!key) return "";
  const entry =
    CONFIRMATION_SOURCE_LABELS[key as ConfirmationSourceKey];
  if (!entry) return key;
  return String(t(entry.i18nKey, { defaultValue: entry.defaultValue }));
}
