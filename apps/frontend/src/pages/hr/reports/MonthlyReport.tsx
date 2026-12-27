import React, { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../../components/ui/card";
import { Label } from "../../../components/ui/label";
import { Progress } from "../../../components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import api from "../../../services/api";
import { downloadCsv, reportYears } from "./reportUtils";

const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

export type CsvRows = Array<Array<string | number>>;

export const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);

export const percentOf = (part: number, whole: number) =>
  whole > 0 ? (part / whole) * 100 : 0;

/** The month lives in the URL, so it stays put when moving between reports. */
function useReportMonth() {
  const [params, setParams] = useSearchParams();
  const now = new Date();
  const years = reportYears();
  const month = Number(params.get("month"));
  const year = Number(params.get("year"));
  return {
    month: month >= 1 && month <= 12 ? month : now.getMonth() + 1,
    year: years.includes(year) ? year : now.getFullYear(),
    years,
    set: (key: "month" | "year", value: string) =>
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set(key, value);
          return next;
        },
        { replace: true },
      ),
  };
}

interface MonthlyReportProps<T> {
  /** Last part of /hr/reports/<name>; also names the exported file. */
  name: string;
  emptyText: string;
  isEmpty: (report: T) => boolean;
  toCsv: (report: T) => CsvRows;
  children: (report: T) => React.ReactNode;
}

export function MonthlyReport<T>({
  name,
  emptyText,
  isEmpty,
  toCsv,
  children,
}: MonthlyReportProps<T>) {
  const { month, year, years, set } = useReportMonth();
  const [report, setReport] = useState<T | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((n) => n + 1), []);

  useEffect(() => {
    let current = true; // an older month must not overwrite the one picked after it
    setState("loading");
    api
      .get<{ report?: T }>(`/hr/reports/${name}?month=${month}&year=${year}`)
      .then((response) => {
        if (!current) return;
        setReport(response.data?.report || null);
        setState(response.data?.report ? "ready" : "failed");
      })
      .catch((error) => {
        if (!current) return;
        console.error("Error fetching report:", error);
        setReport(null);
        setState("failed");
      });
    return () => {
      current = false;
    };
  }, [name, month, year, reload]);

  const shown = state === "ready" && report && !isEmpty(report) ? report : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-2 gap-3 items-end sm:flex sm:flex-wrap">
            <div className="space-y-2">
              <Label>الشهر</Label>
              <Select value={String(month)} onValueChange={(v) => v && set("month", v)}>
                <SelectTrigger className="w-full min-w-0 sm:w-[130px]" aria-label="الشهر">
                  <SelectValue>{MONTHS[month - 1]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {MONTHS.map((label, index) => (
                    <SelectItem key={label} value={String(index + 1)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>السنة</Label>
              <Select value={String(year)} onValueChange={(v) => v && set("year", v)}>
                <SelectTrigger className="w-full min-w-0 sm:w-[110px]" aria-label="السنة">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2 flex gap-2">
              <Button variant="outline" onClick={refresh} disabled={state === "loading"}>
                <RefreshCw className="h-4 w-4" />
                تحديث
              </Button>
              <Button
                variant="outline"
                disabled={!shown}
                onClick={() =>
                  shown && downloadCsv(`${name}-${year}-${month}.csv`, toCsv(shown))
                }
              >
                <Download className="h-4 w-4" />
                تصدير
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {state === "loading" && (
        <div className="flex items-center justify-center h-64" role="status" aria-label="جاري التحميل">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      )}
      {state === "failed" && (
        <Notice>
          <p role="alert">تعذر تحميل التقرير</p>
          <Button variant="outline" onClick={refresh}>
            إعادة المحاولة
          </Button>
        </Notice>
      )}
      {state === "ready" && !shown && <Notice>{emptyText}</Notice>}
      {shown && children(shown)}
    </div>
  );
}

const Notice: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Card>
    <CardContent className="flex flex-col items-center gap-3 p-10 text-center text-muted-foreground">
      {children}
    </CardContent>
  </Card>
);

const TONES = {
  plain: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  primary: "text-primary",
};

export const StatGrid: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{children}</div>
);

export const Stat: React.FC<{
  label: string;
  value: React.ReactNode;
  tone?: keyof typeof TONES;
  note?: React.ReactNode;
}> = ({ label, value, tone = "plain", note }) => (
  <Card>
    <CardContent className="p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-lg sm:text-xl font-bold tabular-nums [overflow-wrap:anywhere] ${TONES[tone]}`}>
        {value}
      </p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </CardContent>
  </Card>
);

export const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <Card>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
    </CardHeader>
    <CardContent className="divide-y divide-border/70">{children}</CardContent>
  </Card>
);

/** One line of a section: a name, its figures and, when it is a share of something, a bar. */
export const Row: React.FC<{
  name: React.ReactNode;
  detail?: React.ReactNode;
  value: React.ReactNode;
  percent?: number;
}> = ({ name, detail, value, percent }) => (
  <div className="py-3 first:pt-0 last:pb-0 space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        <span className="font-medium">{name}</span>
        {/* the space keeps Arabic letters from joining across the two */}
        {detail && <span className="ms-1 text-sm text-muted-foreground"> {detail}</span>}
      </div>
      <div className="text-sm text-muted-foreground tabular-nums">{value}</div>
    </div>
    {percent !== undefined && <Progress value={percent} className="h-2" />}
  </div>
);
