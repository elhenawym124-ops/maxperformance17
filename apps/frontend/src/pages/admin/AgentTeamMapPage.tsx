import React, { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { GitBranch, Users, ExternalLink, RefreshCw, Send, Loader2, CheckCircle2 } from "lucide-react";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { AdminPageHeader } from "@/components/Admin";

interface AgentNode {
  id: string;
  name: string;
  role: string;
  status: string;
  model?: string | null;
  templateSlug?: string | null;
  departmentName?: string | null;
  departmentIcon?: string | null;
  managerType?: string | null;
  children?: AgentNode[];
}

const apiRequest = async <T,>(path: string): Promise<T> => {
  const response = await fetch(buildApiUrl(path), {
    headers: tokenManager.createAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || data.message || `Request failed: ${response.status}`);
  }
  return data as T;
};

const roleTone = (role: string) => {
  if (role === "CEO") return { border: "#2563eb", bg: "#eff6ff" };
  if (role === "MARKETING") return { border: "#db2777", bg: "#fdf2f8" };
  if (role === "SALES") return { border: "#16a34a", bg: "#f0fdf4" };
  if (role === "SUPPORT") return { border: "#f59e0b", bg: "#fffbeb" };
  if (role === "INVENTORY" || role === "PRICING") return { border: "#0891b2", bg: "#ecfeff" };
  return { border: "#64748b", bg: "#f8fafc" };
};

export default function AgentTeamMapPage() {
  const { t } = useTranslation();
  const [tree, setTree] = useState<AgentNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teamGoal, setTeamGoal] = useState("");
  const [teamRunning, setTeamRunning] = useState(false);
  const [teamPlan, setTeamPlan] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [teamResults, setTeamResults] = useState<Array<{ agentId: string; agentName: string; summary: string }>>([]);

  const runTeamGoal = async () => {
    const goal = teamGoal.trim();
    if (!goal || teamRunning) return;
    setTeamRunning(true);
    setTeamPlan([]);
    setTeamResults([]);
    try {
      const response = await fetch(buildApiUrl("agent/agents/orchestrate/stream"), {
        method: "POST",
        headers: { ...tokenManager.createAuthHeaders(), "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ goal }),
      });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let idx = buf.indexOf("\n\n");
        while (idx !== -1) {
          const raw = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const dataLine = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
          if (dataLine) {
            try {
              const evt = JSON.parse(dataLine);
              if (evt.type === "plan_updated" && Array.isArray(evt.plan)) setTeamPlan(evt.plan);
              if (evt.type === "agent_step_result") {
                setTeamResults((prev) => [...prev.filter((r) => r.agentId !== evt.agentId), evt]);
              }
            } catch {}
          }
          idx = buf.indexOf("\n\n");
        }
      }
    } catch (err: any) {
      setError(err?.message || "تعذر تشغيل غرفة الفريق");
    } finally {
      setTeamRunning(false);
    }
  };

  const loadTree = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await apiRequest("agent-manager/me");
      const data = await apiRequest<{ success: true; tree: AgentNode[] }>("agent/team-map");
      setTree(data.tree || []);
    } catch (err: any) {
      setError(err.message || t("agentTeamMap.loadError"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTree();
  }, [loadTree]);

  return (
    <div
      className="min-h-[calc(100dvh-64px)] bg-background p-4 md:p-6"
      dir="rtl"
    >
      <AdminPageHeader
        title={t("agentTeamMap.title")}
        subtitle={t("agentTeamMap.subtitle")}
        icon={<GitBranch className="size-7" />}
        actions={<>
          <Button variant="outline" asChild className="backdrop-blur-sm"><RouterLink to="/admin/ai-agents"><ExternalLink className="me-1 size-4" />{t("agentTeamMap.manageFiles")}</RouterLink></Button>
          <Button variant="ghost" size="icon" onClick={loadTree} className="backdrop-blur-sm">{loading ? <LoadingSpinner size="sm" /> : <RefreshCw className="size-5" />}</Button>
        </>}
      />

      <section className="mb-5 rounded-xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Users className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">غرفة الفريق (المنسّق الجماعي — A2A)</h2>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={teamGoal}
            disabled={teamRunning}
            onChange={(e) => setTeamGoal(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void runTeamGoal()}
            placeholder="اكتب هدفًا تجاريًا مركّبًا ليتعاون عليه فريق الوكلاء (مخزون + تسويق + شحن)…"
            className="h-9 flex-1 rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground focus:outline-none"
          />
          <Button size="sm" disabled={teamRunning || !teamGoal.trim()} onClick={() => void runTeamGoal()} className="gap-1.5">
            {teamRunning ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            <span>{teamRunning ? "الفريق يعمل…" : "توجيه الفريق"}</span>
          </Button>
        </div>
        {teamPlan.length > 0 && (
          <ul className="flex flex-wrap gap-2 pt-1">
            {teamPlan.map((step) => (
              <li key={step.id} className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2.5 py-1 text-[11px]">
                {step.status === "done" ? <CheckCircle2 className="size-3 text-primary" /> : step.status === "running" ? <Loader2 className="size-3 animate-spin text-primary" /> : null}
                <span>{step.title}</span>
              </li>
            ))}
          </ul>
        )}
        {teamResults.length > 0 && (
          <div className="grid gap-2.5 pt-1 md:grid-cols-2">
            {teamResults.map((r) => (
              <div key={r.agentId} className="rounded-lg border border-border/70 bg-background p-3 text-xs space-y-1">
                <p className="font-semibold text-foreground">{r.agentName}</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{r.summary}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div
          className="mb-4 rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive backdrop-blur-sm"
          role="alert"
        >
          <div className="flex items-center justify-between">
            <span>{error}</span>
            <Button variant="ghost" size="icon-xs" onClick={() => setError(null)}>
              <ExternalLink className="size-3" />
            </Button>
          </div>
        </div>
      )}

      <div
        className="min-h-[560px] overflow-auto rounded-xl border bg-card/60 p-4 backdrop-blur-xl md:p-8"
      >
        {loading ? (
          <div className="grid min-h-[420px] place-items-center">
            <LoadingSpinner size="lg" />
          </div>
        ) : tree.length === 0 ? (
          <div className="grid min-h-[420px] place-items-center text-center">
            <p className="text-muted-foreground">{t("agentTeamMap.emptyState")}</p>
          </div>
        ) : (
          <div className="flex min-w-[980px] items-start justify-center gap-0">
            {tree.map((node) => (
              <TreeBranch key={node.id} node={node} depth={0} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TreeBranch({ node, depth }: { node: AgentNode; depth: number }) {
  const children = node.children || [];
  return (
    <div className="relative px-3 text-center">
      <AgentCard node={node} depth={depth} />
      {children.length > 0 && (
        <>
          <div className="mx-auto h-7 w-0.5 bg-gradient-to-b from-border/60 to-border/20" />
          <div className="relative flex items-start justify-center pt-3">
            <div
              className="absolute top-0 h-0.5 bg-gradient-to-r from-border/20 via-border/60 to-border/20"
              style={{
                left: children.length === 1 ? "50%" : 24,
                right: children.length === 1 ? "50%" : 24,
              }}
            />
            {children.map((child) => (
              <div key={child.id} className="relative">
                <div className="absolute left-1/2 top-[-24px] h-6 w-0.5 bg-gradient-to-b from-border/60 to-border/20" />
                <TreeBranch node={child} depth={depth + 1} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function AgentCard({ node, depth }: { node: AgentNode; depth: number }) {
  const { t } = useTranslation();
  const tone = roleTone(node.role);
  const { derivedTheme } = useTheme();
  const isDark = derivedTheme === "dark";

  return (
    <div
      className="min-h-[126px] w-[240px] rounded-xl border-[1.5px] p-4 backdrop-blur-xl transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
      style={{
        borderColor: tone.border,
        backgroundColor: isDark ? `${tone.bg}22` : `${tone.bg}cc`,
        boxShadow: depth === 0
          ? `0 18px 48px ${tone.border}1f`
          : `0 4px 16px ${tone.border}0d`,
      }}
    >
      <div className="space-y-2">
        <div className="flex items-center justify-center gap-2">
          <div
            className="flex size-7 items-center justify-center rounded-lg backdrop-blur-sm"
            style={{ backgroundColor: `${tone.border}18`, color: tone.border }}
          >
            <Users className="size-4" />
          </div>
          <span className="truncate font-black">{node.name}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <Badge variant={node.role === "CEO" ? "default" : "outline"} className="text-xs backdrop-blur-sm">
            {node.role}
          </Badge>
          <Badge variant="outline" className="text-xs backdrop-blur-sm">
            {node.status}
          </Badge>
          <Badge variant="outline" className="text-xs backdrop-blur-sm">
            {node.managerType || (node.role === "CEO" ? "CEO" : "AGENT")}
          </Badge>
        </div>
        {node.departmentName && (
          <p className="truncate text-xs text-muted-foreground/80">
            {node.departmentIcon || ""} {node.departmentName}
          </p>
        )}
        <p className="truncate font-mono text-xs text-muted-foreground/60">
          {node.templateSlug || "custom"} · {node.model || "default"}
        </p>
        <Button variant="link" size="sm" asChild className="backdrop-blur-sm">
          <RouterLink to={`/admin/agent-profiles?agent=${node.id}`}>
            <ExternalLink className="me-1 size-3.5" />
            {t("agentTeamMap.openAgent")}
          </RouterLink>
        </Button>
      </div>
    </div>
  );
}
