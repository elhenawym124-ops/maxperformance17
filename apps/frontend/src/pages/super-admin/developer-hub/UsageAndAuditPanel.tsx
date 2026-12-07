import React, { useState } from "react";
import { Activity, Download, History, Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiUsageRow, CompanySummary, CredentialAuditRow } from "./types";

interface UsageAndAuditPanelProps {
  companies: CompanySummary[];
  usageLogs: ApiUsageRow[];
  auditLogs: CredentialAuditRow[];
  loading: boolean;
  kind: "usage" | "audit";
  onKindChange: (kind: "usage" | "audit") => void;
  companyId: string;
  onCompanyChange: (id: string) => void;
  sourceFilter: string;
  onSourceFilterChange: (s: string) => void;
  statusGroup: string;
  onStatusGroupChange: (g: string) => void;
  search: string;
  onSearchChange: (q: string) => void;
  onExportCsv: () => Promise<void>;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
};

export const UsageAndAuditPanel: React.FC<UsageAndAuditPanelProps> = ({
  companies,
  usageLogs,
  auditLogs,
  loading,
  kind,
  onKindChange,
  companyId,
  onCompanyChange,
  sourceFilter,
  onSourceFilterChange,
  statusGroup,
  onStatusGroupChange,
  search,
  onSearchChange,
  onExportCsv,
}) => {
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      await onExportCsv();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={kind === "usage" ? "default" : "outline"}
            onClick={() => onKindChange("usage")}
            className="gap-1.5"
          >
            <Activity className="h-3.5 w-3.5" />
            سجل طلبات API / MCP
          </Button>
          <Button
            type="button"
            size="sm"
            variant={kind === "audit" ? "default" : "outline"}
            onClick={() => onKindChange("audit")}
            className="gap-1.5"
          >
            <History className="h-3.5 w-3.5" />
            سجل تدقيق المفاتيح (Security Audit)
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={
                kind === "usage" ? "بحث بالمسار أو الأداة أو IP..." : "بحث بالمنفذ أو اسم المفتاح..."
              }
              className="h-9 w-52 pr-8 text-xs"
            />
          </div>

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

          {kind === "usage" && (
            <>
              <select
                value={sourceFilter}
                onChange={(e) => onSourceFilterChange(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
              >
                <option value="">API + MCP</option>
                <option value="API">REST API</option>
                <option value="MCP">MCP</option>
              </select>

              <select
                value={statusGroup}
                onChange={(e) => onStatusGroupChange(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
              >
                <option value="">كل الأكواد</option>
                <option value="2xx">2xx نجاح</option>
                <option value="4xx">4xx أخطاء عميل</option>
                <option value="5xx">5xx أخطاء خادم</option>
              </select>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={handleExport}
            className="gap-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            تصدير CSV
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : kind === "usage" ? (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">الشركة / المفتاح</th>
                <th className="px-3 py-2.5 font-medium">المصدر</th>
                <th className="px-3 py-2.5 font-medium">الطلب / الأداة</th>
                <th className="px-3 py-2.5 font-medium">الحالة والسرعة</th>
                <th className="px-3 py-2.5 font-medium">IP والتوقيت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {usageLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد طلبات مسجلة حالياً
                  </td>
                </tr>
              ) : (
                usageLogs.map((row) => {
                  const isError = Number(row.statusCode || 200) >= 400;
                  return (
                    <tr key={row.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-foreground">{row.companyName}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {row.credentialName} {row.maskedKey ? `(${row.maskedKey})` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline">{row.source}</Badge>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        {row.source === "MCP"
                          ? `tool:${row.tool || "—"}`
                          : `${row.method || "GET"} ${row.path || "/"}`}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant={isError ? "destructive" : "default"}>
                          {row.statusCode ?? 200}
                        </Badge>
                        {row.durationMs != null && (
                          <span className="mr-2 font-mono text-[11px] text-muted-foreground">
                            {row.durationMs}ms
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        <div className="font-mono text-[10px]">{row.ip || "—"}</div>
                        <div className="text-[10px]">{formatDate(row.createdAt)}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">الشركة</th>
                <th className="px-3 py-2.5 font-medium">المفتاح</th>
                <th className="px-3 py-2.5 font-medium">الإجراء</th>
                <th className="px-3 py-2.5 font-medium">المنفذ</th>
                <th className="px-3 py-2.5 font-medium">التوقيت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد أحداث تدقيق مسجلة
                  </td>
                </tr>
              ) : (
                auditLogs.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-medium text-foreground">{row.companyName}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{row.keyName || "—"}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">
                        {row.maskedKey || "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          row.action === "DISABLED" || row.action === "DELETED"
                            ? "destructive"
                            : "secondary"
                        }
                      >
                        {row.action}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <div>{row.actorEmail || "System"}</div>
                      <div className="text-[10px]">{row.actorRole || "—"}</div>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {formatDate(row.createdAt)}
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
