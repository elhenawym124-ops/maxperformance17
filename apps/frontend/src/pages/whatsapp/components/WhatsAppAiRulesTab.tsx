import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Bot,
  Eye,
  FlaskConical,
  PauseCircle,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "../../../services/apiClient";
import { useOptionalAuth } from "../../../hooks/useAuthSimple";
import {
  whatsappAIService,
  type WhatsAppAIIgnoreEntry,
  type WhatsAppAiReplyDecision,
  type WhatsAppAiReplyPolicy,
} from "../../../services/whatsappAI";
import { WhatsAppSurfaceCard } from "./WhatsAppPageShell";

interface LeadCategoryItem {
  id: string;
  name: string;
  color?: string;
}

interface OverdueRecipeItem {
  key: string;
  titleAr: string;
  descriptionAr: string;
  enabled: boolean;
  executionMode: "AUTO" | "APPROVAL";
  minutesThreshold: number;
  lastRunAt?: string | null;
  lastStatus?: string | null;
}

const DEFAULT_POLICY: WhatsAppAiReplyPolicy = {
  mode: "LIVE",
  groupPolicy: "IGNORE_ALL",
  autoPauseOnHumanMinutes: 120,
  stopKeywords: ["شكوى", "مرتجع", "استرجاع", "المدير", "نصب", "احتيال", "جملة"],
  stopKeywordAction: "ESCALATE_HUMAN",
  categoryFilterMode: "ALL",
  allowedCategoryIds: [],
  blockedCategoryIds: [],
  outsideHoursAutoMessage: "",
  outsideHoursCooldownHours: 12,
  proactiveRateCapPerHour: 20,
  proactiveCooldownHours: 24,
};

const DEFAULT_SWEEPER_RECIPES: OverdueRecipeItem[] = [
  {
    key: "OVERDUE_UNANSWERED_CHATS",
    titleAr: "رادار المحادثات المتأخرة ومراقب الموظفين (SLA Watchdog)",
    descriptionAr:
      "يفحص كل 30 دقيقة المحادثات التي لم يُرد عليها أو التي تأخر الموظف في الرد عليها بعد التحويل.",
    enabled: false,
    executionMode: "APPROVAL",
    minutesThreshold: 30,
  },
  {
    key: "OVERDUE_SILENT_LEADS",
    titleAr: "متابعة الليدز الساكتة قبل غلق نافذة الـ 24 ساعة",
    descriptionAr:
      "يفحص يومياً العملاء الذين استفسروا ولم يكملوا الطلب قبل انتهاء نافذة الـ 24 ساعة المجانية.",
    enabled: false,
    executionMode: "APPROVAL",
    minutesThreshold: 1080,
  },
  {
    key: "OVERDUE_DELAYED_ORDERS",
    titleAr: "متابعة الطلبات والشحنات المتأخرة",
    descriptionAr:
      "يفحص يومياً الطلبات المتأخرة في التجهيز أو الشحن ويجهز تحديثاً للعملاء وتقريراً للإدارة.",
    enabled: false,
    executionMode: "APPROVAL",
    minutesThreshold: 2880,
  },
];

interface WhatsAppAiRulesTabProps {
  companyId?: string;
}

