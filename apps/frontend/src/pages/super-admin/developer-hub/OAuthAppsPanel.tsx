import React, { useState } from "react";
import { Blocks, Loader2, Power, Search, ShieldCheck, Trash2, Users } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { AdminAppPayoutRow, OAuthAppRow, OAuthInstallationRow } from "./types";

interface OAuthAppsPanelProps {
  apps: OAuthAppRow[];
  appPayouts?: AdminAppPayoutRow[];
  loading: boolean;
  search: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  reviewStatusFilter: string;
  onReviewStatusFilterChange: (r: string) => void;
  onToggleApp: (app: OAuthAppRow, revokeInstallations?: boolean) => Promise<void>;
  onReviewApp: (app: OAuthAppRow, decision: "APPROVED" | "REJECTED", reviewNotes?: string) => Promise<void>;
  onDecidePayout?: (payout: AdminAppPayoutRow, decision: "APPROVE" | "MARK_PAID" | "REJECT") => Promise<void>;
  onLoadInstallations: (appId: string) => Promise<OAuthInstallationRow[]>;
  onRevokeInstallation: (installationId: string) => Promise<void>;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
};

export const OAuthAppsPanel: React.FC<OAuthAppsPanelProps> = ({
  apps,
  appPayouts = [],
  loading,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  reviewStatusFilter,
  onReviewStatusFilterChange,
  onToggleApp,
  onReviewApp,
  onDecidePayout,
  onLoadInstallations,
  onRevokeInstallation,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inspectApp, setInspectApp] = useState<OAuthAppRow | null>(null);
  const [installations, setInstallations] = useState<OAuthInstallationRow[]>([]);
  const [instLoading, setInstLoading] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<OAuthAppRow | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");

  const openInstallations = async (app: OAuthAppRow) => {
    setInspectApp(app);
    setInstLoading(true);
    try {
      const list = await onLoadInstallations(app.id);
      setInstallations(list);
    } finally {
      setInstLoading(false);
    }
  };

  const handleToggle = async (app: OAuthAppRow) => {
    setBusyId(app.id);
    try {
      await onToggleApp(app, false);
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeInst = async (instId: string) => {
    setBusyId(instId);
    try {
      await onRevokeInstallation(instId);
      setInstallations((prev) =>
        prev.map((row) =>
          row.id === instId
            ? { ...row, isActive: false, revokedAt: new Date().toISOString() }
            : row,
        ),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitDecision = async (decision: "APPROVED" | "REJECTED") => {
    if (!reviewTarget) return;
    setBusyId(reviewTarget.id);
    try {
      await onReviewApp(reviewTarget, decision, reviewNotes.trim() || undefined);
      setReviewTarget(null);
      setReviewNotes("");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Blocks className="h-4 w-4 text-primary" />
          <span>تطبيقات OAuth 2.0 المسجلة على المنصة</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="بحث باسم التطبيق أو Client ID..."
              className="h-9 w-56 pr-8 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">كل الحالات</option>
            <option value="ACTIVE">نشط</option>
            <option value="DISABLED">موقوف</option>
          </select>
          <select
            value={reviewStatusFilter}
            onChange={(e) => onReviewStatusFilterChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">كل حالات النشر</option>
            <option value="IN_REVIEW">قيد المراجعة (IN_REVIEW)</option>
            <option value="APPROVED">معتمد بالمتجر (APPROVED)</option>
            <option value="REJECTED">مرفوض (REJECTED)</option>
            <option value="PRIVATE">خاص (PRIVATE)</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">التطبيق</th>
                <th className="px-3 py-2.5 font-medium">المالك / الشركة</th>
                <th className="px-3 py-2.5 font-medium">Client ID</th>
                <th className="px-3 py-2.5 font-medium">التنصيبات و PKCE</th>
                <th className="px-3 py-2.5 font-medium">الصلاحيات</th>
                <th className="px-3 py-2.5 font-medium">الحالة</th>
                <th className="px-3 py-2.5 font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {apps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد تطبيقات OAuth مسجلة مطابقة
                  </td>
                </tr>
              ) : (
                apps.map((app) => (
                  <tr key={app.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{app.name}</div>
                      {app.description && (
                        <div className="max-w-xs truncate text-[11px] text-muted-foreground">
                          {app.description}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-foreground">{app.ownerCompanyName}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-[11px]">{app.clientId}</div>
                      <div className="font-mono text-[10px] text-muted-foreground">
                        {app.maskedSecret}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">
                          نشط: {app.installationsActive} / {app.installationsTotal}
                        </Badge>
                        {app.installationsPkce > 0 && (
                          <Badge variant="secondary" className="gap-1">
                            <ShieldCheck className="h-3 w-3" />
                            PKCE ({app.installationsPkce})
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex max-w-[200px] flex-wrap gap-1">
                        {app.scopes.slice(0, 3).map((s) => (
                          <span
                            key={s}
                            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]"
                          >
                            {s}
                          </span>
                        ))}
                        {app.scopes.length > 3 && (
                          <span className="text-[10px] text-muted-foreground">
                            +{app.scopes.length - 3}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant={app.isActive ? "default" : "destructive"}>
                          {app.isActive ? "نشط" : "موقوف"}
                        </Badge>
                        <Badge
                          variant={
                            app.reviewStatus === "IN_REVIEW"
                              ? "secondary"
                              : app.reviewStatus === "REJECTED"
                                ? "destructive"
                                : "outline"
                          }
                          className="text-[10px]"
                        >
                          {app.reviewStatus === "IN_REVIEW"
                            ? "قيد المراجعة"
                            : app.reviewStatus === "APPROVED"
                              ? "منشور عام"
                              : app.reviewStatus === "REJECTED"
                                ? "مرفوض"
                                : "خاص"}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {!app.pricingModel || app.pricingModel === "FREE" || !app.price
                            ? "مجاني"
                            : `${app.price} ${app.currency || "EGP"}${app.pricingModel === "MONTHLY" ? "/شهر" : ""}`}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewTarget(app);
                            setReviewNotes(app.reviewNotes || "");
                          }}
                          className="gap-1 text-[11px]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          مراجعة
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openInstallations(app)}
                          className="gap-1 text-[11px]"
                        >
                          <Users className="h-3.5 w-3.5" />
                          التنصيبات
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={app.isActive ? "destructive" : "default"}
                          disabled={busyId === app.id}
                          onClick={() => handleToggle(app)}
                          className="gap-1 text-[11px]"
                        >
                          <Power className="h-3.5 w-3.5" />
                          {app.isActive ? "تعليق" : "تفعيل"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {appPayouts.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-xs font-semibold text-foreground">
            طلبات سحب أرباح مطوري تطبيقات OAuth ({appPayouts.length})
          </div>
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">الشركة</th>
                <th className="px-3 py-2 font-medium">المبلغ</th>
                <th className="px-3 py-2 font-medium">الوسيلة والحساب</th>
                <th className="px-3 py-2 font-medium">الحالة</th>
                <th className="px-3 py-2 font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {appPayouts.map((po) => (
                <tr key={po.id}>
                  <td className="px-3 py-2 font-mono text-[11px]">{po.developerCompanyId}</td>
                  <td className="px-3 py-2 font-semibold tabular-nums">
                    {po.amount} {po.currency}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {po.method} · {po.accountHolder} ({po.accountNumber})
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={po.status === "PAID" ? "default" : po.status === "REJECTED" ? "destructive" : "secondary"}>
                      {po.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2">
                    {onDecidePayout && (po.status === "PENDING" || po.status === "APPROVED") && (
                      <div className="flex flex-wrap gap-1.5">
                        {po.status === "PENDING" && (
                          <Button type="button" size="sm" variant="outline" onClick={() => void onDecidePayout(po, "APPROVE")} className="h-7 text-[11px]">
                            اعتماد
                          </Button>
                        )}
                        <Button type="button" size="sm" onClick={() => void onDecidePayout(po, "MARK_PAID")} className="h-7 text-[11px]">
                          تم التحويل
                        </Button>
                        <Button type="button" size="sm" variant="destructive" onClick={() => void onDecidePayout(po, "REJECT")} className="h-7 text-[11px]">
                          رفض
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={Boolean(inspectApp)}
        onOpenChange={(open) => !open && setInspectApp(null)}
      >
        <DialogContent dir="rtl" className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              الشركات المنصّبة للتطبيق: {inspectApp?.name}
            </DialogTitle>
          </DialogHeader>
          {instLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : installations.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              لا توجد أي تنصيبات مسجلة لهذا التطبيق حتى الآن
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">الشركة</th>
                    <th className="px-3 py-2 font-medium">التوكن / PKCE</th>
                    <th className="px-3 py-2 font-medium">تاريخ التنصيب</th>
                    <th className="px-3 py-2 font-medium">الحالة</th>
                    <th className="px-3 py-2 font-medium">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {installations.map((inst) => (
                    <tr key={inst.id}>
                      <td className="px-3 py-2 font-medium text-foreground">
                        {inst.companyName}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-mono text-[11px]">{inst.maskedToken}</div>
                        {inst.usedPkce && (
                          <Badge variant="secondary" className="mt-0.5 text-[10px]">
                            PKCE
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {formatDate(inst.createdAt)}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant={inst.isActive ? "default" : "destructive"}>
                          {inst.isActive ? "نشط" : "ملغي"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        {inst.isActive ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={busyId === inst.id}
                            onClick={() => handleRevokeInst(inst.id)}
                            className="gap-1 text-[11px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            سحب الصلاحية
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {formatDate(inst.revokedAt)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => !open && setReviewTarget(null)}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>مراجعة نشر تطبيق OAuth — {reviewTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-muted-foreground">
              اعتماد التطبيق يتيح ظهوره في دليل التطبيقات العام للتجار؛ وعند الرفض يجب إدخال السبب ليظهر للمطور.
            </p>
            <Textarea
              rows={3}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="ملاحظات المراجعة أو سبب الرفض..."
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="destructive"
              disabled={busyId === reviewTarget?.id || !reviewNotes.trim()}
              onClick={() => void handleSubmitDecision("REJECTED")}
            >
              رفض الطلب
            </Button>
            <Button
              type="button"
              disabled={busyId === reviewTarget?.id}
              onClick={() => void handleSubmitDecision("APPROVED")}
            >
              اعتماد ونشر
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
