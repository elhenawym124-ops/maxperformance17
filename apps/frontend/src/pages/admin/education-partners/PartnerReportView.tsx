import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { EducationStatStrip } from "../education-management/EducationStatStrip";
import { downloadPartnerReport, getPartnerReport } from "./partnersApi";
import { currencyUnit, kindLabel, money } from "./format";
import type { PartnerReport } from "./types";

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const DATE_CLASS =
  "h-9 rounded-lg border border-input bg-background px-2 font-mono text-xs tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

const Money = ({ value, strong = false }: { value: number; strong?: boolean }) => (
  <span dir="ltr" className={`inline-block font-mono tabular-nums ${strong ? "font-semibold text-foreground" : ""}`}>
    {money(value)}
  </span>
);

export function PartnerReportView({ isEn }: { isEn: boolean }) {
  const today = new Date();
  const [from, setFrom] = useState(localDay(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(localDay(today));
  const [report, setReport] = useState<PartnerReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const unit = currencyUnit(isEn);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    getPartnerReport(from, to)
      .then((data) => {
        if (alive) setReport(data);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : isEn ? "Failed to load report" : "تعذر جلب التقرير");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [from, to, isEn]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await downloadPartnerReport(from, to);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `partners_report_${from}_${to}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : isEn ? "Export failed" : "تعذر تصدير التقرير");
    } finally {
      setExporting(false);
    }
  };

  const totals = report?.totals;
  const rows = report?.rows || [];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-t border-border/70 px-3.5 py-2.5 sm:px-4">
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {isEn ? "From" : "من"}
          <input
            type="date"
            dir="ltr"
            value={from}
            max={to}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
            className={DATE_CLASS}
          />
        </label>
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {isEn ? "To" : "إلى"}
          <input
            type="date"
            dir="ltr"
            value={to}
            min={from}
            onChange={(e) => e.target.value && setTo(e.target.value)}
            className={DATE_CLASS}
          />
        </label>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || loading || rows.length === 0}
          className="ms-auto inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-50"
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Excel</span>
        </button>
      </div>

      {error ? <p className="border-t border-border/70 px-4 py-3 text-xs text-destructive">{error}</p> : null}

      {totals ? (
        <div className="border-t border-border/70">
          <EducationStatStrip
            items={[
              {
                key: "collected",
                label: isEn ? "Collected" : "المحصّل",
                value: money(totals.collected),
                unit,
              },
              {
                key: "commission",
                label: isEn ? "Commission" : "العمولة",
                value: money(totals.commission),
                unit,
              },
              {
                key: "paidOut",
                label: isEn ? "Paid out" : "المصروف",
                value: money(totals.paidOut),
                unit,
              },
              {
                key: "newStudents",
                label: isEn ? "New students" : "طلاب جدد",
                value: totals.newStudents,
              },
            ]}
          />
        </div>
      ) : null}

      <div className="border-t border-border/70">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-xs text-muted-foreground">
            {isEn ? "No partners yet" : "لا يوجد شركاء"}
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-xs">
                <thead className="text-[11px] text-muted-foreground">
                  <tr className="border-b border-border/70">
                    <th className="px-4 py-2 text-start font-medium">{isEn ? "Partner" : "الشريك"}</th>
                    <th className="px-3 py-2 text-end font-medium">{isEn ? "Students" : "الطلاب"}</th>
                    <th className="px-3 py-2 text-end font-medium">{isEn ? "New" : "جدد"}</th>
                    <th className="px-3 py-2 text-end font-medium">{isEn ? "Payments" : "دفعات"}</th>
                    <th className="px-3 py-2 text-end font-medium">{isEn ? "Collected" : "المحصّل"}</th>
                    <th className="px-3 py-2 text-end font-medium">{isEn ? "Commission" : "العمولة"}</th>
                    <th className="px-3 py-2 text-end font-medium">{isEn ? "Paid out" : "المصروف"}</th>
                    <th className="px-4 py-2 text-end font-medium">{isEn ? "Due now" : "مستحق الآن"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70 text-muted-foreground">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2.5">
                        <Link
                          to={`/admin/education/partners/${row.id}`}
                          className="font-medium text-foreground hover:underline"
                        >
                          {row.name}
                        </Link>
                        <span className="ms-2 text-[11px]">{kindLabel(row.kind, isEn)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums">{row.students}</td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums">{row.newStudents}</td>
                      <td className="px-3 py-2.5 text-end font-mono tabular-nums">{row.payments}</td>
                      <td className="px-3 py-2.5 text-end">
                        <Money value={row.collected} />
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <Money value={row.commission} strong />
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <Money value={row.paidOut} />
                      </td>
                      <td className={`px-4 py-2.5 text-end ${row.due > 0 ? "text-warning" : ""}`}>
                        <Money value={row.due} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border/70 md:hidden">
              {rows.map((row) => (
                <li key={row.id} className="space-y-1.5 px-3.5 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <Link
                      to={`/admin/education/partners/${row.id}`}
                      className="min-w-0 truncate text-sm font-medium text-foreground"
                    >
                      {row.name}
                    </Link>
                    <span className="shrink-0 text-sm">
                      <Money value={row.commission} strong />
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{kindLabel(row.kind, isEn)}</span>
                    <span>
                      {isEn ? "New" : "جدد"} <span className="font-mono tabular-nums">{row.newStudents}</span>
                    </span>
                    <span>
                      {isEn ? "Collected" : "المحصّل"} <Money value={row.collected} />
                    </span>
                    <span className={row.due > 0 ? "text-warning" : ""}>
                      {isEn ? "Due" : "مستحق"} <Money value={row.due} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
