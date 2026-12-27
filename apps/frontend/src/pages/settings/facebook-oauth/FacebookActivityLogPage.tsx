import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeftRight,
  ArrowRight,
  History,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
} from "lucide-react";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../../components/ui/table";
import { apiClient } from "../../../services/apiClient";
import { useAuth } from "../../../hooks/useAuthSimple";
import { cn } from "../../../lib/utils";

type Scope = "all" | "page" | "ads" | "pixel";

interface AccountSnapshot {
  facebookUserId?: string | null;
  facebookUserName?: string | null;
  facebookUserEmail?: string | null;
}

interface AuditEntry {
  id: string;
  action: string;
  description: string;
  targetType?: string | null;
  targetId?: string | null;
  targetName?: string | null;
  severity?: string | null;
  isSuccess?: boolean;
  errorMessage?: string | null;
  createdAt: string;
  user?: { id: string | null; name?: string | null; email?: string | null; role?: string | null } | null;
  metadata?: {
    scope?: string;
    actorName?: string | null;
    actorEmail?: string | null;
    actorType?: string | null;
    previousAccount?: AccountSnapshot | null;
    newAccount?: AccountSnapshot | null;
  } | null;
}

const PAGE_SIZE = 25;

const ACTION_LABELS: Record<string, { ar: string; en: string }> = {
  FACEBOOK_ACCOUNT_CONNECTED: { ar: "ربط حساب", en: "Account connected" },
  FACEBOOK_ACCOUNT_SWITCHED: { ar: "تبديل حساب", en: "Account switched" },
  FACEBOOK_PRIMARY_ACCOUNT_SWITCHED: { ar: "تغيير الحساب الأساسي", en: "Primary account changed" },
  FACEBOOK_ACCOUNT_DISCONNECTED: { ar: "فصل حساب", en: "Account disconnected" },
  FACEBOOK_ACCOUNT_DELETED: { ar: "حذف حساب", en: "Account deleted" },
  FACEBOOK_PAGES_DISCONNECTED: { ar: "فصل صفحات", en: "Pages disconnected" },
  FACEBOOK_PAGES_DELETED: { ar: "حذف صفحات", en: "Pages deleted" },
  FACEBOOK_PAGES_RECONNECTED: { ar: "إعادة ربط صفحات", en: "Pages reconnected" },
  FACEBOOK_PAGE_FORCE_DISCONNECTED: { ar: "فك ربط قسري", en: "Page force-disconnected" },
  FACEBOOK_ADS_ACCOUNT_CONNECTED: { ar: "ربط حساب إعلانات", en: "Ads account connected" },
  FACEBOOK_ADS_ACCOUNT_SWITCHED: { ar: "تبديل حساب إعلانات", en: "Ads account switched" },
  FACEBOOK_ADS_PRIMARY_SOURCE_SWITCHED: { ar: "تعيين مصدر إعلانات أساسي", en: "Ads source set primary" },
  FACEBOOK_ADS_SOURCE_DISCONNECTED: { ar: "فصل مصدر إعلانات", en: "Ads source disconnected" },
  FACEBOOK_ADS_ACCOUNT_HIDDEN: { ar: "إخفاء حساب إعلاني", en: "Ad account hidden" },
  FACEBOOK_ADS_ACCOUNT_SHOWN: { ar: "إظهار حساب إعلاني", en: "Ad account shown" },
  FACEBOOK_ADS_ACTIVE_ACCOUNT_CHANGED: { ar: "تغيير الحساب الإعلاني النشط", en: "Active ad account changed" },
  FACEBOOK_PIXEL_CONNECTED: { ar: "ربط بيكسل", en: "Pixel connected" },
  FACEBOOK_PIXEL_UPDATED: { ar: "تحديث بيكسل", en: "Pixel updated" },
};

const SCOPE_TABS: Array<{ id: Scope; ar: string; en: string }> = [
  { id: "all", ar: "الكل", en: "All" },
  { id: "page", ar: "الصفحات", en: "Pages" },
  { id: "ads", ar: "الإعلانات", en: "Ads" },
  { id: "pixel", ar: "البيكسل", en: "Pixel" },
];

const SEVERITY_OPTIONS = [
  { value: "HIGH", ar: "عالي", en: "High" },
  { value: "MEDIUM", ar: "متوسط", en: "Medium" },
  { value: "LOW", ar: "منخفض", en: "Low" },
];

