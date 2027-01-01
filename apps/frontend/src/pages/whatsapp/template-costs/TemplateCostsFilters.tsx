import React from "react";
import { Download, Globe2, Search } from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  CATEGORY_LABELS,
  categoryLabel,
  formatCount,
  statusLabel,
  templateLabel,
  type TemplateCostRow,
} from "./display";

interface TemplateCostsFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
  hideZero: boolean;
  onHideZeroChange: (value: boolean) => void;
  visibleCount: number;
  totalCount: number;
  timezone: string | null;
  currency: string;
  templates: TemplateCostRow[];
  startDate: string;
  endDate: string;
}

function csvCell(value: string | number | null | undefined) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function downloadCsv(templates: TemplateCostRow[], currency: string, startDate: string, endDate: string) {
  const headers = [
    "القالب",
    "اسم Meta",
    "اللغة",
    "الفئة",
    "الحالة",
    "المرسل",
    "المسلم",
    "التكلفة",
    "العملة",
  ];
  const lines = [headers.map(csvCell).join(",")];
  for (const row of templates) {
    lines.push([
      templateLabel(row),
      row.name,
      row.language || "",
      categoryLabel(row.category),
      statusLabel(row.status),
      row.sent,
      row.delivered,
      Number(row.cost || 0).toFixed(6),
      currency,
    ].map(csvCell).join(","));
  }
  const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `whatsapp-template-costs_${startDate || "start"}_${endDate || "end"}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export const TemplateCostsFilters: React.FC<TemplateCostsFiltersProps> = ({
  search,
  onSearchChange,
  category,
  onCategoryChange,
  hideZero,
  onHideZeroChange,
  visibleCount,
  totalCount,
  timezone,
  currency,
  templates,
  startDate,
  endDate,
}) => (
  <div className="flex flex-col gap-2.5 border-t border-border/70 px-3 py-2.5 sm:px-5">
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          aria-label="بحث في القوالب"
          data-testid="template-costs-search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="ابحث باسم القالب..."
          className="h-9 w-full rounded-lg border border-border bg-background ps-8 pe-3 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-xs"
        />
      </div>
      <select
        aria-label="فئة القالب"
        data-testid="template-costs-category"
        value={category}
        onChange={(event) => onCategoryChange(event.target.value)}
        className="h-9 rounded-lg border border-border bg-background px-2.5 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-xs"
      >
        <option value="ALL">كل الفئات</option>
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <option key={key} value={key}>{label}</option>
        ))}
      </select>
      <label className="flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
        <input
          type="checkbox"
          data-testid="template-costs-hide-zero"
          checked={hideZero}
          onChange={(event) => onHideZeroChange(event.target.checked)}
          className="size-3.5 accent-primary"
        />
        إخفاء بدون تكلفة
      </label>
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {timezone ? (
          <span
            className="inline-flex items-center gap-1 text-[10px] text-muted-foreground"
            data-testid="template-costs-timezone"
          >
            <Globe2 className="size-3" />
            <span className="font-mono" dir="ltr">{timezone}</span>
          </span>
        ) : null}
        <span className="text-[11px] tabular-nums text-muted-foreground" data-testid="template-costs-count">
          {formatCount(visibleCount)} من {formatCount(totalCount)}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="template-costs-export"
          disabled={templates.length === 0}
          onClick={() => downloadCsv(templates, currency, startDate, endDate)}
          className="h-8 gap-1.5 rounded-lg px-2.5 text-xs"
        >
          <Download className="size-3.5" />
          تصدير CSV
        </Button>
      </div>
    </div>
  </div>
);
