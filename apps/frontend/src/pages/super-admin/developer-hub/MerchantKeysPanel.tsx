import React, { useState } from "react";
import { Loader2, Power, Search, Sliders } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CompanySummary, MerchantCredentialRow, UserApiKeyRow } from "./types";

interface MerchantKeysPanelProps {
  companies: CompanySummary[];
  credentials: MerchantCredentialRow[];
  userKeys: UserApiKeyRow[];
  loading: boolean;
  subTab: "merchant" | "employee";
  onSubTabChange: (tab: "merchant" | "employee") => void;
  companyId: string;
  onCompanyChange: (id: string) => void;
  search: string;
  onSearchChange: (q: string) => void;
  typeFilter: string;
  onTypeFilterChange: (t: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  onToggleCredential: (row: MerchantCredentialRow) => Promise<void>;
  onUpdateRateLimit: (row: MerchantCredentialRow, rateLimitPerMin: number) => Promise<void>;
  onToggleUserKey: (row: UserApiKeyRow) => Promise<void>;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ar-EG", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
};

export const MerchantKeysPanel: React.FC<MerchantKeysPanelProps> = ({
  companies,
  credentials,
  userKeys,
  loading,
  subTab,
  onSubTabChange,
  companyId,
  onCompanyChange,
  search,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  statusFilter,
  onStatusFilterChange,
  onToggleCredential,
  onUpdateRateLimit,
  onToggleUserKey,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rateTarget, setRateTarget] = useState<MerchantCredentialRow | null>(null);
  const [rateValue, setRateValue] = useState("60");

  const handleToggleMerchant = async (row: MerchantCredentialRow) => {
    setBusyId(row.id);
    try {
      await onToggleCredential(row);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleUser = async (row: UserApiKeyRow) => {
    setBusyId(row.id);
    try {
      await onToggleUserKey(row);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveRate = async () => {
    if (!rateTarget) return;
    const num = parseInt(rateValue, 10);
    if (!Number.isFinite(num)) return;
    setBusyId(rateTarget.id);
    try {
      await onUpdateRateLimit(rateTarget, Math.min(Math.max(num, 10), 600));
      setRateTarget(null);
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
            variant={subTab === "merchant" ? "default" : "outline"}
            onClick={() => onSubTabChange("merchant")}
          >
            مفاتيح التجار (API / MCP)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={subTab === "employee" ? "default" : "outline"}
            onClick={() => onSubTabChange("employee")}
          >
            مفاتيح الموظفين (mxp_usr)
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="بحث بالاسم أو البادئة..."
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

          {subTab === "merchant" && (
            <select
              value={typeFilter}
              onChange={(e) => onTypeFilterChange(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="">كل الأنواع</option>
              <option value="API">REST API</option>
              <option value="MCP">MCP</option>
            </select>
          )}

          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">كل الحالات</option>
            <option value="ACTIVE">نشط</option>
            <option value="DISABLED">موقوف</option>
            {subTab === "merchant" && <option value="EXPIRED">منتهي</option>}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : subTab === "merchant" ? (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">الشركة</th>
                <th className="px-3 py-2.5 font-medium">المفتاح</th>
                <th className="px-3 py-2.5 font-medium">النوع / البيئة</th>
                <th className="px-3 py-2.5 font-medium">الصلاحيات</th>
                <th className="px-3 py-2.5 font-medium">الحد / دقيقة</th>
                <th className="px-3 py-2.5 font-medium">الاستخدام</th>
                <th className="px-3 py-2.5 font-medium">الحالة</th>
                <th className="px-3 py-2.5 font-medium">تحكم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {credentials.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد مفاتيح مطابقة للفلاتر الحالية
                  </td>
                </tr>
              ) : (
                credentials.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-medium text-foreground">
                      <div>{row.companyName}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">
                        {row.companyId.slice(0, 12)}…
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{row.name}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {row.maskedKey}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1">
                        <Badge variant="outline">{row.credentialType}</Badge>
                        <Badge
                          variant={row.environment === "TEST" ? "secondary" : "default"}
                        >
                          {row.environment}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex max-w-[220px] flex-wrap gap-1">
                        {row.scopes.slice(0, 3).map((s) => (
                          <span
                            key={s}
                            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]"
                          >
                            {s}
                          </span>
                        ))}
                        {row.scopes.length > 3 && (
                          <span className="text-[10px] text-muted-foreground">
                            +{row.scopes.length - 3}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      {row.rateLimitPerMin}/min
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <div>{row.usageCount.toLocaleString("en-US")} طلب</div>
                      <div className="text-[10px]">آخر ظهور: {formatDate(row.lastUsedAt)}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        variant={
                          row.status === "ACTIVE"
                            ? "default"
                            : row.status === "DISABLED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {row.status === "ACTIVE"
                          ? "نشط"
                          : row.status === "DISABLED"
                            ? "موقوف"
                            : "منتهي"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === row.id}
                          onClick={() => {
                            setRateTarget(row);
                            setRateValue(String(row.rateLimitPerMin));
                          }}
                          title="تعديل الحد بالدقيقة"
                        >
                          <Sliders className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={row.isActive ? "destructive" : "default"}
                          disabled={busyId === row.id}
                          onClick={() => handleToggleMerchant(row)}
                          className="gap-1 text-[11px]"
                        >
                          <Power className="h-3.5 w-3.5" />
                          {row.isActive ? "إيقاف" : "تفعيل"}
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
                <th className="px-3 py-2.5 font-medium">الشركة / الموظف</th>
                <th className="px-3 py-2.5 font-medium">المفتاح</th>
                <th className="px-3 py-2.5 font-medium">الوضع</th>
                <th className="px-3 py-2.5 font-medium">الطلبات / آخر IP</th>
                <th className="px-3 py-2.5 font-medium">الحالة</th>
                <th className="px-3 py-2.5 font-medium">تحكم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {userKeys.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد مفاتيح موظفين مطابقة
                  </td>
                </tr>
              ) : (
                userKeys.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">{row.companyName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {row.userName} {row.userEmail ? `(${row.userEmail})` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{row.name}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {row.maskedKey}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline">{row.permissionMode}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <div>{row.requestCount} طلب</div>
                      <div className="font-mono text-[10px]">
                        {row.lastUsedIp || "—"} · {formatDate(row.lastUsedAt)}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant={row.status === "ACTIVE" ? "default" : "destructive"}>
                        {row.status === "ACTIVE" ? "نشط" : "موقوف"}
                      </Badge>
                      {row.revokedReason && (
                        <div className="mt-0.5 text-[10px] text-destructive">
                          {row.revokedReason}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={row.isActive ? "destructive" : "default"}
                        disabled={busyId === row.id}
                        onClick={() => handleToggleUser(row)}
                        className="gap-1 text-[11px]"
                      >
                        <Power className="h-3.5 w-3.5" />
                        {row.isActive ? "إيقاف" : "تفعيل"}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={Boolean(rateTarget)} onOpenChange={(open) => !open && setRateTarget(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تعديل حد الطلبات في الدقيقة — {rateTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <label className="text-xs text-muted-foreground">
              الحد الأقصى للطلبات / دقيقة (10 إلى 600)
            </label>
            <Input
              type="number"
              min={10}
              max={600}
              value={rateValue}
              onChange={(e) => setRateValue(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRateTarget(null)}>
              إلغاء
            </Button>
            <Button type="button" onClick={handleSaveRate} disabled={busyId === rateTarget?.id}>
              حفظ الحد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
