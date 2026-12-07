import React, { useState } from "react";
import { Loader2, Power, RefreshCw, RotateCw, Search, Webhook } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompanySummary, WebhookConfigRow, WebhookLogRow } from "./types";

interface WebhooksPanelProps {
  companies: CompanySummary[];
  webhooks: WebhookConfigRow[];
  logs: WebhookLogRow[];
  loading: boolean;
  subTab: "configs" | "logs";
  onSubTabChange: (tab: "configs" | "logs") => void;
  companyId: string;
  onCompanyChange: (id: string) => void;
  search: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  logStatusFilter: string;
  onLogStatusFilterChange: (s: string) => void;
  onToggleWebhook: (webhook: WebhookConfigRow) => Promise<void>;
  onResetFailures: (webhook: WebhookConfigRow) => Promise<void>;
  onRetryLog: (log: WebhookLogRow) => Promise<void>;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
};

export const WebhooksPanel: React.FC<WebhooksPanelProps> = ({
  companies,
  webhooks,
  logs,
  loading,
  subTab,
  onSubTabChange,
  companyId,
  onCompanyChange,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  logStatusFilter,
  onLogStatusFilterChange,
  onToggleWebhook,
  onResetFailures,
  onRetryLog,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleToggle = async (w: WebhookConfigRow) => {
    setBusyId(w.id);
    try {
      await onToggleWebhook(w);
    } finally {
      setBusyId(null);
    }
  };

  const handleReset = async (w: WebhookConfigRow) => {
    setBusyId(w.id);
    try {
      await onResetFailures(w);
    } finally {
      setBusyId(null);
    }
  };

  const handleRetry = async (log: WebhookLogRow) => {
    setBusyId(log.id);
    try {
      await onRetryLog(log);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={subTab === "configs" ? "default" : "outline"}
            onClick={() => onSubTabChange("configs")}
            className="gap-1.5"
          >
            <Webhook className="h-3.5 w-3.5" />
            اشتراكات الويب هوك
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subTab === "logs" ? "default" : "outline"}
            onClick={() => onSubTabChange("logs")}
          >
            سجل الإرسالات وإعادة المحاولة
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab === "configs" && (
            <div className="relative">
              <Search className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="بحث بالرابط أو الحدث..."
                className="h-9 w-52 pr-8 text-xs"
              />
            </div>
          )}

          <select
            value={companyId}
            onChange={(e) => onCompanyChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">كل الشركات</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {subTab === "configs" ? (
            <select
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="">كل الحالات</option>
              <option value="ACTIVE">نشط</option>
              <option value="AUTO_DISABLED">متوقف تلقائياً (Circuit Breaker)</option>
              <option value="FAILING">يوجد أخطاء متتالية</option>
              <option value="DISABLED">معطل</option>
            </select>
          ) : (
            <select
              value={logStatusFilter}
              onChange={(e) => onLogStatusFilterChange(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="">كل الحالات</option>
              <option value="DELIVERED">تم التوصيل (DELIVERED)</option>
              <option value="RETRY_SCHEDULED">مجدول للإعادة (RETRY_SCHEDULED)</option>
              <option value="RETRY_PROCESSING">جاري الإعادة (RETRY_PROCESSING)</option>
              <option value="FAILED">فشل نهائي (FAILED)</option>
            </select>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : subTab === "configs" ? (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">الشركة</th>
                <th className="px-3 py-2.5 font-medium">نقطة النهاية (URL)</th>
                <th className="px-3 py-2.5 font-medium">الأحداث</th>
                <th className="px-3 py-2.5 font-medium">النجاح / الأعطال</th>
                <th className="px-3 py-2.5 font-medium">الحالة</th>
                <th className="px-3 py-2.5 font-medium">تحكم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {webhooks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد نقاط ويب هوك مطابقة
                  </td>
                </tr>
              ) : (
                webhooks.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-medium text-foreground">
                      {row.companyName}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{row.name}</div>
                      <div className="max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                        {row.url}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex max-w-[200px] flex-wrap gap-1">
                        {row.events.slice(0, 3).map((ev) => (
                          <span
                            key={ev}
                            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]"
                          >
                            {ev}
                          </span>
                        ))}
                        {row.events.length > 3 && (
                          <span className="text-[10px] text-muted-foreground">
                            +{row.events.length - 3}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <div>
                        ناجح: {row.successCount} · فاشل: {row.failureCount}
                      </div>
                      {row.consecutiveFailures > 0 && (
                        <div className="text-[10px] font-medium text-amber-600">
                          أعطال متتالية: {row.consecutiveFailures}
                        </div>
                      )}
                      {row.lastError && (
                        <div className="max-w-[200px] truncate text-[10px] text-destructive">
                          {row.lastError}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          row.isActive
                            ? "default"
                            : row.autoDisabledReason
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {row.isActive
                          ? "نشط"
                          : row.autoDisabledReason
                            ? "توقف تلقائي"
                            : "معطل"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        {row.consecutiveFailures > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyId === row.id}
                            onClick={() => handleReset(row)}
                            title="تصفير العداد"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant={row.isActive ? "destructive" : "default"}
                          disabled={busyId === row.id}
                          onClick={() => handleToggle(row)}
                          className="gap-1 text-[11px]"
                        >
                          <Power className="h-3.5 w-3.5" />
                          {row.isActive ? "إيقاف" : "إعادة تفعيل"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">الشركة / الويب هوك</th>
                <th className="px-3 py-2.5 font-medium">الحدث والطلب</th>
                <th className="px-3 py-2.5 font-medium">الاستجابة</th>
                <th className="px-3 py-2.5 font-medium">المحاولات / التوقيت</th>
                <th className="px-3 py-2.5 font-medium">الحالة</th>
                <th className="px-3 py-2.5 font-medium">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد سجلات إرسال للويب هوك
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">{log.companyName}</div>
                      <div className="text-[11px] text-muted-foreground">{log.webhookName}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-[11px] text-foreground">{log.event}</div>
                      {log.orderNumber && (
                        <div className="text-[10px] text-muted-foreground">
                          طلب #{log.orderNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      <div>
                        HTTP {log.responseStatus ?? "—"} · {log.durationMs ?? "—"}ms
                      </div>
                      {log.error && (
                        <div className="max-w-xs truncate text-[10px] text-destructive">
                          {log.error}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <div>محاولة #{log.attemptCount}</div>
                      <div className="text-[10px]">{formatDate(log.createdAt)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          log.status === "DELIVERED"
                            ? "default"
                            : log.status === "FAILED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {log.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      {log.status !== "DELIVERED" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === log.id}
                          onClick={() => handleRetry(log)}
                          className="gap-1 text-[11px]"
                        >
                          <RotateCw
                            className={`h-3.5 w-3.5 ${busyId === log.id ? "animate-spin" : ""}`}
                          />
                          إعادة إرسال
                        </Button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
