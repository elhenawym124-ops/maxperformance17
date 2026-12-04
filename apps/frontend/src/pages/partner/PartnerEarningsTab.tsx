import React from "react";
import { useTranslation } from "react-i18next";
import { Wallet } from "lucide-react";
import type { PartnerEarnings } from "./PartnerPortalPage";

/** Partner earnings: computed from live marketplace subscriptions × share rate. */
export default function PartnerEarningsTab({ earnings }: { earnings: PartnerEarnings | null }) {
  const { t } = useTranslation();

  if (!earnings) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 p-8 text-center text-xs text-muted-foreground">
        {t("partner.earnings.empty", "لا توجد أرباح بعد — تُحسب عند توظيف تجار لإيجنتاتك")}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: t("partner.earnings.monthly", "الربح الشهري"),
            value: `${earnings.monthlyEarnings.toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.lifetime", "إجمالي الأرباح"),
            value: `${earnings.lifetimeEarnings.toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.activeMerchants", "تجار نشطون"),
            value: String(earnings.activeMerchants),
          },
          {
            label: t("partner.earnings.share", "نسبة الشريك"),
            value: `${earnings.revenueSharePct}%`,
          },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-border/60 bg-card p-3.5">
            <p className="text-[11px] text-muted-foreground">{card.label}</p>
            <p className="text-base font-bold text-foreground font-mono tabular-nums mt-1">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {earnings.rows.length > 0 && (
        <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
          {earnings.rows.map((row, idx) => (
            <div
              key={`${row.companyId}-${row.templateSlug}`}
              className={`flex items-center gap-3 px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
            >
              <Wallet className="size-4 text-primary shrink-0 stroke-[1.5]" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground truncate">{row.agentName}</p>
                <p className="text-[11px] text-muted-foreground font-mono">{row.templateSlug}</p>
              </div>
              <span className="text-xs text-muted-foreground font-mono tabular-nums">
                {row.monthlyPrice.toLocaleString("ar-EG")} ج.م
              </span>
              <span className="text-xs font-semibold text-primary font-mono tabular-nums">
                +{row.shareAmount.toLocaleString("ar-EG")} ج.م
              </span>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        {t(
          "partner.earnings.payoutNote",
          "السحوبات باعتماد فريق المنصة من نظام الشركاء الحالي.",
        )}
      </p>
    </div>
  );
}
