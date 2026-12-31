import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { ExternalLink, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { fetchTeamOrgMap } from "./teamRoomApi";
import type { TeamOrgNode } from "./types";

const ROLE_LABELS_AR: Record<string, string> = {
  CEO: "المدير التنفيذي",
  MANAGER: "مدير",
  SUPER_ORCHESTRATOR: "المنسّق العام",
  STORE_MANAGER: "مدير المتجر",
  STORE_DESIGNER: "مصمم المتجر",
  EXECUTIVE_ASSISTANT: "مساعد تنفيذي",
  GROWTH_DIRECTOR: "مدير النمو والولاء",
  MEDIA_BUYER: "خبير إعلانات",
  MARKETING: "التسويق",
  SALES: "المبيعات",
  SALES_REP: "مندوب مبيعات",
  SUPPORT: "خدمة العملاء",
  CUSTOMER_SUPPORT: "خدمة العملاء",
  WHATSAPP_SUPPORT: "دعم واتساب",
  FACEBOOK_SUPPORT: "دعم فيسبوك",
  VOICE_ORDER_CONFIRMATION: "تأكيد الطلبات الهاتفي",
  ORDER_CONFIRMATION: "تأكيد الطلبات",
  INVENTORY: "المخزون",
  PRICING: "التسعير والعروض",
  SHIPPING: "الشحن واللوجستيات",
  FINANCE: "المالية والحسابات",
  ACCOUNTING: "المحاسبة",
  PROCUREMENT: "المشتريات",
  HR: "الموارد البشرية",
  HR_ASSISTANT: "مساعد موارد بشرية",
  OPERATIONS: "التشغيل",
  PRODUCT_CREATOR: "إدارة المنتجات",
  CONTENT_ANALYST: "محلل المحتوى",
  COMPETITOR: "محلل المنافسين",
  COURSE_COACH: "كوتش الأكاديمية",
  AESTHETIC: "استشاري تجميل",
  RETENTION: "الاحتفاظ والولاء",
  ANALYTICS: "التحليلات",
  DENTAL_LAB: "معمل الأسنان",
  CLINIC: "العيادة",
  HOTEL: "الفندق",
  REALESTATE: "العقارات",
  CUSTOM: "وكيل مخصص",
  GENERAL: "وكيل عام",
};

const STATUS_LABELS_AR: Record<string, { label: string; tone: string }> = {
  ACTIVE: { label: "نشط", tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  PAUSED: { label: "متوقف مؤقتًا", tone: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  INACTIVE: { label: "غير نشط", tone: "border-muted-foreground/30 bg-muted text-muted-foreground" },
  ARCHIVED: { label: "مؤرشف", tone: "border-muted-foreground/30 bg-muted text-muted-foreground" },
};

const formatRoleAr = (role: string) => {
  const key = String(role || "").trim().toUpperCase();
  return ROLE_LABELS_AR[key] || role || "وكيل";
};

const formatStatusAr = (status: string) => {
  const key = String(status || "ACTIVE").trim().toUpperCase();
  return STATUS_LABELS_AR[key] || { label: status || "نشط", tone: "" };
};

const roleToneClass = (role: string) => {
  const r = String(role || "").toUpperCase();
  if (r === "CEO" || r === "MANAGER" || r === "STORE_MANAGER") return "border-primary/50 bg-primary/5";
  if (r === "MARKETING" || r === "MEDIA_BUYER") return "border-pink-500/40 bg-pink-500/5";
  if (r === "SALES" || r === "SALES_REP") return "border-emerald-500/40 bg-emerald-500/5";
  if (r === "SUPPORT" || r === "CUSTOMER_SUPPORT") return "border-amber-500/40 bg-amber-500/5";
  if (r === "INVENTORY" || r === "PRICING" || r === "PRODUCT_CREATOR") return "border-cyan-500/40 bg-cyan-500/5";
  return "border-border bg-card";
};

function AgentOrgCard({ node, fluid = false }: { node: TeamOrgNode; fluid?: boolean }) {
  const statusInfo = formatStatusAr(node.status);
  return (
    <div
      className={`flex min-h-[124px] flex-col justify-between rounded-xl border p-4 text-center transition-colors hover:border-primary/60 ${
        fluid ? "w-full" : "w-[230px]"
      } ${roleToneClass(node.role)}`}
    >
      <div className="space-y-2">
        <div className="flex items-center justify-center gap-2">
          <Users className="size-4 shrink-0 text-primary" />
          <span className="truncate text-sm font-bold text-foreground" title={node.name}>
            {node.name}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <Badge variant={node.role === "CEO" ? "default" : "outline"} className="max-w-full truncate text-[11px]">
            {formatRoleAr(node.role)}
          </Badge>
          <Badge variant="outline" className={`shrink-0 text-[11px] ${statusInfo.tone}`}>
            {statusInfo.label}
          </Badge>
        </div>
        {node.departmentName && (
          <p className="truncate text-xs text-muted-foreground">
            {node.departmentIcon || ""} {node.departmentName}
          </p>
        )}
      </div>
      <div className="pt-2">
        <RouterLink
          to={`/admin/agent-profiles?agent=${encodeURIComponent(node.id)}`}
          className="inline-flex h-7 items-center justify-center rounded-md px-2 text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          <ExternalLink className="me-1 size-3" />
          فتح ملف الوكيل
        </RouterLink>
      </div>
    </div>
  );
}

function TreeBranch({ node, depth }: { node: TeamOrgNode; depth: number }) {
  const children = node.children || [];
  return (
    <div className="relative px-3 text-center">
      <AgentOrgCard node={node} />

      {children.length > 0 && (
        <>
          <div className="mx-auto h-6 w-0.5 bg-border" />
          <div className="relative flex items-start justify-center pt-6">
            {children.map((child, idx) => (
              <div key={child.id} className="relative">
                {children.length > 1 && (
                  <>
                    {idx > 0 && (
                      <div className="absolute top-[-24px] end-1/2 start-0 h-0.5 bg-border" />
                    )}
                    {idx < children.length - 1 && (
                      <div className="absolute top-[-24px] start-1/2 end-0 h-0.5 bg-border" />
                    )}
                  </>
                )}
                <div className="absolute left-1/2 top-[-24px] h-6 w-0.5 -translate-x-1/2 bg-border" />
                <TreeBranch node={child} depth={depth + 1} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export const TeamOrgMapPanel: React.FC<{ companyIdOverride?: string | null }> = ({ companyIdOverride = null }) => {
  const [tree, setTree] = useState<TeamOrgNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTree(await fetchTeamOrgMap(companyIdOverride));
    } catch (err: any) {
      setError(err?.message || "تعذر تحميل خريطة الفريق");
    } finally {
      setLoading(false);
    }
  }, [companyIdOverride]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasHierarchy = useMemo(
    () => tree.some((node) => Array.isArray(node.children) && node.children.length > 0),
    [tree],
  );

  return (
    <div className="flex-1 overflow-auto p-4 md:p-6 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">الهيكل التنظيمي لفريق الوكلاء</h2>
          <p className="text-xs text-muted-foreground">
            عرض التسلسل الإداري وتوزيع الوكلاء على أقسام الشركة
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()} className="gap-1.5">
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>تحديث</span>
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-border bg-card/50 p-4 md:p-6">
        {loading ? (
          <div className="grid min-h-[320px] place-items-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : tree.length === 0 ? (
          <div className="grid min-h-[320px] place-items-center text-center text-sm text-muted-foreground">
            لا يوجد وكلاء مسجلون في الهيكل التنظيمي بعد.
          </div>
        ) : hasHierarchy ? (
          <div className="flex flex-wrap items-start justify-center gap-6 overflow-x-auto pb-2">
            {tree.map((node) => (
              <TreeBranch key={node.id} node={node} depth={0} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {tree.map((node) => (
              <AgentOrgCard key={node.id} node={node} fluid />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
