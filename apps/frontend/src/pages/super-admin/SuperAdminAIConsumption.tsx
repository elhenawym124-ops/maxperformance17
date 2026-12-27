import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../services/apiClient";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { Search, RefreshCw, DollarSign, Activity, Building2, Cpu } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import i18n from "../../i18n";

const PAGE_SIZE = 15;

type CompanyConsumption = {
  id: string;
  name: string;
  totalRequests: number;
  successCount: number;
  failedCount: number;
  totalTokens: number;
  totalCost: number;
  totalLatency: number;
  models: Record<string, number>;
  providers: Record<string, number>;
  lastActivity: string | null;
};

type Summary = {
  totalCost: number;
  totalRequests: number;
  activeCompanies: number;
  failedCount: number;
  errorRate: number;
  periodDays: number;
  /** When costs started to be recorded, if that is inside the period. */
  costSince: string | null;
  unpriced: Array<{ model: string; count: number }>;
};

type Consumption = {
  summary: Summary;
  modelDistribution: Array<{ model: string; count: number; pct: number }>;
  companies: CompanyConsumption[];
};

const EMPTY_SUMMARY: Summary = {
  totalCost: 0, totalRequests: 0, activeCompanies: 0, failedCount: 0, errorRate: 0, periodDays: 30,
  costSince: null, unpriced: [],
};

function CostBar({ cost, max }: { cost: number; max: number }) {
  const pct = max > 0 ? (cost / max) * 100 : 0;
  return (
    <div className="w-full bg-muted/60 rounded-full h-1.5 overflow-hidden" dir="ltr">
      <div className="h-full rounded-full bg-success transition-all" style={{ width: `${Math.min(pct, 100)}%` }} />
    </div>
  );
}

