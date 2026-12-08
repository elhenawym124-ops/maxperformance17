import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../../services/apiClient";
import { Zap, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  AutomationEventSettingsCard,
  OrderStatusDefinition,
  EventSettings,
} from "./automation/AutomationEventSettingsCard";
import {
  AutomationRuleForm,
  AutomationRuleFormData,
} from "./automation/AutomationRuleForm";
import {
  AutomationRulesList,
  AutoChangeRule,
} from "./automation/AutomationRulesList";

interface ApiOrderStatus extends OrderStatusDefinition {
  statusType?: string;
  mapsToSystem?: string | null;
  isSystemStatus?: boolean;
  isActive?: boolean;
}

const ALLOWED_RULE_STATUS_TYPES = new Set(["order", "shipping", "preparation"]);

// Mirrors apps/backend/utils/orderStatusEnum.js VALID_ORDER_STATUS_ENUM (excluding TRASH)
// so every option rendered in AutomationRuleForm is guaranteed accepted by POST /order-status-rules.
const VALID_RULE_SYSTEM_STATUSES = new Set([
  "PENDING",
  "CONFIRMED",
  "SCHEDULED",
  "READY_FOR_PROCESSING",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "DUPLICATE_ORDER",
  "REFUNDED",
  "RETURNED",
  "PARTIALLY_RETURNED",
  "EXCHANGED",
  "PARTIALLY_REFUNDED",
  "WOO_TAGHEZ",
  "DRAFT",
  "READY_TO_SHIP",
  "ON_HOLD",
  "NOT_SHIPPED",
  "OUT_FOR_DELIVERY",
  "LOST",
  "PENDING_PREPARATION",
  "PREPARING",
  "READY",
  "QUALITY_CHECK",
  "PACKAGED",
  "ON_HOLD_PREP",
  "PARTIALLY_DELIVERED",
  "STOCK_SHORTAGE",
  "SHORTAGE_FAILED",
  "PENDING_CANCELLATION",
]);

const TIME_UNITS = [
  { value: "Minutes" },
  { value: "Hours" },
  { value: "Days" },
];

const DEFAULT_STATUSES: OrderStatusDefinition[] = [
  { code: "PENDING", name: "قيد الانتظار", color: "var(--color-warning)" },
  { code: "CONFIRMED", name: "مؤكد", color: "var(--color-info)" },
  { code: "PROCESSING", name: "قيد التجهيز", color: "var(--color-primary)" },
  { code: "SHIPPED", name: "تم الشحن", color: "var(--color-info)" },
  { code: "DELIVERED", name: "تم التوصيل", color: "var(--color-success)" },
  { code: "CANCELLED", name: "ملغي", color: "var(--color-destructive)" },
  { code: "ON_HOLD", name: "معلق", color: "var(--color-warning)" },
];

