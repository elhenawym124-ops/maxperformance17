import React, { useState } from "react";
import { Check, Copy, Loader2, Plus, Power, RotateCw, Search, Sliders } from "lucide-react";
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
import {
  CompanySummary,
  CreateMerchantCredentialInput,
  MerchantCredentialRow,
  UserApiKeyRow,
} from "./types";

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
  onCreateCredential: (input: CreateMerchantCredentialInput) => Promise<{ key: string } | null>;
  onRotateCredential: (row: MerchantCredentialRow, graceHours: number) => Promise<{ key: string } | null>;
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
  onCreateCredential,
  onRotateCredential,
  onToggleCredential,
  onUpdateRateLimit,
  onToggleUserKey,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rateTarget, setRateTarget] = useState<MerchantCredentialRow | null>(null);
  const [rateValue, setRateValue] = useState("60");
  const [createOpen, setCreateOpen] = useState(false);
  const [newCompanyId, setNewCompanyId] = useState("");
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"API" | "MCP">("API");
  const [newEnv, setNewEnv] = useState<"LIVE" | "TEST">("LIVE");
  const [newRateLimit, setNewRateLimit] = useState("60");
  const [newExpiresDays, setNewExpiresDays] = useState("");
  const [creating, setCreating] = useState(false);
  const [rotateTarget, setRotateTarget] = useState<MerchantCredentialRow | null>(null);
  const [rotateGraceHours, setRotateGraceHours] = useState("24");
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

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

  const handleCreate = async () => {
    const cid = newCompanyId || companyId || companies[0]?.id || "";
    if (!cid || !newName.trim()) return;
    setCreating(true);
    try {
      const res = await onCreateCredential({
        companyId: cid,
        name: newName.trim(),
        credentialType: newType,
        environment: newType === "MCP" ? "LIVE" : newEnv,
        rateLimitPerMin: Math.min(Math.max(parseInt(newRateLimit, 10) || 60, 10), 600),
        expiresInDays: newExpiresDays ? parseInt(newExpiresDays, 10) : undefined,
      });
      setCreateOpen(false);
      setNewName("");
      setNewExpiresDays("");
      if (res?.key) {
        setRevealedKey(res.key);
        setCopied(false);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmRotate = async () => {
    if (!rotateTarget) return;
    setBusyId(rotateTarget.id);
    try {
      const grace = Math.min(Math.max(parseInt(rotateGraceHours, 10) || 0, 0), 168);
      const res = await onRotateCredential(rotateTarget, grace);
      setRotateTarget(null);
      if (res?.key) {
        setRevealedKey(res.key);
        setCopied(false);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyRevealed = async () => {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
      setCopied(true);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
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

          {subTab === "merchant" && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setNewCompanyId(companyId || companies[0]?.id || "");
                setCreateOpen(true);
              }}
              className="gap-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              إنشاء مفتاح لشركة
            </Button>
          )}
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
                          variant="outline"
                          disabled={busyId === row.id}
                          onClick={() => {
                            setRotateTarget(row);
                            setRotateGraceHours("24");
                          }}
                          title="تدوير المفتاح"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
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

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>إنشاء مفتاح API / MCP طارئ لشركة</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="text-muted-foreground">الشركة</label>
              <select
                value={newCompanyId}
                onChange={(e) => setNewCompanyId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-muted-foreground">اسم المفتاح</label>
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثال: Support Emergency Key"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-muted-foreground">النوع</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value === "MCP" ? "MCP" : "API")}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="API">REST API</option>
                  <option value="MCP">MCP</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-muted-foreground">البيئة</label>
                <select
                  value={newType === "MCP" ? "LIVE" : newEnv}
                  disabled={newType === "MCP"}
                  onChange={(e) => setNewEnv(e.target.value === "TEST" ? "TEST" : "LIVE")}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="LIVE">LIVE</option>
                  <option value="TEST">TEST (Sandbox)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-muted-foreground">الحد / دقيقة</label>
                <Input
                  type="number"
                  min={10}
                  max={600}
                  value={newRateLimit}
                  onChange={(e) => setNewRateLimit(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-muted-foreground">الصلاحية بالأيام (اختياري)</label>
                <Input
                  type="number"
                  min={1}
                  placeholder="غير محدد"
                  value={newExpiresDays}
                  onChange={(e) => setNewExpiresDays(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleCreate}
              disabled={creating || !newName.trim() || !(newCompanyId || companies[0]?.id)}
            >
              إنشاء المفتاح
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rotateTarget)} onOpenChange={(open) => !open && setRotateTarget(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تدوير المفتاح — {rotateTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2 text-xs">
            <p className="text-muted-foreground">
              اختر مهلة الانتقال بالساعات لإبقاء المفتاح القديم فعالاً (0 = إبطال فوري، 24 = مهلة يوم واحد).
            </p>
            <Input
              type="number"
              min={0}
              max={168}
              value={rotateGraceHours}
              onChange={(e) => setRotateGraceHours(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRotateTarget(null)}>
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleConfirmRotate}
              disabled={busyId === rotateTarget?.id}
            >
              تدوير الآن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(revealedKey)} onOpenChange={(open) => !open && setRevealedKey(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تم إصدار المفتاح — انسخه الآن</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-amber-600 dark:text-amber-400">
              يُعرض هذا المفتاح مرة واحدة فقط ولن يتمكن النظام من إظهاره مجدداً.
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 p-2.5">
              <code className="flex-1 select-all break-all font-mono text-xs text-foreground">
                {revealedKey}
              </code>
              <Button type="button" size="sm" variant="outline" onClick={handleCopyRevealed}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setRevealedKey(null)}>
              تم النسخ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
