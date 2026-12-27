import React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Plus, Calendar, CreditCard } from "lucide-react";
import type { EnrollmentActivationFilter, RenewalSummary } from "./types";

export interface EnrollmentsToolbarProps {
  renewalSummary: RenewalSummary | null;
  activationFilter: EnrollmentActivationFilter;
  setActivationFilter: (filter: EnrollmentActivationFilter) => void;
  enrollmentsCount: number;
  activeCount: number;
  inactiveCount: number;
  onAddEnrollment: () => void;
}

export const EnrollmentsToolbar: React.FC<EnrollmentsToolbarProps> = ({
  renewalSummary,
  activationFilter,
  setActivationFilter,
  enrollmentsCount,
  activeCount,
  inactiveCount,
  onAddEnrollment,
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-base font-bold text-foreground">
          {t("education.enrollments.title", isEn ? "Subscriptions Management" : "إدارة الاشتراكات")}
        </h2>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAddEnrollment}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg hover:bg-primary/90 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            {t("education.enrollments.addEnrollment", isEn ? "Add New Subscription" : "إضافة اشتراك جديد")}
          </button>
          <Link
            to="/admin/education/demo-day?tab=registrations"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-background border border-border text-foreground text-xs font-semibold rounded-lg hover:bg-muted"
          >
            <Calendar className="w-3.5 h-3.5 text-primary" />
            {isEn ? "Registrations Board" : "متابعة التسجيلات"}
          </Link>
          <Link
            to="/admin/education/payments"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-background border border-border text-foreground text-xs font-semibold rounded-lg hover:bg-muted"
          >
            <CreditCard className="w-3.5 h-3.5" />
            {isEn ? "Payments & Collections" : "المدفوعات والتحصيل"}
          </Link>
        </div>
      </div>

      {/* Renewal summary - renewals, recurring revenue, expiring soon */}
      {renewalSummary && (
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-card border border-border/80 rounded-xl px-3 py-2">
            <div className="text-[10px] text-muted-foreground">{isEn ? "Renewals (6 mo)" : "تجديدات (6 شهور)"}</div>
            <div className="text-sm font-bold text-foreground font-mono tabular-nums">
              {renewalSummary.renewals}
              <span className="text-[10px] font-normal text-muted-foreground ms-1">
                {renewalSummary.amount.toLocaleString()} {isEn ? "EGP" : "ج.م"}
              </span>
            </div>
          </div>
          <div className="bg-card border border-border/80 rounded-xl px-3 py-2">
            <div className="text-[10px] text-muted-foreground">{isEn ? "Monthly recurring" : "إيراد شهري متكرر"}</div>
            <div className="text-sm font-bold text-foreground font-mono tabular-nums">
              {renewalSummary.mrr.toLocaleString()}
              <span className="text-[10px] font-normal text-muted-foreground ms-1">{isEn ? "EGP" : "ج.م"}</span>
            </div>
          </div>
          <div className="bg-card border border-border/80 rounded-xl px-3 py-2">
            <div className="text-[10px] text-muted-foreground">{isEn ? "Expiring in 7 days" : "تنتهي خلال 7 أيام"}</div>
            <div
              className={`text-sm font-bold font-mono tabular-nums ${
                renewalSummary.expiringIn7Days > 0 ? "text-warning" : "text-foreground"
              }`}
            >
              {renewalSummary.expiringIn7Days}
              {renewalSummary.activeWithoutExpiry > 0 && (
                <span className="text-[10px] font-normal text-muted-foreground ms-1">
                  {isEn
                    ? `(${renewalSummary.activeWithoutExpiry} without date)`
                    : `(${renewalSummary.activeWithoutExpiry} بدون تاريخ)`}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Activation filter - active subscriptions are the default view */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
        {([
          { key: "active" as const, label: isEn ? "Active" : "نشطة", count: activeCount },
          { key: "inactive" as const, label: isEn ? "Inactive" : "معطلة", count: inactiveCount },
          { key: "all" as const, label: isEn ? "All" : "الكل", count: enrollmentsCount },
        ]).map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setActivationFilter(chip.key)}
            className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
              activationFilter === chip.key
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-muted-foreground border-border hover:bg-muted"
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
