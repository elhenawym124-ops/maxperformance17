import React from "react";
import { Link } from "react-router-dom";
import type { DashboardFinance } from "./useDashboardData";
import { formatMoney } from "./dashboardFormat";

export interface DashboardKpiStripProps {
  isEn: boolean;
  todayCount: number;
  todayConfirmed: number;
  activeEnrollments: number;
  finance: DashboardFinance | null;
}

interface Cell {
  key: string;
  label: string;
  value: string;
  unit?: string;
  note?: string;
  to: string;
  tone?: "danger";
}

const GRID_COLS: Record<number, string> = {
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
};

export const DashboardKpiStrip: React.FC<DashboardKpiStripProps> = ({
  isEn,
  todayCount,
  todayConfirmed,
  activeEnrollments,
  finance,
}) => {
  const currency = isEn ? "EGP" : "ج.م";
  const cells: Cell[] = [
    {
      key: "today",
      label: isEn ? "Sessions today" : "حصص النهارده",
      value: String(todayCount),
      note: todayCount ? (isEn ? `${todayConfirmed} confirmed` : `${todayConfirmed} مؤكدة`) : undefined,
      to: "/admin/education/calendar",
    },
    {
      key: "enrollments",
      label: isEn ? "Active subscriptions" : "اشتراكات سارية",
      value: String(activeEnrollments),
      to: "/admin/education/enrollments",
    },
  ];
  if (finance) {
    cells.push(
      {
        key: "month",
        label: isEn ? "Collected this month" : "محصّل الشهر ده",
        value: formatMoney(finance.month),
        unit: currency,
        to: "/admin/education/payments",
      },
      {
        key: "overdue",
        label: isEn ? "Overdue installments" : "أقساط متأخرة",
        value: formatMoney(finance.overdue),
        unit: currency,
        to: "/admin/education/payments?tab=dues",
        tone: finance.overdue > 0 ? "danger" : undefined,
      }
    );
  }

  return (
    <div className={`grid ${GRID_COLS[cells.length]} [&>*]:border-border/70 [&>*+*]:border-s max-sm:[&>*:nth-child(3)]:border-s-0 max-sm:[&>*:nth-child(n+3)]:border-t`}>
      {cells.map((cell) => (
        <Link
          key={cell.key}
          to={cell.to}
          className="group min-w-0 px-4 py-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <span className="block truncate text-xs font-medium text-muted-foreground">{cell.label}</span>
          <span className="mt-1 flex items-baseline gap-1">
            <span
              className={`font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                cell.tone === "danger" ? "text-destructive" : "text-foreground"
              }`}
            >
              {cell.value}
            </span>
            {cell.unit ? <span className="text-xs text-muted-foreground">{cell.unit}</span> : null}
          </span>
          {cell.note ? <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{cell.note}</span> : null}
        </Link>
      ))}
    </div>
  );
};
