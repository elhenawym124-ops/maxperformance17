import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Plus, Calendar, CreditCard } from "lucide-react";
import type { EnrollmentActivationFilter, RenewalSummary } from "./types";
import { EducationPageHeader } from "../EducationPageHeader";

export interface EnrollmentsHeaderProps {
  enrollmentsCount: number;
  onAddEnrollment: () => void;
}

/** Page title, subscription count and the page-level actions. */
export const EnrollmentsHeader: React.FC<EnrollmentsHeaderProps> = ({ enrollmentsCount, onAddEnrollment }) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const secondary =
    "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] transition-transform";

  return (
    <EducationPageHeader
      title={t("education.enrollments.title", isEn ? "Subscriptions" : "الاشتراكات")}
      count={enrollmentsCount}
      actions={
        <>
          <button
            type="button"
            onClick={onAddEnrollment}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-transform"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("education.enrollments.addEnrollment", isEn ? "New subscription" : "اشتراك جديد")}
          </button>
          <Link to="/admin/education/demo-day?tab=registrations" className={secondary}>
            <Calendar className="h-3.5 w-3.5" />
            {isEn ? "Registrations" : "متابعة التسجيلات"}
          </Link>
          <Link to="/admin/education/payments" className={secondary}>
            <CreditCard className="h-3.5 w-3.5" />
            {isEn ? "Payments" : "المدفوعات"}
          </Link>
        </>
      }
    />
  );
};

export interface EnrollmentsToolbarProps {
  renewalSummary: RenewalSummary | null;
  activationFilter: EnrollmentActivationFilter;
  setActivationFilter: (filter: EnrollmentActivationFilter) => void;
  enrollmentsCount: number;
  activeCount: number;
  inactiveCount: number;
}

/** Renewal figures and the activation filter, at the top of the subscriptions surface. */
export const EnrollmentsToolbar: React.FC<EnrollmentsToolbarProps> = ({
  renewalSummary,
  activationFilter,
  setActivationFilter,
  enrollmentsCount,
  activeCount,
  inactiveCount,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const currency = isEn ? "EGP" : "ج.م";

  const cells = renewalSummary
    ? [
        {
          key: "renewals",
          label: isEn ? "Renewals (6 mo)" : "تجديدات آخر 6 شهور",
          value: renewalSummary.renewals.toLocaleString("en-US"),
          note: `${renewalSummary.amount.toLocaleString("en-US")} ${currency}`,
          warn: false,
        },
        {
          key: "mrr",
          label: isEn ? "Monthly recurring" : "إيراد شهري متكرر",
          value: renewalSummary.mrr.toLocaleString("en-US"),
          note: currency,
          warn: false,
        },
        {
          key: "expiring",
          label: isEn ? "Expiring in 7 days" : "تنتهي خلال 7 أيام",
          value: renewalSummary.expiringIn7Days.toLocaleString("en-US"),
          note:
            renewalSummary.activeWithoutExpiry > 0
              ? isEn
                ? `${renewalSummary.activeWithoutExpiry} without date`
                : `${renewalSummary.activeWithoutExpiry} بدون تاريخ`
              : "",
          warn: renewalSummary.expiringIn7Days > 0,
        },
      ]
    : [];

  const chips = [
    { key: "active" as const, label: isEn ? "Active" : "نشطة", count: activeCount },
    { key: "inactive" as const, label: isEn ? "Inactive" : "معطلة", count: inactiveCount },
    { key: "all" as const, label: isEn ? "All" : "الكل", count: enrollmentsCount },
  ];

  return (
    <>
      {cells.length > 0 && (
        <div className="grid grid-cols-3 divide-x divide-border/70 rtl:divide-x-reverse border-b border-border/70">
          {cells.map((c) => (
            <div key={c.key} className="min-w-0 px-3 py-3 sm:px-4">
              <div className="truncate text-[11px] text-muted-foreground">{c.label}</div>
              <div
                className={`mt-1 font-mono text-base font-bold tabular-nums sm:text-lg ${
                  c.warn ? "text-warning" : "text-foreground"
                }`}
              >
                {c.value}
              </div>
              {c.note ? <div className="truncate text-[11px] text-muted-foreground">{c.note}</div> : null}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2.5 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden">
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setActivationFilter(chip.key)}
            aria-pressed={activationFilter === chip.key}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors active:scale-[0.97] ${
              activationFilter === chip.key
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-muted"
            }`}
          >
            {chip.label}
            <span className="font-mono tabular-nums opacity-80">{chip.count}</span>
          </button>
        ))}
      </div>
    </>
  );
};
