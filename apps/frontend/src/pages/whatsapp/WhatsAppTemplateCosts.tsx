import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, RefreshCw, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/services/apiClient";
import { cn } from "@/lib/utils";

import { WhatsAppPageShell } from "./components/WhatsAppPageShell";
import { TemplateCostsFilters } from "./template-costs/TemplateCostsFilters";
import { TemplateCostsTable } from "./template-costs/TemplateCostsTable";
import {
  formatCost,
  formatCount,
  type TemplateCostsAccount,
  type TemplateCostsResponse,
} from "./template-costs/display";

const PRESETS = [
  { key: "7", label: "7 أيام", days: 7 },
  { key: "30", label: "30 يوم", days: 30 },
  { key: "90", label: "90 يوم", days: 90 },
] as const;

type PresetKey = (typeof PRESETS)[number]["key"] | "custom";

interface LoadQuery {
  sessionId?: string;
  days?: number;
  startDate?: string;
  endDate?: string;
}

function apiErrorMessage(error: unknown) {
  const candidate = error as { response?: { data?: { error?: string } } };
  return candidate?.response?.data?.error || "تعذر جلب تكلفة القوالب.";
}

const WhatsAppTemplateCosts: React.FC = () => {
  const [accounts, setAccounts] = useState<TemplateCostsAccount[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [limits, setLimits] = useState<{ earliestDate: string; latestDate: string } | null>(null);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [preset, setPreset] = useState<PresetKey>("30");
  const [data, setData] = useState<TemplateCostsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [hideZero, setHideZero] = useState(false);

  const loadCosts = useCallback(async (query: LoadQuery) => {
    const params: { sessionId?: string; days?: number; startDate?: string; endDate?: string } = {};
    if (query.sessionId) params.sessionId = query.sessionId;
    if (query.days) {
      params.days = query.days;
    } else if (query.startDate && query.endDate) {
      params.startDate = query.startDate;
      params.endDate = query.endDate;
    } else {
      setError("اختر تاريخ البداية وتاريخ النهاية.");
      return;
    }

    setError("");
    setLoading(true);
    setData(null);
    try {
      const response = await apiClient.get("/whatsapp-notifications/template-costs", { params });
      const payload = response.data as TemplateCostsResponse;
      setData(payload);
      setAccounts(payload.accounts || []);
      setSelectedSessionId(payload.selectedAccountId || "");
      setStartDate(payload.range.startDate);
      setEndDate(payload.range.endDate);
      setLimits(payload.limits || null);
      setTimezone(payload.timezone || null);
    } catch (requestError) {
      setError(apiErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCosts({ days: 30 });
  }, [loadCosts]);

  const applyPreset = (key: PresetKey, days: number) => {
    setPreset(key);
    void loadCosts({ days, sessionId: selectedSessionId || undefined });
  };

  const submitRange = (event: React.FormEvent) => {
    event.preventDefault();
    if (!startDate || !endDate) {
      setError("اختر تاريخ البداية وتاريخ النهاية.");
      return;
    }
    if (startDate > endDate) {
      setError("تاريخ النهاية يجب أن يكون بعد تاريخ البداية.");
      return;
    }
    setPreset("custom");
    void loadCosts({ startDate, endDate, sessionId: selectedSessionId || undefined });
  };

  const handleAccountChange = (nextSessionId: string) => {
    setSelectedSessionId(nextSessionId);
    if (preset === "custom") {
      if (startDate && endDate) void loadCosts({ sessionId: nextSessionId, startDate, endDate });
      return;
    }
    const currentPreset = PRESETS.find((option) => option.key === preset);
    void loadCosts({ sessionId: nextSessionId, days: currentPreset?.days || 30 });
  };

  const templates = data?.templates || [];
  const currency = data?.currency || "";
  const visibleTemplates = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return templates.filter((row) => {
      if (category !== "ALL" && row.category !== category) return false;
      if (hideZero && row.cost <= 0) return false;
      if (!needle) return true;
      return [row.localName, row.name, row.language]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [templates, search, category, hideZero]);
  const visibleSummary = useMemo(() => ({
    totalCost: visibleTemplates.reduce((sum, row) => sum + row.cost, 0),
    totalDelivered: visibleTemplates.reduce((sum, row) => sum + row.delivered, 0),
    templateCount: visibleTemplates.length,
  }), [visibleTemplates]);
  const filtersActive = Boolean(search.trim()) || category !== "ALL" || hideZero;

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
          className="flex flex-wrap items-end gap-3 px-3 py-3 sm:px-5 sm:py-4"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-end gap-3">
            {accounts.length > 1 ? (
              <label className="flex min-w-[180px] flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                حساب واتساب
                <select
                  aria-label="حساب واتساب"
                  data-testid="template-costs-account"
                  value={selectedSessionId}
                  disabled={loading}
                  onChange={(event) => handleAccountChange(event.target.value)}
                  className="h-9 w-full min-w-[180px] rounded-lg border border-border bg-background px-2.5 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60 sm:text-xs"
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                      {account.phoneNumber && account.phoneNumber !== account.name ? ` — ${account.phoneNumber}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:flex sm:items-end">
              <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                من
                <input
                  type="date"
                  aria-label="تاريخ البداية"
                  data-testid="template-costs-start"
                  dir="ltr"
                  value={startDate}
                  disabled={loading}
                  min={limits?.earliestDate}
                  max={limits?.latestDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setPreset("custom");
                  }}
                  className="h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 font-mono text-base tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60 sm:w-36 sm:text-xs"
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
                  disabled={loading}
                  min={limits?.earliestDate}
                  max={limits?.latestDate}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    setPreset("custom");
                  }}
                  className="h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 font-mono text-base tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60 sm:w-36 sm:text-xs"
                />
              </label>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {PRESETS.map((option) => (
                <Button
                  key={option.key}
                  type="button"
                  size="sm"
                  disabled={loading}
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

        {data?.warnings?.length ? (
          <div className="space-y-1 border-t border-warning/30 bg-warning/10 px-3 py-3 text-xs text-warning sm:px-5">
            {data.warnings.map((warning) => (
              <div key={warning} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        ) : null}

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
                  {formatCost(visibleSummary.totalCost)}
                  {currency ? <span className="ms-1.5 text-xs font-medium text-muted-foreground">{currency}</span> : null}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">الرسائل المسلّمة</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {formatCount(visibleSummary.totalDelivered)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">القوالب</p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {formatCount(visibleSummary.templateCount)}
                </p>
              </div>
            </div>

            {data.reconciliation ? (
              <div
                data-testid="template-costs-reconciliation"
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/70 px-3 py-2 text-[11px] text-muted-foreground sm:px-5"
              >
                <span className="font-medium text-foreground">مطابقة Meta</span>
                <span>
                  فئات القوالب:{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {formatCost(data.reconciliation.pricingTemplateCost)} {currency}
                  </span>
                </span>
                <span>
                  فرق التقريب:{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {data.reconciliation.difference > 0 ? "+" : ""}
                    {formatCost(data.reconciliation.difference)} {currency}
                  </span>
                </span>
                <span>
                  إجمالي حساب الرسائل:{" "}
                  <span className="font-mono tabular-nums text-foreground">
                    {formatCost(data.reconciliation.pricingTotalCost)} {currency}
                  </span>
                </span>
              </div>
            ) : null}

            <TemplateCostsFilters
              search={search}
              onSearchChange={setSearch}
              category={category}
              onCategoryChange={setCategory}
              hideZero={hideZero}
              onHideZeroChange={setHideZero}
              visibleCount={visibleTemplates.length}
              totalCount={templates.length}
              timezone={timezone}
              currency={currency}
              templates={visibleTemplates}
              startDate={data.range.startDate}
              endDate={data.range.endDate}
            />

            <TemplateCostsTable
              templates={visibleTemplates}
              currency={currency}
              emptyMessage={filtersActive ? "لا توجد قوالب مطابقة للفلاتر." : undefined}
            />
          </>
        )}
      </div>
    </WhatsAppPageShell>
  );
};

export default WhatsAppTemplateCosts;
