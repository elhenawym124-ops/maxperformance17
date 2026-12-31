import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Zap, Sparkles, Gauge, Scale, Brain, Cpu, Flame, PenLine, Save, X, Loader2, ChevronDown, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface AgentSettingsTabProps {
  editing: boolean;
  draftName: string;
  setDraftName: (val: string) => void;
  draftDescription: string;
  setDraftDescription: (val: string) => void;
  draftConfig: Record<string, any>;
  setDraftConfig: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  modelPolicy?: Record<string, any> | null;
  draftFiles: Record<string, string>;
  setDraftFiles: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  personaIsCustom?: boolean;
  agentId?: string;
  agentIcon?: string;
  onEdit?: () => void;
  profileSaving?: boolean;
  hasUnsavedChanges?: boolean;
  onSave?: () => void;
  onDiscard?: () => void;
}

function parseBoolOption(val: unknown, fallback: boolean): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const low = val.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(low)) return true;
    if (["false", "0", "no", "off"].includes(low)) return false;
  }
  return fallback;
}

export default function AgentSettingsTab({
  editing,
  draftName,
  setDraftName,
  draftDescription,
  setDraftDescription,
  draftConfig,
  setDraftConfig,
  modelPolicy,
  draftFiles,
  setDraftFiles,
  personaIsCustom = true,
  onEdit,
  profileSaving = false,
  hasUnsavedChanges = false,
  onSave,
  onDiscard,
}: AgentSettingsTabProps) {
  const { t } = useTranslation();
  const [perfOpen, setPerfOpen] = useState(false);

  const toneOptions = [
    { key: "friendly", label: t("agentProfiles.settings.toneFriendly", "ودود") },
    { key: "formal", label: t("agentProfiles.settings.toneFormal", "رسمي") },
    { key: "concise", label: t("agentProfiles.settings.toneConcise", "مختصر") },
    { key: "detailed", label: t("agentProfiles.settings.toneDetailed", "مفصل") },
  ];

  const reasoningOptions = [
    {
      key: "adaptive",
      label: t("agentProfiles.settings.reasoningAdaptive", "ذكي تلقائي (Adaptive)"),
      desc: t("agentProfiles.settings.reasoningAdaptiveDesc", "يتكيف تلقائياً مع صعوبة الرسالة: سريع للأسئلة البسيطة، ويفعّل التفكير للشكاوى والمرتجعات والعمليات المعقدة"),
      icon: Sparkles,
      badge: "موصى به",
    },
    {
      key: "none",
      label: t("agentProfiles.settings.reasoningNone", "فوري (بدون تفكير)"),
      desc: t("agentProfiles.settings.reasoningNoneDesc", "إيقاف التفكير تماماً - استجابة فائقة السرعة (< ثانية واحدة) لخدمة العملاء والردود المباشرة"),
      icon: Zap,
      badge: "بدون استهلاك",
    },
    {
      key: "minimal",
      label: t("agentProfiles.settings.reasoningMinimal", "تدقيق خاطف"),
      desc: t("agentProfiles.settings.reasoningMinimalDesc", "استدلال خفيف جداً لتصنيف النوايا والتحقق السريع من المدخلات بدون استهلاك توكنز"),
      icon: Sparkles,
      badge: "استهلاك ضئيل",
    },
    {
      key: "low",
      label: t("agentProfiles.settings.reasoningLow", "تفكير سريع وموجز"),
      desc: t("agentProfiles.settings.reasoningLowDesc", "تفكير موجز للتحقق من المنتجات، بيانات الشحن، والأسئلة الشائعة"),
      icon: Gauge,
      badge: "استهلاك منخفض",
    },
    {
      key: "medium",
      label: t("agentProfiles.settings.reasoningMedium", "تفكير متزن"),
      desc: t("agentProfiles.settings.reasoningMediumDesc", "استدلال متوازن للقرارات متعددة الخطوات وفحص الخصومات وسياسات الاسترجاع"),
      icon: Scale,
      badge: "استهلاك متوسط",
    },
    {
      key: "high",
      label: t("agentProfiles.settings.reasoningHigh", "استدلال عميق"),
      desc: t("agentProfiles.settings.reasoningHighDesc", "تحليل منطقي مكثف وحسابات دقيقة للميديا باير، نسب العائد، ومطابقة البيانات المعقدة"),
      icon: Brain,
      badge: "استهلاك مرتفع",
    },
    {
      key: "xhigh",
      label: t("agentProfiles.settings.reasoningXHigh", "استدلال فائق"),
      desc: t("agentProfiles.settings.reasoningXHighDesc", "سلاسل تفكير موسعة لحل النزاعات المالية، تسوية المخزون المتشابك، وتخطيط مسارات العمل"),
      icon: Cpu,
      badge: "استهلاك عالٍ",
    },
    {
      key: "max",
      label: t("agentProfiles.settings.reasoningMax", "أقصى استدلال منطقي"),
      desc: t("agentProfiles.settings.reasoningMaxDesc", "أقصى ميزانية استدلال ممكنة للنموذج - مخصص للتدقيق المالي الشامل والعمليات الحساسة"),
      icon: Flame,
      badge: "أقصى استهلاك",
    },
  ];

  const currentToneKey = draftConfig.soul_tone || "friendly";
  const currentToneLabel = toneOptions.find((o) => o.key === currentToneKey)?.label || currentToneKey;

  const customerReasoningKey = String(
    draftConfig.customer_reasoning_effort ||
      draftConfig.reasoning_effort ||
      modelPolicy?.customer_reasoning_effort ||
      modelPolicy?.reasoning_effort ||
      modelPolicy?.thinking ||
      "adaptive",
  );
  const managerReasoningKey = String(
    draftConfig.manager_reasoning_effort ||
      draftConfig.reasoning_effort ||
      modelPolicy?.manager_reasoning_effort ||
      modelPolicy?.reasoning_effort ||
      modelPolicy?.thinking ||
      "medium",
  );
  const customerReasoningOpt = reasoningOptions.find((o) => o.key === customerReasoningKey) || reasoningOptions[0];
  const managerReasoningOpt = reasoningOptions.find((o) => o.key === managerReasoningKey) || reasoningOptions[4];

  const parallelToolCalls = parseBoolOption(
    draftConfig.parallel_tool_calls ?? modelPolicy?.parallel_tool_calls,
    true,
  );
  const toolLoadingMode = String(
    draftConfig.tool_loading_mode || modelPolicy?.tool_loading_mode || "auto",
  );
  const visualMatchVision = parseBoolOption(
    draftConfig.visual_match_vision ?? modelPolicy?.visual_match_vision,
    true,
  );
  const autoFlagUnbacked = parseBoolOption(
    draftConfig.auto_flag_unbacked_promise ?? modelPolicy?.auto_flag_unbacked_promise,
    true,
  );
  const tokenBudgetValue = draftConfig.token_budget ?? modelPolicy?.token_budget ?? "";

  const toolModeLabels: Record<string, string> = {
    auto: "تلقائي (on-demand فوق 30 أداة)",
    on_demand: "عند الطلب دائماً",
    eager: "تحميل كل الأدوات",
  };

  const handleToneChange = (key: string) => {
    setDraftConfig((prev) => ({ ...prev, soul_tone: key }));
  };

  const handleCustomerReasoningChange = (key: string) => {
    setDraftConfig((prev) => ({ ...prev, customer_reasoning_effort: key }));
  };

  const handleManagerReasoningChange = (key: string) => {
    setDraftConfig((prev) => ({ ...prev, manager_reasoning_effort: key }));
  };

  const handleBoolConfigChange = (key: string, value: boolean) => {
    setDraftConfig((prev) => ({ ...prev, [key]: value }));
  };

  const handleTokenBudgetChange = (raw: string) => {
    setDraftConfig((prev) => {
      const next = { ...prev };
      const trimmed = raw.trim();
      if (!trimmed) {
        delete next.token_budget;
      } else {
        const parsed = Number(trimmed);
        next.token_budget = Number.isFinite(parsed) ? Math.round(parsed) : trimmed;
      }
      return next;
    });
  };

  const handleCustomInstructionsChange = (val: string) => {
    setDraftFiles((prev) => ({ ...prev, "PERSONA.md": val }));
  };

  const handleMerchantRulesChange = (val: string) => {
    setDraftFiles((prev) => ({ ...prev, "MERCHANT_RULES.md": val }));
  };

  const merchantRulesText = (draftFiles["MERCHANT_RULES.md"] || "").trim();

  return (
    <div className="max-w-3xl space-y-4 sm:space-y-6">
      {!editing && onEdit && (
        <div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={onEdit}
          >
            <PenLine className="size-3.5" />
            {t("agentProfiles.settings.edit", "تعديل")}
          </Button>
        </div>
      )}
      {editing && onSave && onDiscard && (
        <div className="flex items-center gap-2 lg:hidden">
          <Button
            size="sm"
            className="h-8 px-2.5 text-xs"
            onClick={onSave}
            disabled={profileSaving || !hasUnsavedChanges}
          >
            {profileSaving ? (
              <Loader2 className="ms-1 size-3.5 animate-spin" />
            ) : (
              <Save className="ms-1 size-3.5" />
            )}
            <span>
              {profileSaving
                ? t("agentProfiles.header.saving", "جارٍ الحفظ...")
                : t("agentProfiles.header.save", "حفظ")}
            </span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2 text-xs"
            onClick={onDiscard}
            disabled={profileSaving}
          >
            <X className="ms-1 size-3.5" />
            <span>{t("agentProfiles.header.discard", "تراجع")}</span>
          </Button>
        </div>
      )}
      {/* ── Settings Form ── */}
      <div className="rounded-xl border border-border/60 bg-card p-3.5 sm:p-5 space-y-4 sm:space-y-5 shadow-sm">
        {!editing ? (
          <div className="space-y-4 sm:space-y-5">
            {/* اسم الوكيل */}
            <div>
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                {t("agentProfiles.settings.agentName", "اسم الوكيل")}
              </label>
              <p className={`text-sm font-medium ${draftName ? "text-foreground" : "text-muted-foreground/40 italic"}`}>
                {draftName || "…"}
              </p>
            </div>

            <hr className="border-t border-border/40" />

            {/* وصف الوكيل ودوره */}
            <div>
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                {t("agentProfiles.settings.description", "وصف الوكيل ودوره")}
              </label>
              <p className={`text-sm leading-relaxed ${draftDescription ? "text-foreground/90" : "text-muted-foreground/40 italic"}`}>
                {draftDescription || "…"}
              </p>
            </div>

            <hr className="border-t border-border/40" />

            {/* أسلوب ونبرة الرد */}
            <div>
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                {t("agentProfiles.settings.tone", "نبرة الرد")}
              </label>
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-primary/10 text-primary">
                {currentToneLabel}
              </span>
            </div>

            <hr className="border-t border-border/40" />

            {/* مستوى التفكير والاستدلال (مفصول بين العملاء والمدير) */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t("agentProfiles.settings.reasoningTitle", "مستوى التفكير والاستدلال")}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="rounded-lg border border-border/50 bg-muted/20 p-2.5">
                  <p className="text-[11px] text-muted-foreground mb-1">قنوات العملاء (واتساب / ماسنجر / الموقع)</p>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                    <customerReasoningOpt.icon className="size-3.5" />
                    <span>{customerReasoningOpt.label}</span>
                  </span>
                </div>
                <div className="rounded-lg border border-border/50 bg-muted/20 p-2.5">
                  <p className="text-[11px] text-muted-foreground mb-1">شات المدير (لوحة التحكم والديسكتوب)</p>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                    <managerReasoningOpt.icon className="size-3.5" />
                    <span>{managerReasoningOpt.label}</span>
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/40">
                  أدوات متوازية: <strong className="text-foreground">{parallelToolCalls ? "مفعّل" : "معطّل"}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/40">
                  تحميل الأدوات: <strong className="text-foreground">{toolModeLabels[toolLoadingMode] || toolLoadingMode}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/40">
                  مقارنة الصور البصرية: <strong className="text-foreground">{visualMatchVision ? "مفعّل" : "معطّل"}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/40">
                  حماية الوعود البشرية: <strong className="text-foreground">{autoFlagUnbacked ? "مفعّل" : "معطّل"}</strong>
                </span>
                {tokenBudgetValue ? (
                  <span className="px-2 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/40">
                    ميزانية السياق: <strong className="text-foreground font-mono">{Number(tokenBudgetValue).toLocaleString("en-US")}</strong>
                  </span>
                ) : null}
              </div>
            </div>

            <hr className="border-t border-border/40" />

            {/* قواعد المتجر الخاصة (طبقة منفصلة محفوظة عند تحديث القالب) */}
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {t("agentProfiles.settings.merchantRulesLabel", "قواعد متجرك الخاصة")}
                </label>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-primary/10 text-primary">
                  {t("agentProfiles.settings.merchantRulesPreservedBadge", "محفوظة مع تحديثات القالب")}
                </span>
              </div>
              {merchantRulesText ? (
                <p className="text-sm whitespace-pre-wrap leading-relaxed text-foreground/90">
                  {draftFiles["MERCHANT_RULES.md"]}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground/40 italic">
                  {t("agentProfiles.settings.merchantRulesNone", "لا توجد قواعد مخصصة بعد — أضف سياسات متجرك الخاصة هنا دون المساس بتعليمات القالب")}
                </p>
              )}
            </div>

            <hr className="border-t border-border/40" />

            {/* التعليمات والتوجيهات الخاصة بالمتجر */}
            <div>
              <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">
                {t("agentProfiles.settings.personaLabel", "تعليمات وتوجيهات خاصة بالمتجر")}
              </label>
              {personaIsCustom ? (
                <p className="text-sm whitespace-pre-wrap leading-relaxed text-foreground/90">
                  {draftFiles["PERSONA.md"] || "…"}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground/40 italic">
                  {t("agentProfiles.settings.personaNone", "لا توجد تعليمات خاصة — الشخصية الأساسية من القالب")}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4 sm:space-y-5">
            {/* اسم الوكيل */}
            <div>
              <label htmlFor="agent-name-input" className="block text-xs font-semibold text-foreground mb-1.5">
                {t("agentProfiles.settings.agentName", "اسم الوكيل")}
              </label>
              <Input
                id="agent-name-input"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={t("agentProfiles.settings.agentNamePlaceholder", "أدخل اسم الوكيل")}
                className="h-10 sm:h-9 text-base sm:text-sm"
              />
            </div>

            <hr className="border-t border-border/40" />

            {/* وصف الوكيل */}
            <div>
              <label htmlFor="agent-desc-input" className="block text-xs font-semibold text-foreground mb-1.5">
                {t("agentProfiles.settings.description", "وصف الوكيل ودوره")}
              </label>
              <Input
                id="agent-desc-input"
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                placeholder={t("agentProfiles.settings.descriptionPlaceholder", "وصف مختصر للوكيل ودوره في المتجر")}
                className="h-10 sm:h-9 text-base sm:text-sm"
              />
            </div>

            <hr className="border-t border-border/40" />

            {/* نبرة الرد */}
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                {t("agentProfiles.settings.tone", "نبرة الرد")}
              </label>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 bg-muted/40 p-1 rounded-lg w-full sm:w-fit border border-border/40">
                {toneOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`px-3 py-2 sm:py-1.5 min-h-[38px] sm:min-h-[32px] rounded-md text-xs font-medium transition-all cursor-pointer flex items-center justify-center ${
                      currentToneKey === opt.key
                        ? "bg-background text-foreground shadow-sm font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    onClick={() => handleToneChange(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
              </div>
            </div>

            <hr className="border-t border-border/40" />

            {/* مستوى التفكير والاستدلال — قنوات العملاء */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  {t("agentProfiles.settings.customerReasoningTitle", "مستوى التفكير — قنوات العملاء (واتساب / ماسنجر / الموقع)")}
                </label>
                <p className="text-[11px] text-muted-foreground mb-2">
                  يُطبق على ردود الوكيل مع العملاء. «تفكير سريع وموجز» (low) أو «متزن» (medium) يضمن دقة السياسات والأدوات مع استجابة سريعة.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 w-full">
                  {reasoningOptions.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = customerReasoningKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className={`p-2.5 rounded-lg border text-start transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary/30"
                            : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                        }`}
                        onClick={() => handleCustomerReasoningChange(opt.key)}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Icon className={`size-3.5 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                            <span className={`text-xs font-semibold truncate ${isSelected ? "text-primary" : "text-foreground"}`}>
                              {opt.label}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                            {opt.badge}
                          </span>
                        </div>
                        <p className="text-[0.7rem] text-muted-foreground leading-snug">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* مستوى التفكير — شات المدير */}
              <div className="rounded-lg border border-border/60 bg-muted/15 p-3">
                <label className="block text-xs font-semibold text-foreground mb-1">
                  {t("agentProfiles.settings.managerReasoningTitle", "مستوى التفكير — شات المدير (لوحة التحكم وتطبيق الديسكتوب)")}
                </label>
                <p className="text-[11px] text-muted-foreground mb-2">
                  مستقل عن قنوات العملاء — يتيح استدلالاً أعمق عند المراجعة والتحليل بدون زيادة زمن الرد على العملاء.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {reasoningOptions.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = managerReasoningKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleManagerReasoningChange(opt.key)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-all cursor-pointer ${
                          isSelected
                            ? "border-primary bg-primary/10 text-primary font-semibold"
                            : "border-border/60 bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Icon className="size-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* إعدادات الأداء والقدرات المتقدمة */}
              <div className="rounded-lg border border-border/60 bg-muted/10">
                <button
                  type="button"
                  onClick={() => setPerfOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-semibold text-foreground cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="size-3.5 text-primary" />
                    إعدادات الأداء والقدرات المتقدمة (DeepSeek V4)
                  </span>
                  <ChevronDown className={`size-4 text-muted-foreground transition-transform ${perfOpen ? "rotate-180" : ""}`} />
                </button>
                {perfOpen && (
                  <div className="border-t border-border/50 px-3 py-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-foreground mb-1">وضع تحميل الأدوات</label>
                        <select
                          value={toolLoadingMode}
                          onChange={(e) => setDraftConfig((prev) => ({ ...prev, tool_loading_mode: e.target.value }))}
                          className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
                        >
                          <option value="auto">تلقائي (on-demand فوق 30 أداة في شات المدير)</option>
                          <option value="on_demand">عند الطلب دائماً (أعلى دقة وتوفير توكن)</option>
                          <option value="eager">تحميل كل الأدوات دفعة واحدة</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-foreground mb-1">ميزانية السياق (اختياري — توكن)</label>
                        <Input
                          type="number"
                          min={4000}
                          step={4000}
                          value={tokenBudgetValue}
                          onChange={(e) => handleTokenBudgetChange(e.target.value)}
                          placeholder="تلقائي (120000 لـ DeepSeek Flash)"
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <label className="flex items-start gap-2 rounded-md border border-border/60 bg-background p-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={parallelToolCalls}
                          onChange={(e) => handleBoolConfigChange("parallel_tool_calls", e.target.checked)}
                        />
                        <span>
                          <strong className="block text-foreground">أدوات متوازية</strong>
                          <span className="text-[11px] text-muted-foreground">تنفيذ أكثر من أداة في نفس اللفة</span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 rounded-md border border-border/60 bg-background p-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={visualMatchVision}
                          onChange={(e) => handleBoolConfigChange("visual_match_vision", e.target.checked)}
                        />
                        <span>
                          <strong className="block text-foreground">مقارنة الصور البصرية</strong>
                          <span className="text-[11px] text-muted-foreground">إرفاق صور المنتجات المرشحة للموديل</span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 rounded-md border border-border/60 bg-background p-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={autoFlagUnbacked}
                          onChange={(e) => handleBoolConfigChange("auto_flag_unbacked_promise", e.target.checked)}
                        />
                        <span>
                          <strong className="block text-foreground">حماية الوعود البشرية</strong>
                          <span className="text-[11px] text-muted-foreground">تنبيه تلقائي لو وعد بمتابعة بدون تصعيد</span>
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <hr className="border-t border-border/40" />

            {/* قواعد المتجر الخاصة (طبقة منفصلة محفوظة عند تحديث القالب) */}
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <label htmlFor="merchant-rules-input" className="block text-xs font-semibold text-foreground">
                  {t("agentProfiles.settings.merchantRulesLabel", "قواعد متجرك الخاصة")}
                </label>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-primary/10 text-primary">
                  {t("agentProfiles.settings.merchantRulesPreservedBadge", "محفوظة مع تحديثات القالب")}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mb-1.5 leading-relaxed">
                {t("agentProfiles.settings.merchantRulesHint", "تُضاف هذه القواعد فوق القالب الأساسي وتبقى محفوظة تلقائياً عند ترقية الوكيل لإصدارات أحدث.")}
              </p>
              <Textarea
                id="merchant-rules-input"
                value={draftFiles["MERCHANT_RULES.md"] || ""}
                onChange={(e) => handleMerchantRulesChange(e.target.value)}
                placeholder={t("agentProfiles.settings.merchantRulesPlaceholder", "مثال: الاستبدال متاح خلال 14 يوم بدون رسوم إضافية — يمنع تعديل الأسعار — عند السؤال عن الشحن استعلم من الأداة أولاً...")}
                className="text-base sm:text-sm min-h-[120px] sm:min-h-[130px] resize-y leading-relaxed"
              />
            </div>

            <hr className="border-t border-border/40" />

            {/* التعليمات والتوجيهات الخاصة بالمتجر */}
            <div>
              <label htmlFor="custom-instructions-input" className="block text-xs font-semibold text-foreground mb-1.5">
                {t("agentProfiles.settings.personaLabel", "تعليمات وتوجيهات خاصة بالمتجر")}
              </label>
              <Textarea
                id="custom-instructions-input"
                value={personaIsCustom ? draftFiles["PERSONA.md"] || "" : ""}
                onChange={(e) => handleCustomInstructionsChange(e.target.value)}
                placeholder={t("agentProfiles.settings.personaPlaceholder", "اكتب أي توجيهات إضافية تريد من الوكيل الالتزام بها (مثال: ركز على العروض، لا تعرض تقسيط، كلم العميل بلباقة...)")}
                className="text-base sm:text-sm min-h-[120px] sm:min-h-[130px] resize-y leading-relaxed"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