export const FacebookActivityLogPage: React.FC = () => {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isEn = String(i18n.language || "").startsWith("en");

  const companyId = user?.companyId || "";
  const accountId = searchParams.get("accountId") || "";

  const [scope, setScope] = useState<Scope>((searchParams.get("scope") as Scope) || "all");
  const [severity, setSeverity] = useState(searchParams.get("severity") || "ALL");
  const [action, setAction] = useState(searchParams.get("action") || "ALL");
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [startDate, setStartDate] = useState(searchParams.get("startDate") || "");
  const [endDate, setEndDate] = useState(searchParams.get("endDate") || "");
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState(search);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(search), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    if (!companyId) return;
    try {
      setLoading(true);
      setError(null);
      const params: Record<string, string | number> = {
        companyId,
        scope,
        limit: PAGE_SIZE,
        page,
      };
      if (severity !== "ALL") params["severity"] = severity;
      if (action !== "ALL") params["action"] = action;
      if (searchTerm.trim()) params["search"] = searchTerm.trim();
      if (startDate) params["startDate"] = startDate;
      if (endDate) params["endDate"] = endDate;
      if (accountId) params["accountId"] = accountId;

      const { data } = await apiClient.get<{
        success?: boolean;
        message?: string;
        logs?: AuditEntry[];
        total?: number;
      }>("facebook-oauth/audit-logs", { params });
      if (!data?.success) throw new Error(data?.message || (isEn ? "Failed to load log" : "تعذر تحميل السجل"));
      setLogs(Array.isArray(data.logs) ? data.logs : []);
      setTotal(Number(data.total) || 0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      setLogs([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [companyId, scope, severity, action, searchTerm, startDate, endDate, accountId, page, isEn]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [scope, severity, action, searchTerm, startDate, endDate, accountId]);

  const actionOptions = useMemo(() => Object.keys(ACTION_LABELS), []);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const formatDate = (value: string) => {
    try {
      return new Intl.DateTimeFormat(isEn ? "en-US" : "ar-EG", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value));
    } catch {
      return value;
    }
  };

  const accountLabel = (snapshot?: AccountSnapshot | null) =>
    snapshot?.facebookUserName || snapshot?.facebookUserId || "";

  const setScopeAndUrl = (next: Scope) => {
    setScope(next);
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("scope");
    else params.set("scope", next);
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="space-y-3" dir={isEn ? "ltr" : "rtl"}>
      <div className="flex flex-col gap-2 border-b border-border/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <History className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-semibold text-foreground">
              {isEn ? "Facebook account activity log" : "سجل أحداث حساب فيسبوك"}
            </h1>
            <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
              {total}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {accountId && (
            <span className="rounded-md border border-border/70 bg-muted/40 px-2 py-1 font-mono text-[11px] text-muted-foreground">
              {isEn ? "Account" : "الحساب"}: {accountId.slice(0, 10)}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {isEn ? "Refresh" : "تحديث"}
          </Button>
          <Link
            to="/settings/facebook-oauth"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 gap-1.5 text-xs")}
          >
            <ArrowRight className="h-3.5 w-3.5" />
            {isEn ? "Back to Facebook" : "رجوع لإعدادات فيسبوك"}
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3">
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {SCOPE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScopeAndUrl(tab.id)}
              className={`h-7 shrink-0 rounded-md px-2.5 text-xs font-medium transition-colors ${
                scope === tab.id
                  ? "bg-primary text-white"
                  : "border border-border/70 bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {isEn ? tab.en : tab.ar}
            </button>
          ))}
        </div>

        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={isEn ? "Search user, account or action..." : "بحث بالمستخدم أو الحساب أو الحدث..."}
            className="h-8 ps-8 text-xs"
          />
        </div>

        <Select value={action} onValueChange={(value) => setAction(value ?? "ALL")}>
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue placeholder={isEn ? "Action" : "نوع الحدث"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{isEn ? "All events" : "كل الأحداث"}</SelectItem>
            {actionOptions.map((key) => (
              <SelectItem key={key} value={key}>
                {isEn ? ACTION_LABELS[key]?.en ?? key : ACTION_LABELS[key]?.ar ?? key}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={severity} onValueChange={(value) => setSeverity(value ?? "ALL")}>
          <SelectTrigger className="h-8 w-28 text-xs">
            <SelectValue placeholder={isEn ? "Severity" : "الأهمية"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">{isEn ? "All" : "الكل"}</SelectItem>
            {SEVERITY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {isEn ? option.en : option.ar}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          type="date"
          value={startDate}
          onChange={(event) => setStartDate(event.target.value)}
          className="h-8 w-36 text-xs"
          aria-label={isEn ? "From date" : "من تاريخ"}
        />
        <Input
          type="date"
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
          className="h-8 w-36 text-xs"
          aria-label={isEn ? "To date" : "إلى تاريخ"}
        />
      </div>

      <div className="rounded-lg border border-border/70 bg-card">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            {isEn ? "Loading events..." : "جاري تحميل الأحداث..."}
          </div>
        ) : error ? (
          <div className="flex items-center justify-center gap-2 px-4 py-14 text-xs text-destructive">
            <ShieldAlert className="h-4 w-4" />
            {error}
          </div>
        ) : logs.length === 0 ? (
          <div className="py-16 text-center text-xs text-muted-foreground">
            {isEn ? "No events recorded for this filter." : "لا توجد أحداث مسجّلة بهذا الفلتر."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-[11px]">{isEn ? "Date" : "التاريخ"}</TableHead>
                  <TableHead className="text-[11px]">{isEn ? "User" : "المستخدم"}</TableHead>
                  <TableHead className="text-[11px]">{isEn ? "Event" : "الحدث"}</TableHead>
                  <TableHead className="text-[11px]">{isEn ? "Account / Target" : "الحساب / الهدف"}</TableHead>
                  <TableHead className="text-[11px]">{isEn ? "Details" : "التفاصيل"}</TableHead>
                  <TableHead className="text-[11px]">{isEn ? "Scope" : "النطاق"}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((entry) => {
                  const actorName =
                    entry.user?.name ||
                    entry.metadata?.actorName ||
                    entry.user?.email ||
                    entry.metadata?.actorEmail ||
                    (isEn ? "Unknown user" : "مستخدم غير محدد");
                  const actorEmail = entry.user?.email || entry.metadata?.actorEmail;
                  const isSystem = entry.metadata?.actorType === "SYSTEM" || !entry.user?.id;
                  const prevAccount = entry.metadata?.previousAccount;
                  const nextAccount = entry.metadata?.newAccount;
                  const label = ACTION_LABELS[entry.action];

                  return (
                    <TableRow key={entry.id} className="align-top">
                      <TableCell className="whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground">
                        {formatDate(entry.createdAt)}
                      </TableCell>
                      <TableCell className="min-w-[140px]">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <User className="h-3 w-3 text-primary" />
                          {isSystem ? (isEn ? "System" : "النظام") : actorName}
                        </div>
                        {!isSystem && actorEmail && actorEmail !== actorName && (
                          <div className="font-mono text-[11px] text-muted-foreground">{actorEmail}</div>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            entry.severity === "HIGH" || entry.severity === "CRITICAL"
                              ? "border border-warning/30 bg-warning/10 text-warning"
                              : "border border-primary/20 bg-primary/10 text-primary"
                          }`}
                        >
                          {label ? (isEn ? label.en : label.ar) : entry.action}                        </span>
                      </TableCell>
                      <TableCell className="min-w-[150px] text-xs text-foreground">
                        {entry.targetName || entry.targetId || "…"}
                        <div className="font-mono text-[10px] text-muted-foreground">{entry.targetType}</div>
                      </TableCell>
                      <TableCell className="min-w-[260px] space-y-1">
                        <p className="text-xs leading-relaxed text-foreground">{entry.description}</p>
                        {prevAccount && nextAccount && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span>{accountLabel(prevAccount)}</span>
                            <ArrowLeftRight className="h-3 w-3" />
                            <span className="font-semibold text-foreground">{accountLabel(nextAccount)}</span>
                          </div>
                        )}
                        {entry.errorMessage && (
                          <p className="font-mono text-[10px] text-destructive">{entry.errorMessage}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-[11px] text-muted-foreground">
                        {entry.metadata?.scope || "…"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-2">
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {isEn ? `Page ${page} of ${totalPages}` : `صفحة ${page} من ${totalPages}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              {isEn ? "Previous" : "السابق"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              {isEn ? "Next" : "التالي"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FacebookActivityLogPage;
