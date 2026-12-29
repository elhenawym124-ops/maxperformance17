import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import type { WidgetDefinition, WidgetData } from "./types";

export function AppWidgetRow({ widget, data }: { widget: WidgetDefinition; data: WidgetData }) {
  const { t: translate } = useTranslation();
  const t = translate as (key: string) => string;
  const navigate = useNavigate();
  const Icon = widget.icon;

  return (
    <button
      type="button"
      onClick={() => navigate(widget.href)}
      className="flex min-w-0 items-center gap-3 bg-card p-4 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{t(widget.titleKey)}</span>
      {data.metrics.slice(0, 2).map((metric) => (
        <span key={metric.label} className="shrink-0 text-end">
          <span className="block text-sm font-bold tabular-nums text-foreground">{metric.value}</span>
          <span className="block text-[11px] text-muted-foreground">{t(metric.label)}</span>
        </span>
      ))}
    </button>
  );
}
