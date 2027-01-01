import React from "react";

import { Badge } from "@/components/ui/badge";

export interface TemplateCostRow {
  id: string;
  name: string;
  localName: string | null;
  language: string | null;
  category: string | null;
  status: string | null;
  sent: number;
  delivered: number;
  cost: number;
  costPerDelivered: number | null;
}

interface TemplateCostsTableProps {
  templates: TemplateCostRow[];
  currency: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  MARKETING: "تسويقي",
  UTILITY: "خدمي",
  AUTHENTICATION: "مصادقة",
};

const STATUS_LABELS: Record<string, string> = {
  APPROVED: "معتمد",
  PENDING: "قيد المراجعة",
  REJECTED: "مرفوض",
  PAUSED: "موقوف",
  DISABLED: "معطّل",
  LIMIT_EXCEEDED: "تجاوز الحد",
  IN_APPEAL: "قيد الاستئناف",
  DELETED: "محذوف",
};

export function formatCost(value: number) {
  return (Number(value) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function formatCount(value: number) {
  return (Number(value) || 0).toLocaleString("en-US");
}

function templateLabel(row: TemplateCostRow) {
  return row.localName || row.name;
}

function templateMeta(row: TemplateCostRow) {
  return [
    row.localName ? row.name : null,
    row.language,
    row.status ? STATUS_LABELS[row.status] || row.status : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function categoryLabel(category: string | null) {
  if (!category) return "—";
  return CATEGORY_LABELS[category] || category;
}

export const TemplateCostsTable: React.FC<TemplateCostsTableProps> = ({ templates, currency }) => {
  if (templates.length === 0) {
    return (
      <div className="border-t border-border/70 px-4 py-12 text-center text-sm text-muted-foreground">
        لا توجد قوالب Meta لعرضها.
      </div>
    );
  }

  return (
    <>
      <div className="hidden border-t border-border/70 md:block">
        <table className="w-full text-start text-sm" data-testid="template-costs-table">
          <thead>
            <tr className="bg-muted/30 text-[11px] text-muted-foreground">
              <th className="px-5 py-2.5 text-start font-medium">القالب</th>
              <th className="px-3 py-2.5 text-start font-medium">الفئة</th>
              <th className="px-3 py-2.5 text-end font-medium">الرسائل المسلّمة</th>
              <th className="px-5 py-2.5 text-end font-medium">
                التكلفة{currency ? ` (${currency})` : ""}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {templates.map((row) => (
              <tr key={row.id} data-testid="template-cost-row" className="transition-colors hover:bg-muted/20">
                <td className="max-w-[420px] px-5 py-3">
                  <p className="truncate font-medium text-foreground">{templateLabel(row)}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {templateMeta(row) || "—"}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <Badge
                    variant="outline"
                    className="rounded-full border-border/70 bg-muted/40 text-[10px] font-medium text-muted-foreground"
                  >
                    {categoryLabel(row.category)}
                  </Badge>
                </td>
                <td className="px-3 py-3 text-end font-mono text-sm tabular-nums text-foreground">
                  {formatCount(row.delivered)}
                </td>
                <td className="px-5 py-3 text-end font-mono text-sm font-semibold tabular-nums text-foreground">
                  {formatCost(row.cost)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-border/70 border-t border-border/70 md:hidden" data-testid="template-costs-list">
        {templates.map((row) => (
          <div key={row.id} data-testid="template-cost-row" className="flex items-start justify-between gap-3 px-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{templateLabel(row)}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {templateMeta(row) || "—"}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className="rounded-full border-border/70 bg-muted/40 text-[10px] font-medium text-muted-foreground"
                >
                  {categoryLabel(row.category)}
                </Badge>
                <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                  {formatCount(row.delivered)} مسلّمة
                </span>
              </div>
            </div>
            <div className="shrink-0 text-end">
              <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                {formatCost(row.cost)}
              </p>
              {currency ? (
                <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{currency}</p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </>
  );
};