const formatMoney = (n: number) => n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${n.toFixed(2)}`;
const formatNumber = (n: number) => n >= 1000000 ? `${(n / 1000000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString();

function formatTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("ar-EG", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

const SuperAdminAIConsumption: React.FC = () => {
  const [days, setDays] = useState("30");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<"cost" | "requests" | "tokens" | "name">("cost");
  const [page, setPage] = useState(0);

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["super-admin", "ai-consumption", days],
    queryFn: async () => {
      const res = await apiClient.get<Consumption>("/super-admin/ai/company-consumption", { params: { days } });
      return res.data;
    },
    staleTime: 60_000,
  });

  const summary: Summary = data?.summary || { ...EMPTY_SUMMARY, periodDays: Number(days) || 30 };
  const modelDistribution = data?.modelDistribution ?? [];
  const companies = useMemo(() => data?.companies ?? [], [data]);

  const filtered = useMemo(() => {
    if (!searchTerm) return companies;
    const q = searchTerm.toLowerCase();
    return companies.filter((c) => c.name.toLowerCase().includes(q));
  }, [companies, searchTerm]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    switch (sortBy) {
      case "cost": list.sort((a, b) => b.totalCost - a.totalCost); break;
      case "requests": list.sort((a, b) => b.totalRequests - a.totalRequests); break;
      case "tokens": list.sort((a, b) => b.totalTokens - a.totalTokens); break;
      case "name": list.sort((a, b) => a.name.localeCompare(b.name)); break;
    }
    return list;
  }, [filtered, sortBy]);

  const paged = useMemo(() => sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [sorted, page]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const maxCost = sorted.length > 0 ? Math.max(...sorted.map((c) => c.totalCost)) : 0;

  return (
    <div className="w-full h-full min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-6 pb-24 sm:pb-12 space-y-4" dir={i18n.dir()}>
      {/* Linear Control Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-lg border border-border/80 bg-muted/30 flex items-center justify-center text-foreground shrink-0 shadow-2xs">
            <Activity className="size-4.5 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
                استهلاك الشركات من الذكاء الاصطناعي
              </h1>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-primary/10 text-primary border border-primary/20">
                AI Consumption
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              مراقبة وتحليل التكاليف واستخدام نماذج الذكاء الاصطناعي لكل مستأجر
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs self-end sm:self-auto">
          <Select value={days} onValueChange={(v) => { setDays(v); setPage(0); }}>
            <SelectTrigger className="h-8 text-xs font-mono w-28 bg-card border-border/70">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">آخر 7 أيام</SelectItem>
              <SelectItem value="30">آخر 30 يوم</SelectItem>
              <SelectItem value="90">آخر 90 يوم</SelectItem>
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="h-8 gap-1.5 text-xs shadow-2xs">
            <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin text-primary" : ""}`} />
            <span>تحديث</span>
          </Button>
        </div>
      </div>

      {isError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
          <span>تعذر تحميل الاستهلاك</span>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="h-7 text-xs">إعادة المحاولة</Button>
        </div>
      )}

      {/* Telemetry Ribbon */}
      <div className="rounded-xl border border-border/80 bg-card shadow-xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-border/60">
          <div className="p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
              <span className="text-[11px]">التكلفة التقديرية</span>
              <DollarSign className="size-3.5 text-success" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-foreground">{formatMoney(summary.totalCost)}</div>
            <p className="text-[10px] text-muted-foreground">
              {summary.costSince ? `من ${new Date(summary.costSince).toLocaleDateString("ar-EG")}` : `خلال ${days} يوماً`}
            </p>
          </div>
          <div className="p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
              <span className="text-[11px]">إجمالي الاستدعاءات</span>
              <Activity className="size-3.5 text-primary" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-foreground">{formatNumber(summary.totalRequests)}</div>
            <p className="text-[10px] text-muted-foreground font-mono">طلب معالج</p>
          </div>
          <div className="p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
              <span className="text-[11px]">الشركات النشطة</span>
              <Building2 className="size-3.5 text-primary" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-foreground">{summary.activeCompanies}</div>
            <p className="text-[10px] text-muted-foreground font-mono">مؤسسة مستهلكة للخدمة</p>
          </div>
          <div className="p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
              <span className="text-[11px]">نسبة الأخطاء</span>
              <span className="size-1.5 rounded-full bg-warning" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-foreground">{summary.errorRate}%</div>
            <p className="text-[10px] text-muted-foreground font-mono">{summary.failedCount} استدعاء فاشل</p>
          </div>
        </div>
      </div>

      {summary.unpriced.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border/70 bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">مش محسوب في التكلفة</span>
          {summary.unpriced.map((m) => (
            <span key={m.model} className="font-mono tabular-nums" dir="ltr">{m.model} · {formatNumber(m.count)}</span>
          ))}
        </div>
      )}

      {/* Model Distribution */}
      <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-foreground uppercase tracking-wider">
            <Cpu className="size-3.5 text-primary" />
            <span>توزيع الاستهلاك عبر النماذج</span>
          </div>
          <span className="text-[10px] font-mono text-muted-foreground">Model Breakdown</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
          {modelDistribution.map((m) => (
            <div key={m.model} className="p-2.5 rounded-lg bg-muted/20 border border-border/50 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-foreground truncate">{m.model}</span>
                <span className="text-muted-foreground tabular-nums">{m.pct}%</span>
              </div>
              <div className="w-full bg-muted/60 rounded-full h-1 overflow-hidden" dir="ltr">
                <div className="h-full bg-primary rounded-full" style={{ width: `${m.pct}%` }} />
              </div>
              <div className="text-[10px] text-muted-foreground text-left tabular-nums">{formatNumber(m.count)} calls</div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Table Chassis */}
      <div className="rounded-xl border border-border/80 bg-card shadow-xs overflow-hidden">
        <div className="p-3 border-b border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-muted/20">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <Input
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
              placeholder="البحث باسم الشركة..."
              className="h-8 ps-8 text-xs bg-background border-border/70"
            />
          </div>
          <span className="text-[10px] font-mono text-muted-foreground self-end sm:self-auto">
            {sorted.length} شركة مسجلة
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-border/60 bg-muted/20 text-[11px] font-mono font-semibold text-muted-foreground uppercase">
                <th className="px-4 py-3">الشركة</th>
                <th className="px-4 py-3">التكلفة</th>
                <th className="px-4 py-3">الطلبات</th>
                <th className="px-4 py-3">حجم التوكنز</th>
                <th className="px-4 py-3">متوسط الاستجابة</th>
                <th className="px-4 py-3">آخر نشاط</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono">
              {paged.map((c) => (
                <tr key={c.id} className="hover:bg-muted/15 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground text-xs">{c.name}</div>
                    {c.id !== "platform" && <div className="text-[10px] text-muted-foreground font-mono">ID: {c.id}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-foreground tabular-nums text-xs">{formatMoney(c.totalCost)}</span>
                      <div className="w-16 hidden sm:block"><CostBar cost={c.totalCost} max={maxCost} /></div>
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-foreground">
                    <div>{formatNumber(c.totalRequests)}</div>
                    <div className="text-[10px] text-muted-foreground">نجاح: {c.successCount} | فشل: {c.failedCount}</div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{formatNumber(c.totalTokens)}</td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {c.totalRequests > 0 ? `${Math.round(c.totalLatency / c.totalRequests)}ms` : "—"}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-muted-foreground whitespace-nowrap tabular-nums">{formatTime(c.lastActivity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="p-3 border-t border-border/60 bg-muted/10 flex items-center justify-between text-xs font-mono">
            <span className="text-muted-foreground">صفحة {page + 1} من {totalPages}</span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="h-7 text-xs font-mono">
                السابق
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)} className="h-7 text-xs font-mono">
                التالي
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperAdminAIConsumption;
