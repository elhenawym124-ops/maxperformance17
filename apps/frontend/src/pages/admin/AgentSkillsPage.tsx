import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Search, AlertCircle, Loader2, UsersRound, ChevronLeft, Sparkles, Check, X, Download, ShieldCheck, Plug } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AgentConnectionsPanel } from "../../components/agent-studio/AgentConnectionsPanel";
import { useAuth } from "../../hooks/useAuthSimple";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

import {
  SkillDefinition,
  ToolDefinition,
  AgentDefinition,
  SkillVertical,
  getSkillMeta,
  getErrorMessage,
} from "./agent-skills/types";
import { SkillFilterBar } from "./agent-skills/SkillFilterBar";
import { SkillRowCard } from "./agent-skills/SkillRowCard";
import { SkillInspectorDrawer } from "./agent-skills/SkillInspectorDrawer";
import { CreateSkillModal } from "./agent-skills/CreateSkillModal";
import {
  AgentDataConflictsBanner,
  AgentDataConflictItem,
} from "./agent-skills/AgentDataConflictsBanner";

const VERTICAL_ORDER: SkillVertical[] = [
  "sales",
  "support",
  "marketing",
  "medical",
  "hotels",
  "education",
  "inventory",
  "management",
  "other",
];

const cq = (path: string, companyId?: string) =>
  companyId
    ? `${path}${path.includes("?") ? "&" : "?"}companyId=${encodeURIComponent(companyId)}`
    : path;