export default function OrderStatusAutomationPage() {
  const { t } = useTranslation();
  const [rules, setRules] = useState<AutoChangeRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [form, setForm] = useState<AutomationRuleFormData>({
    fromStatus: "",
    toStatus: "",
    waitTime: "30",
    timeUnit: "Minutes",
  });

  const [eventSettings, setEventSettings] = useState<EventSettings>({
    printAutomationEnabled: false,
    printAutomationStatus: "",
    turboAutomationEnabled: false,
    turboAutomationStatus: "",
  });
  const [loadingSettings, setLoadingSettings] = useState(false);

  const [statuses, setStatuses] = useState<OrderStatusDefinition[]>(DEFAULT_STATUSES);
  const [ruleStatuses, setRuleStatuses] = useState<OrderStatusDefinition[]>(DEFAULT_STATUSES);

  // Fetch all store statuses once, then derive order-only and rule-eligible lists
  const fetchStatuses = useCallback(async () => {
    try {
      const res = await apiClient.get("/order-status");
      const rawData: ApiOrderStatus[] =
        res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];

      if (rawData.length === 0) {
        return;
      }

      const activeStatuses: ApiOrderStatus[] = rawData
        .filter(
          (s): s is ApiOrderStatus =>
            Boolean(s) &&
            typeof s.code === "string" &&
            s.code.trim().length > 0 &&
            s.isActive !== false
        )
        .map((s) => ({
          ...s,
          code: s.code.trim(),
          statusType:
            typeof s.statusType === "string" ? s.statusType.trim().toLowerCase() : "",
        }));

      const deduplicateByCode = (list: ApiOrderStatus[]): OrderStatusDefinition[] => {
        const seenCodes = new Set<string>();
        const deduped: OrderStatusDefinition[] = [];
        for (const status of list) {
          const normalizedCode = status.code.toUpperCase();
          if (seenCodes.has(normalizedCode)) continue;
          seenCodes.add(normalizedCode);
          deduped.push(status);
        }
        return deduped;
      };

      // Order-only statuses for event-based automation (Print / Turbo), deduplicated by code
      const orderStatuses = deduplicateByCode(
        activeStatuses.filter((s) => s.statusType === "order")
      );

      // Rule-eligible statuses: order + shipping + preparation (excluding TRASH & payment).
      // Mirrors backend orderStatusRuleController.validateStatusCandidate: code itself must be
      // a valid system OrderStatus enum or map to one via mapsToSystem.
      const eligibleRuleCandidates = activeStatuses.filter((s) => {
        const normalizedCode = s.code.toUpperCase();
        if (normalizedCode === "TRASH") return false;
        if (!s.statusType || !ALLOWED_RULE_STATUS_TYPES.has(s.statusType)) return false;
        const normalizedMapping =
          typeof s.mapsToSystem === "string" ? s.mapsToSystem.trim().toUpperCase() : "";
        const isValidSystemCode = VALID_RULE_SYSTEM_STATUSES.has(normalizedCode);
        const hasValidSystemMapping =
          normalizedMapping.length > 0 && VALID_RULE_SYSTEM_STATUSES.has(normalizedMapping);
        return isValidSystemCode || hasValidSystemMapping;
      });

      // Deduplicate by code with order statuses always taking priority over other types
      const prioritizedCandidates = [
        ...eligibleRuleCandidates.filter((s) => s.statusType === "order"),
        ...eligibleRuleCandidates.filter((s) => s.statusType !== "order"),
      ];

      const dedupedRuleStatuses = deduplicateByCode(prioritizedCandidates);

      if (orderStatuses.length > 0) {
        setStatuses(orderStatuses);
      }
      if (dedupedRuleStatuses.length > 0) {
        setRuleStatuses(dedupedRuleStatuses);
      }
    } catch (err) {
      console.error("Failed to fetch order statuses", err);
    }
  }, []);

  const fetchRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/order-status-rules");
      const data = res.data?.data || res.data;
      setRules(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to fetch rules", err);
      toast.error(t("orders.automationLoadError") || "حدث خطأ أثناء تحميل القواعد");
    } finally {
      setLoading(false);
    }
  }, [t]);

  const fetchSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res = await apiClient.get("/settings/company");
      if (res.data?.success && res.data?.data?.settings) {
        const companySettings = res.data.data.settings;
        setEventSettings({
          printAutomationEnabled: companySettings.printAutomationEnabled || false,
          printAutomationStatus: companySettings.printAutomationStatus || "",
          turboAutomationEnabled: companySettings.turboAutomationEnabled || false,
          turboAutomationStatus: companySettings.turboAutomationStatus || "",
        });
      }
    } catch (err) {
      console.error("Failed to fetch company settings", err);
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  useEffect(() => {
    fetchStatuses();
    fetchRules();
    fetchSettings();
  }, [fetchStatuses, fetchRules, fetchSettings]);

  const handleUpdateSetting = async (key: string, value: any) => {
    const updated = { ...eventSettings, [key]: value };
    setEventSettings(updated);
    try {
      await apiClient.put("/settings/company", {
        settings: { [key]: value },
      });
      toast.success(t("common.savedSuccessfully") || "تم الحفظ بنجاح");
    } catch (err) {
      console.error("Failed to update setting", err);
      toast.error(t("common.error") || "حدث خطأ غير متوقع");
    }
  };

  const handleCreate = async () => {
    if (!form.fromStatus || !form.toStatus || !form.waitTime) {
      toast.error(t("orders.automationFillAllFields") || "يرجى تعبئة جميع الحقول");
      return;
    }
    if (form.fromStatus.trim().toUpperCase() === form.toStatus.trim().toUpperCase()) {
      toast.error(t("orders.automationSameStatus") || "الحالة القديمة يجب أن تكون مختلفة عن الجديدة");
      return;
    }

    setSaving(true);
    try {
      const res = await apiClient.post("/order-status-rules", {
        fromStatus: form.fromStatus,
        toStatus: form.toStatus,
        waitTime: parseInt(form.waitTime, 10),
        timeUnit: form.timeUnit,
      });

      const newRule = res.data?.data || res.data;
      if (newRule && newRule.id) {
        setRules((prev) => [newRule, ...prev]);
        setForm({ fromStatus: "", toStatus: "", waitTime: "30", timeUnit: "Minutes" });
        toast.success(t("orders.automationCreateSuccess") || "تم إنشاء القاعدة بنجاح");
      }
    } catch (err: any) {
      console.error("Failed to create rule", err);
      toast.error(
        err?.response?.data?.message || err?.message || t("orders.automationCreateError") || "حدث خطأ أثناء إنشاء القاعدة"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await apiClient.delete(`/order-status-rules/${id}`);
      setRules((prev) => prev.filter((r) => r.id !== id));
      toast.success(t("orders.automationDeleteSuccess") || "تم حذف القاعدة بنجاح");
    } catch (err) {
      console.error("Failed to delete rule", err);
      toast.error(t("orders.automationDeleteError") || "حدث خطأ أثناء حذف القاعدة");
    } finally {
      setDeletingId(null);
    }
  };

  const findStatusByCode = (code: string) => {
    if (typeof code !== "string" || !code.trim()) return undefined;
    const trimmed = code.trim();
    const normalized = trimmed.toUpperCase();
    const matches = (s: OrderStatusDefinition) =>
      typeof s?.code === "string" &&
      (s.code === trimmed || s.code.trim().toUpperCase() === normalized);
    return ruleStatuses.find(matches) || statuses.find(matches);
  };

  const getStatusName = (code: string) => {
    if (typeof code !== "string" || !code.trim()) return "";
    const trimmed = code.trim();
    const statusKey = `orders.${trimmed.toLowerCase()}`;
    const translated = t(statusKey);
    return translated !== statusKey
      ? translated
      : findStatusByCode(trimmed)?.name || trimmed;
  };

  const getStatusColor = (code: string) => {
    return findStatusByCode(code)?.color || "#6B7280";
  };

  const formatWaitTime = (waitTime: number, timeUnit: string) => {
    const unitKey = `orders.timeUnit${timeUnit}`;
    return `${waitTime || 0} ${t(unitKey) || timeUnit}`;
  };

  useEffect(() => {
    document.title = `${t("orders.automationTitle") || "أتمتة الحالات"} | ${t("common.maxp") || "MaxP"}`;
  }, [t]);

  return (
    <div className="flex flex-col p-4 sm:p-6 max-w-6xl mx-auto w-full space-y-5" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-foreground">
              {t("orders.automationTitle") || "أتمتة حالات الطلبات"}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t("orders.automationSubtitle") || "قواعد ذكية لتغيير حالات الطلبات تلقائياً وفق جدول زمني وأحداث التشغيل"}
            </p>
          </div>
        </div>

        <Link
          to="/orders/automation/reports"
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-semibold text-foreground transition-all hover:bg-muted active:scale-95 shadow-2xs"
        >
          <BarChart3 className="h-4 w-4 text-primary" />
          <span>{t("orders.automationReportsTitle", "تقارير الأتمتة")}</span>
        </Link>
      </div>

      {/* Event-Based Automation Section */}
      <AutomationEventSettingsCard
        eventSettings={eventSettings}
        statuses={statuses}
        loadingSettings={loadingSettings}
        onUpdateSetting={handleUpdateSetting}
        getStatusName={getStatusName}
      />

      {/* Rules Grid: Form (1 col) + Rules List (2 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-1">
          <AutomationRuleForm
            form={form}
            setForm={setForm}
            statuses={ruleStatuses}
            saving={saving}
            onCreate={handleCreate}
            getStatusName={getStatusName}
            getStatusColor={getStatusColor}
            timeUnits={TIME_UNITS}
          />
        </div>

        <div className="lg:col-span-2">
          <AutomationRulesList
            rules={rules}
            loading={loading}
            deletingId={deletingId}
            onDelete={handleDelete}
            getStatusName={getStatusName}
            getStatusColor={getStatusColor}
            formatWaitTime={formatWaitTime}
          />
        </div>
      </div>
    </div>
  );
}
