import React from "react";
import { useTranslation } from "react-i18next";
import type { PartnerInfo, PartnerEarnings } from "./PartnerPortalPage";

/** Partner profile: static identity + revenue-share terms. */
export default function PartnerProfileTab({
  partner,
  earnings,
}: {
  partner: PartnerInfo;
  earnings: PartnerEarnings | null;
}) {
  const { t } = useTranslation();

  const rows: { label: string; value: string }[] = [
    { label: t("partner.profile.company", "الشركة"), value: partner.companyName || "—" },
    { label: t("partner.profile.contact", "مسؤول التواصل"), value: partner.contactName || "—" },
    { label: t("partner.profile.since", "شريك منذ"), value: partner.decidedAt ? new Date(partner.decidedAt).toLocaleDateString("ar-EG") : "—" },
    {
      label: t("partner.profile.share", "نسبة الحصة"),
      value: `${earnings?.revenueSharePct ?? partner.revenueSharePct}%`,
    },
  ];

  return (
    <div className="max-w-xl rounded-xl border border-border/60 bg-card overflow-hidden">
      {rows.map((row, idx) => (
        <div
          key={row.label}
          className={`flex items-center justify-between px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
        >
          <span className="text-xs text-muted-foreground">{row.label}</span>
          <span className="text-xs font-semibold text-foreground">{row.value}</span>
        </div>
      ))}
    </div>
  );
}