const apiRequest = async <T,>(path: string, companyId?: string): Promise<T> => {
  const response = await fetch(buildApiUrl(cq(path, companyId)), {
    headers: tokenManager.createAuthHeaders(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || data.message || `Request failed: ${response.status}`);
  }
  return data as T;
};

const apiPut = async <T,>(path: string, body: unknown, companyId?: string): Promise<T> => {
  const response = await fetch(buildApiUrl(cq(path, companyId)), {
    method: "PUT",
    headers: {
      ...tokenManager.createAuthHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || data.message || `Request failed: ${response.status}`);
  }
  return data as T;
};

const apiPost = async <T,>(path: string, body?: unknown, companyId?: string): Promise<T> => {
  const response = await fetch(buildApiUrl(cq(path, companyId)), {
    method: "POST",
    headers: {
      ...tokenManager.createAuthHeaders(),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || data.message || `Request failed: ${response.status}`);
  }
  return data as T;
};

interface LearnedRuleProposal {
  id: string;
  category?: string;
  ruleTitle?: string;
  title?: string;
  ruleInstructions?: string;
  instructions?: string;
  status?: string;
}

export default function AgentSkillsPage({
  companyId: propCompanyId,
}: { companyId?: string } = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const effectiveCompanyId = propCompanyId || user?.companyId || undefined;

  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [tools, setTools] = useState<ToolDefinition[]>([]);
  const [agents, setAgents] = useState<AgentDefinition[]>([]);
  const [conflicts, setConflicts] = useState<AgentDataConflictItem[]>([]);
  const [learnedProposals, setLearnedProposals] = useState<LearnedRuleProposal[]>([]);
  const [decidingLearnedId, setDecidingLearnedId] = useState<string | null>(null);
  const [activeAppSlugs, setActiveAppSlugs] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [selectedVertical, setSelectedVertical] = useState<SkillVertical>("all");
  const [installFilter, setInstallFilter] = useState<"all" | "installed" | "uninstalled">("all");

  const [inspectedSkill, setInspectedSkill] = useState<SkillDefinition | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [importMarkdown, setImportMarkdown] = useState("");
  const [importScanning, setImportScanning] = useState(false);
  const [importSaving, setImportSaving] = useState(false);
  const [importReport, setImportReport] = useState<{
    name: string;
    description: string;
    mappedTools: string[];
    unmappedTools: string[];
    findings: Array<{ id: string; severity: string; message: string }>;
    riskLevel: string;
    blocked: boolean;
  } | null>(null);

  const toolsMap = useMemo(() => new Map(tools.map((tool) => [tool.name, tool])), [tools]);

  const skillEquippedAgentsMap = useMemo(() => {
    const map = new Map<string, AgentDefinition[]>();
    for (const agent of agents) {
      for (const sid of agent.allowedSkills || []) {
        const existing = map.get(sid) || [];
        existing.push(agent);
        map.set(sid, existing);
      }
    }
    return map;
  }, [agents]);

  const isSkillAppActive = useCallback(
    (skill: SkillDefinition) =>
      !skill.appSlug || activeAppSlugs.has(String(skill.appSlug).toLowerCase()),
    [activeAppSlugs]
  );

  const isSkillActive = useCallback(
    (skill: SkillDefinition) =>
      isSkillAppActive(skill) && (skillEquippedAgentsMap.get(skill.id) || []).length > 0,
    [isSkillAppActive, skillEquippedAgentsMap]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sd, td, ad, cfl, apps, learned] = await Promise.all([
        apiRequest<{ success: true; skills: SkillDefinition[] }>("agent/skills", effectiveCompanyId),
        apiRequest<{ success: true; tools: ToolDefinition[] }>("agent/tools", effectiveCompanyId),
        effectiveCompanyId
          ? apiRequest<{ success: true; agents: AgentDefinition[] }>(
              "agent-manager/agents",
              effectiveCompanyId
            ).catch(() => ({ success: true as const, agents: [] }))
          : { success: true as const, agents: [] as AgentDefinition[] },
        apiRequest<{ success: true; conflicts: AgentDataConflictItem[] }>(
          "agent/conflicts",
          effectiveCompanyId
        ).catch(() => ({ success: true as const, conflicts: [] })),
        effectiveCompanyId
          ? apiRequest<{
              success: true;
              data: Array<{ app?: { slug?: string }; status?: string }>;
            }>("my-apps", effectiveCompanyId).catch(() => ({ success: true as const, data: [] }))
          : { success: true as const, data: [] as Array<{ app?: { slug?: string }; status?: string }> },
        apiRequest<{ success: true; data?: LearnedRuleProposal[]; rules?: LearnedRuleProposal[] }>(
          "tenant-skills/learned",
          effectiveCompanyId
        ).catch(() => ({ success: true as const, data: [] as LearnedRuleProposal[] })),
      ]);

      setSkills(sd.skills || []);
      setTools(td.tools || []);
      setAgents(ad.agents || []);
      setConflicts(cfl.conflicts || []);
      const rawLearned = Array.isArray(learned.data) ? learned.data : Array.isArray(learned.rules) ? learned.rules : [];
      setLearnedProposals(
        rawLearned.filter((r) => !r.status || ["pending", "proposed"].includes(String(r.status).toLowerCase()))
      );
      setActiveAppSlugs(
        new Set(
          (apps.data || [])
            .filter((a) => ["ACTIVE", "TRIAL"].includes(String(a.status || "").toUpperCase()))
            .map((a) => String(a.app?.slug || "").toLowerCase())
            .filter(Boolean)
        )
      );
    } catch (err) {
      setError(getErrorMessage(err, t("common.loadError")));
    } finally {
      setLoading(false);
    }
  }, [effectiveCompanyId, t]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const verticalCounts = useMemo(() => {
    const counts: Record<SkillVertical, number> = {
      all: skills.length,
      sales: 0,
      support: 0,
      marketing: 0,
      medical: 0,
      hotels: 0,
      education: 0,
      inventory: 0,
      management: 0,
      other: 0,
    };

    for (const s of skills) {
      const meta = getSkillMeta(s);
      if (meta.vertical in counts) {
        counts[meta.vertical] = (counts[meta.vertical] || 0) + 1;
      } else {
        counts.other = (counts.other || 0) + 1;
      }
    }
    return counts;
  }, [skills]);

  const equippedSkillsCount = useMemo(() => {
    let count = 0;
    for (const s of skills) {
      if (isSkillActive(s)) count++;
    }
    return count;
  }, [skills, isSkillActive]);

  const uninstalledSkillsCount = Math.max(0, skills.length - equippedSkillsCount);

  const filteredSkills = useMemo(() => {
    let list = skills;
    const q = query.trim().toLowerCase();

    if (q) {
      list = list.filter((s) => {
        const meta = getSkillMeta(s);
        return [s.id, s.displayName, s.description, meta.titleAr, meta.descAr, meta.triggerAr]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      });
    }

    if (selectedVertical !== "all") {
      list = list.filter((s) => getSkillMeta(s).vertical === selectedVertical);
    }

    if (installFilter === "installed") {
      list = list.filter((s) => isSkillActive(s));
    } else if (installFilter === "uninstalled") {
      list = list.filter((s) => !isSkillActive(s));
    }

    return [...list].sort((a, b) => {
      const ai = VERTICAL_ORDER.indexOf(getSkillMeta(a).vertical);
      const bi = VERTICAL_ORDER.indexOf(getSkillMeta(b).vertical);
      if (ai !== bi) return ai - bi;
      return getSkillMeta(a).titleAr.localeCompare(getSkillMeta(b).titleAr, "ar");
    });
  }, [skills, query, selectedVertical, installFilter, isSkillActive]);

  const installedSkillsList = useMemo(
    () => filteredSkills.filter((s) => isSkillActive(s)),
    [filteredSkills, isSkillActive]
  );

  const uninstalledSkillsList = useMemo(
    () => filteredSkills.filter((s) => !isSkillActive(s)),
    [filteredSkills, isSkillActive]
  );

  const handleToggleSkill = async (skill: SkillDefinition, enabled: boolean) => {
    if (!isSkillAppActive(skill)) {
      toast.warning("المهارة تابعة لتطبيق غير مفعّل — فعّله من متجر التطبيقات أولاً");
      return;
    }
    if (agents.length === 0) {
      toast.info("أنشئ وكيلاً أولاً ثم فعّل المهارات من صفحة الوكلاء");
      return;
    }

    try {
      if (!enabled) {
        const agentsWithSkill = agents.filter((a) => (a.allowedSkills || []).includes(skill.id));
        await Promise.all(
          agentsWithSkill.map(async (agent) => {
            const nextSkills = (agent.allowedSkills || []).filter((s) => s !== skill.id);
            return apiPut(
              `/agent/agents/${agent.id}/files`,
              {
                name: agent.name,
                role: agent.role,
                allowedTools: agent.allowedTools || [],
                allowedSkills: nextSkills,
              },
              effectiveCompanyId
            );
          })
        );

        setAgents((prev) =>
          prev.map((a) => ({
            ...a,
            allowedSkills: (a.allowedSkills || []).filter((s) => s !== skill.id),
          }))
        );
        toast.success(`تم إيقاف مهارة "${getSkillMeta(skill).titleAr}" عن الوكلاء`);
      } else {
        const meta = getSkillMeta(skill);
        let targetAgents = agents.filter((a) => {
          const role = a.role?.toLowerCase() || "";
          if (meta.vertical === "sales" && (role.includes("sales") || role.includes("seller"))) return true;
          if (meta.vertical === "support" && role.includes("support")) return true;
          if (meta.vertical === "marketing" && (role.includes("buyer") || role.includes("marketing"))) return true;
          return false;
        });

        if (targetAgents.length === 0) targetAgents = [agents[0]];

        await Promise.all(
          targetAgents.map(async (agent) => {
            const nextSkills = [...new Set([...(agent.allowedSkills || []), skill.id])];
            return apiPut(
              `/agent/agents/${agent.id}/files`,
              {
                name: agent.name,
                role: agent.role,
                allowedTools: agent.allowedTools || [],
                allowedSkills: nextSkills,
              },
              effectiveCompanyId
            );
          })
        );

        const targetIds = new Set(targetAgents.map((a) => a.id));
        setAgents((prev) =>
          prev.map((a) =>
            targetIds.has(a.id)
              ? { ...a, allowedSkills: [...new Set([...(a.allowedSkills || []), skill.id])] }
              : a
          )
        );
        toast.success(`تم تفعيل مهارة "${getSkillMeta(skill).titleAr}" للوكلاء`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "حدث خطأ أثناء تعديل حالة المهارة"));
    }
  };

  const handleToggleAgentInDrawer = async (agentId: string, enabled: boolean) => {
    if (!inspectedSkill) return;
    const targetSkillId = inspectedSkill.id;
    const agent = agents.find((a) => a.id === agentId);
    if (!agent) return;

    const currentSkills = agent.allowedSkills || [];
    const newSkills = enabled
      ? [...new Set([...currentSkills, targetSkillId])]
      : currentSkills.filter((s) => s !== targetSkillId);

    await apiPut(
      `/agent/agents/${agent.id}/files`,
      {
        name: agent.name,
        role: agent.role,
        allowedTools: agent.allowedTools || [],
        allowedSkills: newSkills,
      },
      effectiveCompanyId
    );

    setAgents((prev) =>
      prev.map((a) => (a.id === agentId ? { ...a, allowedSkills: newSkills } : a))
    );
  };

  const renderRows = (list: SkillDefinition[]) => (
    <div className="divide-y divide-border/60">
      {list.map((skill) => (
        <SkillRowCard
          key={skill.id}
          skill={skill}
          equippedAgents={skillEquippedAgentsMap.get(skill.id) || []}
          showVertical={selectedVertical === "all"}
          canToggle={agents.length > 0}
          appActive={isSkillAppActive(skill)}
          onInspect={(s) => setInspectedSkill(s)}
          onToggle={handleToggleSkill}
        />
      ))}
    </div>
  );

  return (
    <div dir="rtl" className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 p-3 sm:p-5">
      <SkillFilterBar
        totalCount={skills.length}
        equippedCount={equippedSkillsCount}
        uninstalledCount={uninstalledSkillsCount}
        query={query}
        onQueryChange={setQuery}
        selectedVertical={selectedVertical}
        onSelectVertical={setSelectedVertical}
        installFilter={installFilter}
        onInstallFilterChange={setInstallFilter}
        verticalCounts={verticalCounts}
        onNewSkill={() => setCreateOpen(true)}
        onRefresh={loadAll}
        loading={loading}
      />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          size="sm"
          variant={connectionsOpen ? "default" : "outline"}
          className="h-8 gap-1.5 rounded-lg text-xs"
          onClick={() => setConnectionsOpen((v) => !v)}
        >
          <Plug className="size-3.5" />
          <span>اتصالات الشركة (Google / البريد / MCP)</span>
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 rounded-lg text-xs"
          onClick={() => {
            setImportReport(null);
            setImportOpen((v) => !v);
          }}
        >
          <Download className="size-3.5" />
          <span>استيراد مهارة من هاب المهارات (SKILL.md)</span>
        </Button>
      </div>

      {connectionsOpen && <AgentConnectionsPanel companyId={effectiveCompanyId} />}

      {importOpen && (
        <section className="rounded-xl border border-primary/25 bg-card p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ShieldCheck className="size-4 text-primary" />
              <span>استيراد مهارة SKILL.md ببوابة الفحص الأمني (للمالك والمدير العام فقط)</span>
            </h3>
            <button type="button" onClick={() => setImportOpen(false)} className="text-xs text-muted-foreground hover:text-foreground">
              إغلاق
            </button>
          </div>
          <input
            type="url"
            dir="ltr"
            value={importUrl}
            onChange={(e) => setImportUrl(e.target.value)}
            placeholder="https://github.com/.../SKILL.md (اختياري)"
            className="h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground"
          />
          <textarea
            rows={4}
            dir="auto"
            value={importMarkdown}
            onChange={(e) => setImportMarkdown(e.target.value)}
            placeholder="أو الصق محتوى SKILL.md هنا (نصي فقط — بدون سكربتات تنفيذية)…"
            className="w-full rounded-lg border border-border/70 bg-background p-2.5 font-mono text-xs text-foreground"
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={importScanning || (!importUrl.trim() && !importMarkdown.trim())}
              onClick={async () => {
                setImportScanning(true);
                try {
                  const res = await apiPost<{ success: true; report: NonNullable<typeof importReport> }>(
                    "agent/skills/import-preview",
                    { url: importUrl.trim() || undefined, markdown: importMarkdown.trim() || undefined },
                    effectiveCompanyId
                  );
                  setImportReport(res.report);
                } catch (err) {
                  toast.error(getErrorMessage(err));
                } finally {
                  setImportScanning(false);
                }
              }}
            >
              {importScanning ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
              فحص الأمان ومعاينة
            </Button>
            {importReport && !importReport.blocked && (
              <Button
                size="sm"
                disabled={importSaving}
                onClick={async () => {
                  setImportSaving(true);
                  try {
                    await apiPost(
                      "agent/skills/import",
                      { url: importUrl.trim() || undefined, markdown: importMarkdown.trim() || undefined },
                      effectiveCompanyId
                    );
                    toast.success(`تم استيراد مهارة «${importReport.name}» بنجاح`);
                    setImportUrl("");
                    setImportMarkdown("");
                    setImportReport(null);
                    setImportOpen(false);
                    await loadAll();
                  } catch (err) {
                    toast.error(getErrorMessage(err));
                  } finally {
                    setImportSaving(false);
                  }
                }}
              >
                اعتماد واستيراد للشركة
              </Button>
            )}
          </div>
          {importReport && (
            <div className={`rounded-lg border p-3 text-xs space-y-1 ${importReport.blocked ? "border-destructive/40 bg-destructive/5" : "border-primary/30 bg-primary/5"}`}>
              <p className="font-semibold text-foreground">{importReport.name} — المخاطرة: {importReport.riskLevel}</p>
              {importReport.description && <p className="text-muted-foreground">{importReport.description}</p>}
              {importReport.mappedTools.length > 0 && <p>الأدوات المطابقة: {importReport.mappedTools.join("، ")}</p>}
              {importReport.unmappedTools.length > 0 && <p className="text-warning">غير متاح في متجرك: {importReport.unmappedTools.join("، ")}</p>}
              {importReport.findings.map((f) => (
                <p key={f.id} className="text-destructive">• {f.message}</p>
              ))}
            </div>
          )}
        </section>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <AgentDataConflictsBanner
        conflicts={conflicts}
        companyId={effectiveCompanyId}
        onResolved={loadAll}
      />

      {learnedProposals.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-primary/25 bg-card shadow-2xs">
          <header className="flex items-center gap-2 border-b border-border/60 bg-primary/5 px-3.5 py-2 sm:px-4">
            <Sparkles className="size-3.5 text-primary" />
            <h3 className="text-xs font-semibold text-foreground">
              قواعد مقترحة من تعلّم الوكلاء (Hermes)
            </h3>
            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {learnedProposals.length}
            </span>
          </header>
          <div className="divide-y divide-border/60">
            {learnedProposals.map((rule) => {
              const busy = decidingLearnedId === rule.id;
              return (
                <div key={rule.id} className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-4">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold text-foreground">
                      {rule.ruleTitle || rule.title || "قاعدة مقترحة"}
                    </p>
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                      {rule.ruleInstructions || rule.instructions || ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      disabled={busy}
                      className="h-7 gap-1 px-2.5 text-[11px]"
                      onClick={async () => {
                        setDecidingLearnedId(rule.id);
                        try {
                          await apiPost(`tenant-skills/learned/${encodeURIComponent(rule.id)}/approve`, undefined, effectiveCompanyId);
                          setLearnedProposals((prev) => prev.filter((r) => r.id !== rule.id));
                          toast.success("تم اعتماد القاعدة وتفعيلها للوكيل");
                        } catch (err) {
                          toast.error(getErrorMessage(err));
                        } finally {
                          setDecidingLearnedId(null);
                        }
                      }}
                    >
                      <Check className="size-3" />
                      اعتماد
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      className="h-7 gap-1 px-2.5 text-[11px]"
                      onClick={async () => {
                        setDecidingLearnedId(rule.id);
                        try {
                          await apiPost(`tenant-skills/learned/${encodeURIComponent(rule.id)}/reject`, undefined, effectiveCompanyId);
                          setLearnedProposals((prev) => prev.filter((r) => r.id !== rule.id));
                          toast.success("تم رفض القاعدة المقترحة");
                        } catch (err) {
                          toast.error(getErrorMessage(err));
                        } finally {
                          setDecidingLearnedId(null);
                        }
                      }}
                    >
                      <X className="size-3" />
                      رفض
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!loading && agents.length === 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <UsersRound className="size-3.5 shrink-0 text-muted-foreground" />
            <span>
              <span className="font-semibold text-foreground">لا يوجد وكلاء بعد.</span>{" "}
              أنشئ وكيلاً لتتمكن من تفعيل المهارات له.
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate("/admin/agent-profiles")}
            className="h-8 shrink-0 cursor-pointer gap-1 rounded-lg border-border/70 text-xs"
          >
            <span>إدارة الوكلاء</span>
            <ChevronLeft className="size-3.5" />
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-border/70 bg-card">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>جارٍ تحميل المهارات...</span>
          </div>
        </div>
      ) : filteredSkills.length === 0 ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-card/60 p-8 text-center">
          <div className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Search className="size-4" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">لا توجد مهارات مطابقة</h3>
          <p className="max-w-sm text-xs text-muted-foreground">
            جرّب تعديل كلمة البحث أو اختيار تصنيف آخر.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {installFilter !== "uninstalled" && installedSkillsList.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-2xs">
              <header className="flex items-center gap-2 border-b border-border/60 bg-muted/25 px-3.5 py-2 sm:px-4">
                <span className="size-1.5 rounded-full bg-success" />
                <h3 className="text-xs font-semibold text-foreground">المفعّلة</h3>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {installedSkillsList.length}
                </span>
              </header>
              {renderRows(installedSkillsList)}
            </section>
          )}

          {installFilter !== "installed" && uninstalledSkillsList.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-2xs">
              <header className="flex items-center gap-2 border-b border-border/60 bg-muted/25 px-3.5 py-2 sm:px-4">
                <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                <h3 className="text-xs font-semibold text-foreground">غير المفعّلة</h3>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {uninstalledSkillsList.length}
                </span>
              </header>
              {renderRows(uninstalledSkillsList)}
            </section>
          )}
        </div>
      )}

      <SkillInspectorDrawer
        skill={inspectedSkill}
        open={!!inspectedSkill}
        onClose={() => setInspectedSkill(null)}
        agents={agents}
        toolsMap={toolsMap}
        onAgentToggled={handleToggleAgentInDrawer}
        companyId={effectiveCompanyId}
        appActive={inspectedSkill ? isSkillAppActive(inspectedSkill) : true}
      />

      <CreateSkillModal
        open={createOpen}
        tools={tools}
        onClose={() => setCreateOpen(false)}
        onSaved={loadAll}
        companyId={effectiveCompanyId}
      />
    </div>
  );
}