export const WhatsAppAiRulesTab: React.FC<WhatsAppAiRulesTabProps> = ({
  companyId,
}) => {
  const auth = useOptionalAuth();
  const effectiveCompanyId = companyId || auth?.user?.companyId || undefined;

  const [policy, setPolicy] = useState<WhatsAppAiReplyPolicy>(DEFAULT_POLICY);
  const [categories, setCategories] = useState<LeadCategoryItem[]>([]);
  const [ignoreList, setIgnoreList] = useState<WhatsAppAIIgnoreEntry[]>([]);
  const [sweeperRecipes, setSweeperRecipes] = useState<OverdueRecipeItem[]>(
    DEFAULT_SWEEPER_RECIPES,
  );
  const [togglingRecipe, setTogglingRecipe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Stop keywords input
  const [newKeyword, setNewKeyword] = useState("");

  // Ignore list quick add
  const [newIgnorePhone, setNewIgnorePhone] = useState("");
  const [newIgnoreLabel, setNewIgnoreLabel] = useState("");
  const [addingIgnore, setAddingIgnore] = useState(false);

  // Rule simulator state
  const [simMessage, setSimMessage] = useState("");
  const [simPhone, setSimPhone] = useState("");
  const [simCategoryId, setSimCategoryId] = useState<string>("NONE");
  const [simIsGroup, setSimIsGroup] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simDecision, setSimDecision] = useState<WhatsAppAiReplyDecision | null>(
    null,
  );

  useEffect(() => {
    let mounted = true;
    const loadAll = async () => {
      try {
        setLoading(true);
        const [policyRes, catRes, recipesRes] = await Promise.allSettled([
          whatsappAIService.getReplyPolicy(),
          apiClient.get<{ data?: LeadCategoryItem[]; categories?: LeadCategoryItem[] }>(
            "/whatsapp/lead-categories",
          ),
          apiClient.get<{ success: boolean; data: OverdueRecipeItem[] }>(
            "/whatsapp/automation/overdue/recipes",
          ),
        ]);

        if (mounted && policyRes.status === "fulfilled" && policyRes.value) {
          setPolicy({ ...DEFAULT_POLICY, ...policyRes.value });
        }
        if (mounted && recipesRes.status === "fulfilled" && Array.isArray(recipesRes.value.data?.data)) {
          setSweeperRecipes(recipesRes.value.data.data);
        }
        if (mounted && catRes.status === "fulfilled") {
          const raw = catRes.value.data;
          const list = Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.data)
              ? raw.data
              : Array.isArray(raw?.categories)
                ? raw.categories
                : [];
          setCategories(list);
        }

        if (effectiveCompanyId) {
          try {
            const ignored = await whatsappAIService.list(effectiveCompanyId);
            if (mounted && Array.isArray(ignored)) {
              setIgnoreList(ignored);
            }
          } catch {
            // Optional if ai-service is offline locally
          }
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadAll();
    return () => {
      mounted = false;
    };
  }, [effectiveCompanyId]);

  const handleSave = async () => {
    try {
      setSaving(true);
      const updated = await whatsappAIService.updateReplyPolicy(policy);
      setPolicy({ ...DEFAULT_POLICY, ...updated });
      toast.success("تم حفظ قواعد رد الأيجنت بنجاح");
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "فشل حفظ قواعد رد الأيجنت");
    } finally {
      setSaving(false);
    }
  };

  const handleAddKeyword = () => {
    const clean = newKeyword.trim();
    if (!clean) return;
    if (!policy.stopKeywords.includes(clean)) {
      setPolicy((prev) => ({
        ...prev,
        stopKeywords: [...prev.stopKeywords, clean],
      }));
    }
    setNewKeyword("");
  };

  const handleRemoveKeyword = (kw: string) => {
    setPolicy((prev) => ({
      ...prev,
      stopKeywords: prev.stopKeywords.filter((item) => item !== kw),
    }));
  };

  const toggleCategorySelection = (catId: string, field: "allowedCategoryIds" | "blockedCategoryIds") => {
    setPolicy((prev) => {
      const exists = prev[field].includes(catId);
      return {
        ...prev,
        [field]: exists
          ? prev[field].filter((id) => id !== catId)
          : [...prev[field], catId],
      };
    });
  };

  const handleAddIgnore = async () => {
    if (!effectiveCompanyId || !newIgnorePhone.trim()) return;
    try {
      setAddingIgnore(true);
      const entry = await whatsappAIService.add(
        effectiveCompanyId,
        newIgnorePhone.trim(),
        newIgnoreLabel.trim() || undefined,
      );
      setIgnoreList((prev) => [entry, ...prev]);
      setNewIgnorePhone("");
      setNewIgnoreLabel("");
      toast.success("تمت إضافة الرقم لقائمة عدم الرد");
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "تعذر إضافة الرقم");
    } finally {
      setAddingIgnore(false);
    }
  };

  const handleRemoveIgnore = async (id: string) => {
    if (!effectiveCompanyId) return;
    try {
      await whatsappAIService.remove(id, effectiveCompanyId);
      setIgnoreList((prev) => prev.filter((item) => item.id !== id));
      toast.success("تم حذف الرقم من قائمة عدم الرد");
    } catch {
      toast.error("تعذر حذف الرقم");
    }
  };

  const handleToggleRecipe = async (
    recipe: OverdueRecipeItem,
    nextEnabled: boolean,
    nextMode?: "AUTO" | "APPROVAL",
  ) => {
    try {
      setTogglingRecipe(recipe.key);
      const mode = nextMode || recipe.executionMode || "APPROVAL";
      await apiClient.post("/whatsapp/automation/overdue/recipes/toggle", {
        recipeKey: recipe.key,
        enabled: nextEnabled,
        executionMode: mode,
        minutesThreshold: recipe.minutesThreshold,
      });
      setSweeperRecipes((prev) =>
        prev.map((r) =>
          r.key === recipe.key ? { ...r, enabled: nextEnabled, executionMode: mode } : r,
        ),
      );
      toast.success(nextEnabled ? "تم تفعيل مساعد المتأخرات" : "تم إيقاف مساعد المتأخرات");
    } catch {
      toast.error("تعذر تحديث إعداد مساعد المتأخرات");
    } finally {
      setTogglingRecipe(null);
    }
  };

  const handleSimulate = async () => {
    try {
      setSimulating(true);
      const decision = await whatsappAIService.simulateReplyPolicy({
        messageText: simMessage,
        phone: simPhone,
        isGroup: simIsGroup,
        leadCategoryId: simCategoryId === "NONE" ? null : simCategoryId,
        policyOverride: policy,
      });
      setSimDecision(decision);
    } catch {
      toast.error("فشل تشغيل اختبار القواعد");
    } finally {
      setSimulating(false);
    }
  };

  if (loading) {
    return (
      <WhatsAppSurfaceCard className="p-6 text-center text-sm text-muted-foreground">
        جاري تحميل قواعد رد الأيجنت...
      </WhatsAppSurfaceCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Mode Selector */}
      <WhatsAppSurfaceCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
              <Bot className="size-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold">
                قواعد رد الأيجنت الذكي (موحدة لـ Cloud API و Baileys)
              </h3>
              <p className="text-xs text-muted-foreground">
                تحكم كامل في إمتى الأيجنت يرد، إمتى يحوّل لبشري، أو يشتغل في وضع المراقبة قبل التفعيل الفعلي.
              </p>
            </div>
          </div>

          <Button
            onClick={() => void handleSave()}
            disabled={saving}
            className="gap-2 rounded-full"
          >
            {saving ? (
              <RefreshCw className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            حفظ القواعد
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {/* Mode */}
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-xs font-medium">
              <Eye className="size-3.5" />
              وضع تشغيل الأيجنت
            </Label>
            <Select
              value={policy.mode}
              onValueChange={(v) =>
                setPolicy((p) => ({ ...p, mode: v as "LIVE" | "SHADOW" }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="LIVE">مباشر (LIVE — يرد على العميل)</SelectItem>
                <SelectItem value="SHADOW">
                  وضع المراقبة (SHADOW — يقترح الرد بدون إرسال)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Human Handover Pause */}
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-xs font-medium">
              <PauseCircle className="size-3.5" />
              إيقاف الأيجنت عند رد موظف
            </Label>
            <Select
              value={String(policy.autoPauseOnHumanMinutes)}
              onValueChange={(v) =>
                setPolicy((p) => ({ ...p, autoPauseOnHumanMinutes: Number(v) }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="0">بدون إيقاف تلقائي</SelectItem>
                <SelectItem value="30">30 دقيقة</SelectItem>
                <SelectItem value="60">ساعة واحدة</SelectItem>
                <SelectItem value="120">ساعتان (موصى به)</SelectItem>
                <SelectItem value="360">6 ساعات</SelectItem>
                <SelectItem value="1440">24 ساعة</SelectItem>
                <SelectItem value="-1">إيقاف دائم حتى التفعيل اليدوي</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Group Policy */}
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-xs font-medium">
              <Users className="size-3.5" />
              سياسة الرد في الجروبات
            </Label>
            <Select
              value={policy.groupPolicy}
              onValueChange={(v) =>
                setPolicy((p) => ({
                  ...p,
                  groupPolicy: v as "IGNORE_ALL" | "MENTION_ONLY" | "REPLY_ALL",
                }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="IGNORE_ALL">تجاهل جميع الجروبات</SelectItem>
                <SelectItem value="MENTION_ONLY">الرد عند الإشارة (Mention) فقط</SelectItem>
                <SelectItem value="REPLY_ALL">الرد في الجروبات كالمحادثات العادية</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </WhatsAppSurfaceCard>

      {/* Stop Keywords & Escalation */}
      <WhatsAppSurfaceCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="flex items-center gap-1.5 text-sm font-semibold">
              <ShieldAlert className="size-4 text-amber-500" />
              كلمات الإيقاف والتحويل الفوري لبشري
            </h4>
            <p className="text-xs text-muted-foreground">
              لو رسالة العميل فيها أي كلمة من دول، الأيجنت يوقف فوراً ويتصرف حسب الإجراء المختار.
            </p>
          </div>
          <div className="w-56">
            <Select
              value={policy.stopKeywordAction}
              onValueChange={(v) =>
                setPolicy((p) => ({
                  ...p,
                  stopKeywordAction: v as "ESCALATE_HUMAN" | "SKIP",
                }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ESCALATE_HUMAN">تحويل لبشري + تنبيه</SelectItem>
                <SelectItem value="SKIP">تجاهل صامت بدون رد</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex gap-2">
          <Input
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddKeyword();
              }
            }}
            placeholder="أضف كلمة إيقاف (مثل: شكوى، مرتجع، سعر جملة...)"
          />
          <Button type="button" variant="outline" onClick={handleAddKeyword} className="gap-1">
            <Plus className="size-4" />
            إضافة
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {policy.stopKeywords.map((kw) => (
            <span
              key={kw}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 dark:text-amber-300"
            >
              {kw}
              <button
                type="button"
                onClick={() => handleRemoveKeyword(kw)}
                className="hover:text-destructive"
                aria-label={`حذف ${kw}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      </WhatsAppSurfaceCard>

      {/* Lead Category Filter + Anti-Spam Proactive Caps */}
      <div className="grid gap-4 lg:grid-cols-2">
        <WhatsAppSurfaceCard className="p-5 space-y-3">
          <h4 className="text-sm font-semibold">فلترة الرد حسب تصنيف العميل (Lead Category)</h4>
          <Select
            value={policy.categoryFilterMode}
            onValueChange={(v) =>
              setPolicy((p) => ({
                ...p,
                categoryFilterMode: v as "ALL" | "ALLOW_LIST" | "BLOCK_LIST",
              }))
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">الرد على جميع التصنيفات</SelectItem>
              <SelectItem value="ALLOW_LIST">الرد على تصنيفات محددة فقط</SelectItem>
              <SelectItem value="BLOCK_LIST">استثناء تصنيفات معينة (مثل VIP)</SelectItem>
            </SelectContent>
          </Select>

          {policy.categoryFilterMode !== "ALL" && (
            <div className="flex flex-wrap gap-2 pt-1">
              {categories.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  لا توجد تصنيفات عملاء مضافة بعد.
                </p>
              ) : (
                categories.map((cat) => {
                  const field =
                    policy.categoryFilterMode === "ALLOW_LIST"
                      ? "allowedCategoryIds"
                      : "blockedCategoryIds";
                  const selected = policy[field].includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategorySelection(cat.id, field)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        selected
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-border bg-background text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {cat.name}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </WhatsAppSurfaceCard>

        <WhatsAppSurfaceCard className="p-5 space-y-3">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold">
            <ShieldCheck className="size-4 text-emerald-500" />
            ضوابط الأمان للمتابعات الاستباقية (Overdue Sweeper)
          </h4>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">الحد الأقصى للرسائل / ساعة</Label>
              <Input
                type="number"
                min={1}
                max={200}
                value={policy.proactiveRateCapPerHour}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    proactiveRateCapPerHour: Number(e.target.value) || 20,
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">فترة التهدئة لكل عميل (ساعة)</Label>
              <Input
                type="number"
                min={1}
                max={168}
                value={policy.proactiveCooldownHours}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    proactiveCooldownHours: Number(e.target.value) || 24,
                  }))
                }
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            تحمي رقم الواتساب من الحظر وتضمن عدم إرسال أكتر من رسالة استباقية لنفس العميل خلال فترة التهدئة.
          </p>
        </WhatsAppSurfaceCard>
      </div>

      {/* Do-Not-Reply Ignore List */}
      {effectiveCompanyId && (
        <WhatsAppSurfaceCard className="p-5 space-y-3">
          <h4 className="text-sm font-semibold">
            قائمة عدم الرد (Do-Not-Reply Ignore List)
          </h4>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              value={newIgnorePhone}
              onChange={(e) => setNewIgnorePhone(e.target.value)}
              placeholder="رقم الهاتف (مثال: 2010xxxxxxxx)"
            />
            <Input
              value={newIgnoreLabel}
              onChange={(e) => setNewIgnoreLabel(e.target.value)}
              placeholder="ملاحظة / اسم (اختياري)"
            />
            <Button
              type="button"
              variant="outline"
              disabled={addingIgnore || !newIgnorePhone.trim()}
              onClick={() => void handleAddIgnore()}
              className="gap-1.5"
            >
              <Plus className="size-4" />
              إضافة لقائمة الاستثناء
            </Button>
          </div>

          {ignoreList.length > 0 && (
            <div className="divide-y rounded-lg border">
              {ignoreList.slice(0, 15).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-medium">{item.phoneNumber}</span>
                    {item.label && (
                      <span className="ms-2 text-muted-foreground">({item.label})</span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleRemoveIgnore(item.id)}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </WhatsAppSurfaceCard>
      )}

      {/* Proactive Overdue Sweeper One-Click Recipes */}
      {sweeperRecipes.length > 0 && (
        <WhatsAppSurfaceCard className="p-5 space-y-3">
          <div>
            <h4 className="text-sm font-semibold">
              رادار المتأخرات التلقائي (Proactive Overdue Sweeper)
            </h4>
            <p className="text-xs text-muted-foreground">
              فعّل مساعد المتأخرات لفحص المحادثات التي لم يُرد عليها، وتأخر الموظفين (SLA)، والليدز الساكتة، والطلبات المتأخرة.
            </p>
          </div>
          <div className="divide-y rounded-xl border">
            {sweeperRecipes.map((recipe) => (
              <div
                key={recipe.key}
                className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-semibold">{recipe.titleAr}</div>
                  <p className="text-muted-foreground">{recipe.descriptionAr}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={recipe.executionMode}
                    onValueChange={(v) =>
                      void handleToggleRecipe(
                        recipe,
                        recipe.enabled,
                        v as "AUTO" | "APPROVAL",
                      )
                    }
                  >
                    <SelectTrigger className="h-8 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="APPROVAL">بموافقة الأدمن</SelectItem>
                      <SelectItem value="AUTO">تنفيذ تلقائي</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant={recipe.enabled ? "default" : "outline"}
                    disabled={togglingRecipe === recipe.key}
                    onClick={() => void handleToggleRecipe(recipe, !recipe.enabled)}
                    className="h-8 text-xs"
                  >
                    {recipe.enabled ? "مفعّل" : "تفعيل"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </WhatsAppSurfaceCard>
      )}

      {/* Live Rule Simulator */}
      <WhatsAppSurfaceCard className="p-5 space-y-3">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold">
          <FlaskConical className="size-4 text-blue-500" />
          اختبر القواعد قبل الحفظ (Rule Simulator)
        </h4>
        <div className="grid gap-2 md:grid-cols-4">
          <Input
            value={simMessage}
            onChange={(e) => setSimMessage(e.target.value)}
            placeholder="نص رسالة العميل التجريبية..."
            className="md:col-span-2"
          />
          <Input
            value={simPhone}
            onChange={(e) => setSimPhone(e.target.value)}
            placeholder="رقم الهاتف (اختياري)"
          />
          <Button
            type="button"
            variant="secondary"
            disabled={simulating}
            onClick={() => void handleSimulate()}
            className="gap-1.5"
          >
            <FlaskConical className="size-4" />
            {simulating ? "جاري الاختبار..." : "اختبار القرار"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={simIsGroup}
              onChange={(e) => setSimIsGroup(e.target.checked)}
            />
            رسالة داخل جروب
          </label>
          {categories.length > 0 && (
            <Select value={simCategoryId} onValueChange={setSimCategoryId}>
              <SelectTrigger className="h-8 w-48 text-xs">
                <SelectValue placeholder="تصنيف العميل" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NONE">بدون تصنيف</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {simDecision && (
          <div
            className={`rounded-lg border p-3 text-xs ${
              simDecision.shouldSend
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                : simDecision.mode === "SHADOW" && simDecision.allow
                  ? "border-blue-500/30 bg-blue-500/10 text-blue-800 dark:text-blue-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200"
            }`}
          >
            <div className="font-semibold">
              القرار: {simDecision.action} ({simDecision.reasonCode})
            </div>
            <div className="mt-1">{simDecision.reasonLabelAr}</div>
          </div>
        )}
      </WhatsAppSurfaceCard>
    </div>
  );
};
