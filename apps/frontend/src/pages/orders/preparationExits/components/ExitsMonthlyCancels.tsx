import React from "react";
import type { TFunction } from "i18next";
import { useQuery } from "@tanstack/react-query";
import { fetchMonthlyCancels, type CancelReasonCount } from "../preparationExitsApi";

interface Props {
  t: TFunction;
  lang: string;
  companyId: string;
  /** YYYY-MM */
  month: string;
}

const Figure: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <span className="inline-flex items-baseline gap-1">
    <span className="font-mono tabular-nums font-semibold text-foreground">{value}</span>
    {label}
  </span>
);

const Line: React.FC<{
  title: string;
  figures: [string, number][];
  reasons: CancelReasonCount[];
}> = ({ title, figures, reasons }) => (
  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-border/70 px-3 py-2 text-sm text-muted-foreground last:border-b-0 sm:px-5">
    <span className="font-medium text-foreground">{title}</span>
    {figures
      .filter(([, value], index) => index === 0 || value > 0)
      .map(([label, value]) => (
        <Figure key={label} label={label} value={value} />
      ))}
    {reasons.length > 0 && (
      <span className="flex basis-full flex-wrap gap-x-3 gap-y-1 text-xs">
        {reasons.slice(0, 6).map((reason) => (
          <Figure key={reason.label} label={reason.label} value={reason.count} />
        ))}
      </span>
    )}
  </div>
);

export const ExitsMonthlyCancels: React.FC<Props> = ({ t, lang, companyId, month }) => {
  const { data } = useQuery({
    queryKey: ["preparation-exits", companyId, "monthly-cancels", month],
    queryFn: ({ signal }) => fetchMonthlyCancels(month, signal),
    staleTime: 60_000,
  });
  if (!data || (data.preparation.total === 0 && data.whatsapp.asked === 0)) return null;

  const monthName = new Intl.DateTimeFormat(lang.startsWith("en") ? "en" : "ar-EG", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${data.month}-01T00:00:00Z`));
  const { preparation, whatsapp } = data;
  const key = (name: string) => String(t(`preparationExits.monthly.${name}`));

  return (
    <section className="border-b border-border/70">
      {preparation.total > 0 && (
        <Line
          title={String(t("preparationExits.monthly.inPreparation", { month: monthName }))}
          figures={[
            [key("requests"), preparation.total],
            [key("stopped"), preparation.stopped],
            [key("rejected"), preparation.rejected],
            [key("shippedAnyway"), preparation.shippedAnyway],
            [key("waiting"), preparation.waiting],
          ]}
          reasons={preparation.reasons}
        />
      )}
      {whatsapp.asked > 0 && (
        <Line
          title={String(t("preparationExits.monthly.whatsapp", { month: monthName }))}
          figures={[
            [key("asked"), whatsapp.asked],
            [key("changed"), whatsapp.changed],
            [key("postponed"), whatsapp.postponed],
            [key("kept"), whatsapp.kept],
            [key("cancelled"), whatsapp.cancelled],
          ]}
          reasons={whatsapp.reasons}
        />
      )}
    </section>
  );
};
