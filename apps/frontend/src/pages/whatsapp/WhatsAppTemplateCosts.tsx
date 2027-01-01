import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, RefreshCw, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/services/apiClient";
import { cn } from "@/lib/utils";

import { WhatsAppPageShell } from "./components/WhatsAppPageShell";
import {
  TemplateCostsTable,
  formatCost,
  formatCount,
  type TemplateCostRow,
} from "./template-costs/TemplateCostsTable";

interface TemplateCostsResponse {
  success: boolean;
  range: { startDate: string; endDate: string; days: number };
  currency: string | null;
  summary: {
    totalCost: number;
    totalDelivered: number;
    totalSent: number;
    templateCount: number;
  };
  templates: TemplateCostRow[];
}

const PRESETS = [
  { key: "7", label: "7 أيام", days: 7 },
  { key: "30", label: "30 يوم", days: 30 },
  { key: "90", label: "90 يوم", days: 90 },
] as const;

type PresetKey = (typeof PRESETS)[number]["key"] | "custom";

function toIsoLocal(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rangeForDays(days: number) {
  const end = new Date();
  end.setHours(12, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return { start: toIsoLocal(start), end: toIsoLocal(end) };
}

function inclusiveDays(start: string, end: string) {
  const startTime = Date.parse(`${start}T00:00:00.000Z`);
  const endTime = Date.parse(`${end}T00:00:00.000Z`);
  return Math.floor((endTime - startTime) / 86400000) + 1;
}

function apiErrorMessage(error: unknown) {
  const candidate = error as { response?: { data?: { error?: string } } };
  return candidate?.response?.data?.error || "تعذر جلب تكلفة القوالب.";
}

const WhatsAppTemplateCosts: React.FC = () => {
  const initialRange = useMemo(() => rangeForDays(30), []);
  const [today] = useState(() => toIsoLocal(new Date()));
  const [earliest] = useState(() => rangeForDays(90).start);
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [preset, setPreset] = useState<PresetKey>("30");
  const [data, setData] = useState<TemplateCostsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadCosts = useCallback(
    async (start: string, end: string) => {
      if (!start || !end) {
        setError("اختر تاريخ البداية وتاريخ النهاية.");
        return;
      }
      if (start > end) {
        setError("تاريخ النهاية يجب أن يكون بعد تاريخ البداية.");
        return;
      }
      if (end > today) {
        setError("لا يمكن اختيار تاريخ في المستقبل.");
        return;
      }
      if (start < earliest || inclusiveDays(start, end) > 90) {
        setError("Meta متاحة لآخر 90 يومًا فقط.");
        return;
      }

      setError("");
      setLoading(true);
      setData(null);
      try {
        const response = await apiClient.get("/whatsapp-notifications/template-costs", {
          params: { startDate: start, endDate: end },
        });
        setData(response.data as TemplateCostsResponse);
      } catch (requestError) {
        setError(apiErrorMessage(requestError));
      } finally {
        setLoading(false);
      }
    },
    [earliest, today],
  );

  useEffect(() => {
    void loadCosts(initialRange.start, initialRange.end);
  }, [initialRange, loadCosts]);

  const applyPreset = (key: PresetKey, days: number) => {
    const next = rangeForDays(days);
    setStartDate(next.start);
    setEndDate(next.end);
    setPreset(key);
    void loadCosts(next.start, next.end);
  };

  const submitRange = (event: React.FormEvent) => {
    event.preventDefault();
    void loadCosts(startDate, endDate);
  };

  const currency = data?.currency || "";
  const templates = data?.templates || [];

  return (
    <WhatsAppPageShell
      title="تكاليف القوالب"
      description="تكلفة كل قالب Meta خلال الفترة المحددة."
      icon={Wallet}
      eyebrow="WhatsApp Analytics"
    >
      <div
        data-testid="template-costs-page"
        className="overflow-hidden rounded-xl border border-border/70 bg-[color:var(--color-card)] shadow-soft"
      >
        <form
          onSubmit={submitRange}
          className="flex flex-col gap-3 px-3 py-3 sm:px-5 sm:py-4 lg:flex-row lg:items-end lg:justify-between"
        >
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:gap-3">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end">
              <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                من
                <input
                  type="date"
                  aria-label="تاريخ البداية"
                  data-testid="template-costs-start"
                  dir="ltr"
                  value={startDate}
                  min={earliest}
                  max={today}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setPreset("custom");
                  }}
                  className="h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 font-mono text-base tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:w-36 sm:text-xs"
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                إلى
                <input
                  type="date"
                  aria-label="تاريخ النهاية"
                  data-testid="template-costs-end"
                  dir="ltr"
                  value={endDate}
                  min={earliest}
                  max={today}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    setPreset("custom");
                  }}
                  className="h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 font-mono text-base tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:w-36 sm:text-xs"
                />
              </label>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {PRESETS.map((option) => (
                <Button
                  key={option.key}
                  type="button"
                  size="sm"
                  variant={preset === option.key ? "default" : "outline"}
                  className="h-9 shrink-0 rounded-lg px-3 text-xs"
                  onClick={() => applyPreset(option.key, option.days)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={loading}
            data-testid="template-costs-apply"
            className="h-9 shrink-0 gap-1.5 rounded-lg px-4 text-xs"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            عرض
          </Button>
        </form>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 border-t border-destructive/30 bg-destructive/10 px-3 py-3 text-xs text-destructive sm:px-5"
          >
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && (
          <div
            data-testid="template-costs-loading"
            role="status"
            aria-label="جارٍ تحميل تكاليف القوالب"
            className="space-y-2 border-t border-border/70 px-3 py-4 sm:px-5"
          >
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        )}

        {!loading && data && (
          <>
            <div
              data-testid="template-costs-summary"
              className="grid grid-cols-2 gap-4 border-t border-border/70 px-3 py-4 sm:flex sm:items-end sm:gap-8 sm:px-5"
            >
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[11px] font-medium text-muted-foreground">إجمالي التكلفة</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground" data-testid="template-costs-total">
                  {formatCost(data.summary.totalCost)}
                  {currency ? <span className="ms-1.5 text-xs font-medium text-muted-foreground">{currency}</span> : null}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">الرسائل المسلّمة</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {formatCount(data.summary.totalDelivered)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">القوالب</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {formatCount(data.summary.templateCount)}
                </p>
              </div>
            </div>

            <TemplateCostsTable templates={templates} currency={currency} />
          </>
        )}
      </div>
    </WhatsAppPageShell>
  );
};

export default WhatsAppTemplateCosts;
