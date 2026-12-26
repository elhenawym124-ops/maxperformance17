import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  Bot,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import { apiClient } from "../../../services/apiClient";
import { AgencyClient } from "./types";

export interface AgencyBlueprint {
  id: string;
  name: string;
  description?: string;
  vertical: string;
  version: number;
  sourceCompanyId: string;
  agentsSnapshot: Array<{ role: string; name: string }>;
  schedulesSnapshot: Array<{ taskType: string; scheduleType: string }>;
  adsDefaults?: {
    targetRoas?: number;
    targetCpa?: number;
    budgetAlertThreshold?: number;
    maxAutoBudgetChangePercent?: number;
  };
  createdAt: string;
  updatedAt: string;
}

interface AgencyPlaybooksTabProps {
  clients: AgencyClient[];
  onRefreshClients: () => void;
}

export const AgencyPlaybooksTab: React.FC<AgencyPlaybooksTabProps> = ({
  clients,
  onRefreshClients,
}) => {
  const [blueprints, setBlueprints] = useState<AgencyBlueprint[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  // Create form
  const [name, setName] = useState("");
  const [vertical, setVertical] = useState("fashion");
  const [targetRoas, setTargetRoas] = useState("3.5");
  const [targetCpa, setTargetCpa] = useState("90");

  // Client actions state
  const [selectedBlueprintByClient, setSelectedBlueprintByClient] = useState<
    Record<string, string>
  >({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [digestText, setDigestText] = useState<string>("");
  const [digestEnabled, setDigestEnabled] = useState(false);
  const [digestTime, setDigestTime] = useState("09:30");

  const loadBlueprints = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get<{ success: boolean; data: AgencyBlueprint[] }>(
        "/agency/blueprints",
      );
      setBlueprints(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر تحميل قوالب الوكالة");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBlueprints();
  }, []);

  const handleCreateBlueprint = async () => {
    if (!name.trim()) {
      toast.error("أدخل اسم القالب أولاً");
      return;
    }
    try {
      setCreating(true);
      await apiClient.post("/agency/blueprints", {
        name: name.trim(),
        vertical,
        adsDefaults: {
          targetRoas: Number(targetRoas) || 3,
          targetCpa: Number(targetCpa) || 0,
        },
      });
      setName("");
      toast.success("تم التقاط قالب الوكالة من الإعدادات الحالية بنجاح");
      await loadBlueprints();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل إنشاء القالب");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteBlueprint = async (bpId: string) => {
    try {
      setBusyKey(`del:${bpId}`);
      await apiClient.delete(`/agency/blueprints/${bpId}`);
      toast.success("تم حذف القالب");
      await loadBlueprints();
    } catch {
      toast.error("تعذر حذف القالب");
    } finally {
      setBusyKey(null);
    }
  };

  const handlePushUpdate = async (bp: AgencyBlueprint, dryRun: boolean) => {
    try {
      setBusyKey(`push:${bp.id}:${dryRun ? "dry" : "live"}`);
      const res = await apiClient.post<{ success: boolean; data: any }>(
        `/agency/blueprints/${bp.id}/push-update`,
        { dryRun },
      );
      const info = res.data?.data;
      if (dryRun) {
        toast.info(
          `معاينة التحديث: سيتأثر ${info?.clientsTargeted ?? 0} عميل مرتبط بدون المساس بتخصيصاتهم الخاصة.`,
        );
      } else {
        toast.success(
          `تم تحديث القالب إلى الإصدار v${info?.version} ومزامنة ${info?.clientsTargeted ?? 0} عميل بنجاح!`,
        );
        await loadBlueprints();
        onRefreshClients();
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل مزامنة القالب");
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyToClient = async (client: AgencyClient) => {
    const bpId = selectedBlueprintByClient[client.id] || blueprints[0]?.id;
    if (!bpId) {
      toast.error("أنشئ قالب وكالة أولاً ثم طبّقه على العميل");
      return;
    }
    try {
      setBusyKey(`apply:${client.id}`);
      const res = await apiClient.post<{ success: boolean; data: any }>(
        `/agency/clients/${client.id}/apply-blueprint`,
        { blueprintId: bpId, syncMode: "LINKED", autoProvision: true },
      );
      const r = res.data?.data?.report;
      toast.success(
        `تم تجهيز ${client.name}: ${r?.createdAgents || 0} أيجنت جديد + ${r?.updatedAgents || 0} محدّث + قواعد الواتساب والجدولة!`,
      );
      onRefreshClients();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل تطبيق القالب على العميل");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunAudit = async (client: AgencyClient) => {
    try {
      setBusyKey(`audit:${client.id}`);
      const res = await apiClient.post<{ success: boolean; data: any }>(
        `/agency/clients/${client.id}/onboarding-audit`,
        { days: 30 },
      );
      const m = res.data?.data?.metrics;
      toast.success(
        `تم فحص ${client.name} (${m?.healthStatus}): الإنفاق ${m?.totalSpend || 0} | ROAS ${m?.baselineRoas ?? "—"}x`,
      );
      onRefreshClients();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "فشل الفحص الأولي للحساب");
    } finally {
      setBusyKey(null);
    }
  };

  const handleLoadDigest = async () => {
    try {
      setBusyKey("digest:load");
      const res = await apiClient.get<{ success: boolean; data: any }>(
        "/agency/copilot/digest?days=7",
      );
      setDigestText(res.data?.data?.whatsappDigestText || "");
      toast.success("تم تجهيز ملخص حملات كل العملاء");
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر تجهيز ملخص الإعلانات");
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleDigestSchedule = async (nextEnabled: boolean) => {
    try {
      setBusyKey("digest:schedule");
      await apiClient.post("/agency/copilot/digest-schedule", {
        enabled: nextEnabled,
        targetTime: digestTime,
        days: 7,
      });
      setDigestEnabled(nextEnabled);
      toast.success(
        nextEnabled
          ? `تم تفعيل ملخص الواتساب اليومي الساعة ${digestTime}`
          : "تم إيقاف الملخص اليومي",
      );
    } catch {
      toast.error("تعذر حفظ جدولة الملخص اليومي");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="w-full min-w-0 space-y-4">
      {/* Capture New Playbook */}
      <div className="w-full min-w-0 rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Layers className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black">
              قوالب الوكالة المتزامنة (Agency Layered Playbooks)
            </h2>
            <p className="text-xs text-muted-foreground leading-5">
              احفظ إعدادات الأيجنتس (الإعلانات + المبيعات + قواعد الواتساب + الجدولة) كقالب واحد، وطبّقه على أي عميل جديد بضغطة زر مع إمكانية دفع التحديثات لكل العملاء لاحقاً.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-12 items-end">
          <div className="min-w-0 md:col-span-2 xl:col-span-4 space-y-1">
            <Label className="text-xs font-bold">اسم القالب *</Label>
            <Input
              className="w-full min-w-0"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: باكدج متاجر الأزياء والشوزات 2026"
            />
          </div>
          <div className="min-w-0 xl:col-span-3 space-y-1">
            <Label className="text-xs font-bold">القطاع</Label>
            <select
              className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-xs font-medium"
              value={vertical}
              onChange={(e) => setVertical(e.target.value)}
            >
              <option value="fashion">أزياء وأحذية</option>
              <option value="beauty">تجميل وعناية</option>
              <option value="services">خدمات وعيادات</option>
              <option value="general">عام</option>
            </select>
          </div>
          <div className="min-w-0 grid grid-cols-2 gap-2 xl:col-span-3">
            <div className="min-w-0 space-y-1">
              <Label className="text-[11px] font-bold">Target ROAS</Label>
              <Input
                className="w-full min-w-0"
                type="number"
                step="0.1"
                value={targetRoas}
                onChange={(e) => setTargetRoas(e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label className="text-[11px] font-bold">Target CPA</Label>
              <Input
                className="w-full min-w-0"
                type="number"
                value={targetCpa}
                onChange={(e) => setTargetCpa(e.target.value)}
              />
            </div>
          </div>
          <div className="min-w-0 md:col-span-2 xl:col-span-2">
            <Button
              onClick={() => void handleCreateBlueprint()}
              disabled={creating}
              className="w-full gap-1.5 font-bold"
            >
              {creating ? (
                <RefreshCw className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              حفظ كقالب
            </Button>
          </div>
        </div>
      </div>

      {/* Blueprints List */}
      <div className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black">القوالب المحفوظة ({blueprints.length})</h3>
          <Button variant="ghost" size="sm" onClick={() => void loadBlueprints()}>
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        {blueprints.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            لم تقم بحفظ أي قالب بعد. اضغط "حفظ كقالب" لالتقاط إعداداتك الحالية.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {blueprints.map((bp) => (
              <div
                key={bp.id}
                className="rounded-xl border border-border/70 bg-muted/20 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">{bp.name}</span>
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-mono font-bold text-primary">
                        v{bp.version}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {bp.agentsSnapshot?.length || 0} أيجنت · {bp.schedulesSnapshot?.length || 0} جدولة دورية · قواعد الواتساب مضمّنة
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyKey === `del:${bp.id}`}
                    onClick={() => void handleDeleteBlueprint(bp.id)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    disabled={busyKey === `push:${bp.id}:dry`}
                    onClick={() => void handlePushUpdate(bp, true)}
                  >
                    <Play className="size-3.5" />
                    معاينة التحديث
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    disabled={busyKey === `push:${bp.id}:live`}
                    onClick={() => void handlePushUpdate(bp, false)}
                  >
                    <Zap className="size-3.5" />
                    دفع التحديث للعملاء المرتبطين (Live Sync)
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1-Click Client Onboarding & Day-1 Meta Audit */}
      <div className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Rocket className="size-4 text-emerald-500" />
          <h3 className="text-sm font-black">
            التجهيز السريع للعملاء والفحص الأولي (1-Click Launch & Day-1 Audit)
          </h3>
        </div>

        {clients.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            أضف عميلاً أولاً من تبويب "العملاء" لتجهيزه بضغطة زر.
          </p>
        ) : (
          <div className="divide-y rounded-xl border">
            {clients.map((client) => {
              const chosenBp =
                selectedBlueprintByClient[client.id] ||
                (client as any).appliedBlueprintId ||
                blueprints[0]?.id ||
                "";
              const baseline = (client as any).baselineMetrics;
              return (
                <div
                  key={client.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 font-bold">
                      <span>{client.name}</span>
                      {(client as any).linkedCompanyId ? (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                          مساحة مربوطة
                        </span>
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                          Off-Platform / جاهز للربط
                        </span>
                      )}
                      {(client as any).appliedBlueprintVersion && (
                        <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                          Playbook v{(client as any).appliedBlueprintVersion}
                        </span>
                      )}
                    </div>
                    {baseline && (
                      <div className="text-[11px] text-muted-foreground">
                        فحص 30 يوم: الحالة <strong>{baseline.healthStatus}</strong> ·
                        CPA: <strong>{baseline.baselineCpa ?? "—"}</strong> ·
                        ROAS: <strong>{baseline.baselineRoas ?? "—"}x</strong>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {blueprints.length > 0 && (
                      <select
                        className="h-8 rounded-lg border border-input bg-background px-2 text-xs"
                        value={chosenBp}
                        onChange={(e) =>
                          setSelectedBlueprintByClient((prev) => ({
                            ...prev,
                            [client.id]: e.target.value,
                          }))
                        }
                      >
                        {blueprints.map((bp) => (
                          <option key={bp.id} value={bp.id}>
                            {bp.name} (v{bp.version})
                          </option>
                        ))}
                      </select>
                    )}

                    <Button
                      size="sm"
                      className="h-8 gap-1.5 text-xs"
                      disabled={busyKey === `apply:${client.id}` || blueprints.length === 0}
                      onClick={() => void handleApplyToClient(client)}
                    >
                      <Bot className="size-3.5" />
                      {busyKey === `apply:${client.id}` ? "جاري التجهيز..." : "تطبيق القالب"}
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1.5 text-xs"
                      disabled={busyKey === `audit:${client.id}`}
                      onClick={() => void handleRunAudit(client)}
                    >
                      <Activity className="size-3.5" />
                      {busyKey === `audit:${client.id}` ? "جاري الفحص..." : "فحص 30 يوم"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cross-Client Agency Ads Copilot on WhatsApp */}
      <div className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black">
              مساعد الإعلانات الموحّد لكل العملاء (Cross-Client Ads Copilot على الواتساب)
            </h3>
            <p className="text-xs text-muted-foreground">
              يجمع أداء كل عملائك (On-Platform و Off-Platform) في ملخص واتساب واحد مرقّم لتنفيذ قرارات Kill / Scale بالرد مباشرة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="time"
              value={digestTime}
              onChange={(e) => setDigestTime(e.target.value)}
              className="h-8 w-28 text-xs"
            />
            <Button
              size="sm"
              variant={digestEnabled ? "default" : "outline"}
              className="h-8 text-xs"
              disabled={busyKey === "digest:schedule"}
              onClick={() => void handleToggleDigestSchedule(!digestEnabled)}
            >
              {digestEnabled ? "الملخص اليومي مفعّل" : "تفعيل ملخص الواتساب اليومي"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="h-8 text-xs gap-1.5"
              disabled={busyKey === "digest:load"}
              onClick={() => void handleLoadDigest()}
            >
              <Zap className="size-3.5" />
              معاينة الملخص الآن
            </Button>
          </div>
        </div>

        {digestText && (
          <pre className="whitespace-pre-wrap rounded-xl border bg-muted/40 p-3 text-xs leading-6 font-sans">
            {digestText}
          </pre>
        )}
      </div>
    </div>
  );
};
