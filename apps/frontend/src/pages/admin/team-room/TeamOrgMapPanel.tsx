import React, { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { ExternalLink, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { fetchTeamOrgMap } from "./teamRoomApi";
import type { TeamOrgNode } from "./types";

const roleToneClass = (role: string) => {
  const r = String(role || "").toUpperCase();
  if (r === "CEO" || r === "MANAGER") return "border-primary/60 bg-primary/5";
  if (r === "MARKETING" || r === "MEDIA_BUYER") return "border-pink-500/40 bg-pink-500/5";
  if (r === "SALES") return "border-emerald-500/40 bg-emerald-500/5";
  if (r === "SUPPORT") return "border-amber-500/40 bg-amber-500/5";
  if (r === "INVENTORY" || r === "PRICING") return "border-cyan-500/40 bg-cyan-500/5";
  return "border-border bg-card";
};

function TreeBranch({ node, depth }: { node: TeamOrgNode; depth: number }) {
  const children = node.children || [];
  return (
    <div className="relative px-3 text-center">
      <div
        className={`min-h-[120px] w-[230px] rounded-xl border p-4 transition-transform hover:scale-[1.01] ${roleToneClass(node.role)}`}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2">
            <Users className="size-4 text-primary shrink-0" />
            <span className="truncate text-sm font-bold text-foreground">{node.name}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1">
            <Badge variant={node.role === "CEO" ? "default" : "outline"} className="text-[11px]">
              {node.role}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              {node.status}
            </Badge>
          </div>
          {node.departmentName && (
            <p className="truncate text-xs text-muted-foreground">
              {node.departmentIcon || ""} {node.departmentName}
            </p>
          )}
          <RouterLink
            to={`/admin/agent-profiles?agent=${encodeURIComponent(node.id)}`}
            className="inline-flex h-7 items-center justify-center rounded-md px-2 text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            <ExternalLink className="me-1 size-3" />
            فتح ملف الوكيل
          </RouterLink>
        </div>
      </div>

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

export const TeamOrgMapPanel: React.FC = () => {
  const [tree, setTree] = useState<TeamOrgNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTree(await fetchTeamOrgMap());
    } catch (err: any) {
      setError(err?.message || "تعذر تحميل خريطة الفريق");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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

      <div className="min-h-[460px] overflow-auto rounded-xl border border-border bg-card/50 p-6">
        {loading ? (
          <div className="grid min-h-[360px] place-items-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : tree.length === 0 ? (
          <div className="grid min-h-[360px] place-items-center text-center text-sm text-muted-foreground">
            لا يوجد وكلاء مسجلون في الهيكل التنظيمي بعد.
          </div>
        ) : (
          <div className="flex min-w-[720px] items-start justify-center gap-4">
            {tree.map((node) => (
              <TreeBranch key={node.id} node={node} depth={0} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
