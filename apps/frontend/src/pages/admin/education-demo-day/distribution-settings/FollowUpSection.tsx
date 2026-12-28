import type { DistributionConfig, ValidationErrors } from "./types";
import { SettingsSection } from "./SettingsSection";
import { NumberField, SwitchRow } from "./SettingsFields";

export function FollowUpSection({
  config,
  isEn,
  onChange,
  errors,
}: {
  config: DistributionConfig;
  isEn: boolean;
  onChange: (patch: Partial<DistributionConfig>) => void;
  errors: ValidationErrors;
}) {
  const { sla, callCycle } = config;
  const setSla = (patch: Partial<DistributionConfig["sla"]>) => {
    onChange({ sla: { ...sla, ...patch } });
  };
  const setCallCycle = (patch: Partial<DistributionConfig["callCycle"]>) => {
    onChange({ callCycle: { ...callCycle, ...patch } });
  };

  return (
    <SettingsSection title={isEn ? "Follow-up" : "المتابعة"}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
          <SwitchRow
            label={isEn ? "Late contact alert" : "تنبيه لو العميل اتأخر"}
            checked={sla.enabled}
            onChange={(next) => setSla({ enabled: next })}
          />
          {sla.enabled ? (<>
          <NumberField
            label={isEn ? "First contact" : "ينبّه بعد"}
            value={sla.firstContactMinutes}
            onChange={(value) => setSla({ firstContactMinutes: value })}
            unit={isEn ? "min" : "دقيقة"}
          />
          <NumberField
            label={isEn ? "Auto move" : "ينتقل لزميل بعد"}
            value={sla.autoReassignMinutes}
            onChange={(value) => setSla({ autoReassignMinutes: value })}
            unit={isEn ? "min" : "دقيقة"}
            zeroLabel={isEn ? "Off" : "متوقف"}
            error={errors["sla.autoReassignMinutes"]}
          />
          <NumberField
            label={isEn ? "Max moves" : "أقصى عدد للنقل"}
            value={sla.maxAutoReassigns}
            onChange={(value) => setSla({ maxAutoReassigns: value })}
            unit={isEn ? "times" : "مرة"}
          />
          <SwitchRow
            label={isEn ? "Notify supervisors" : "إبلاغ المشرفين"}
            checked={sla.notifySupervisorOnBreach}
            onChange={(next) => setSla({ notifySupervisorOnBreach: next })}
          />
          </>) : null}
        </div>

        <div className="flex flex-wrap items-start gap-x-5 gap-y-3 border-t border-border/70 pt-3">
          <NumberField
            label={isEn ? "Max unanswered calls" : "أقصى محاولات بدون رد"}
            value={callCycle.maxCallsNoAnswer}
            onChange={(value) => setCallCycle({ maxCallsNoAnswer: value })}
            unit={isEn ? "attempts" : "محاولة"}
            zeroLabel={isEn ? "No limit" : "بدون حد"}
          />
          <NumberField
            label={isEn ? "Minutes between attempts" : "الفاصل بين المحاولات"}
            value={callCycle.intervalMinutes}
            onChange={(value) => setCallCycle({ intervalMinutes: value })}
            unit={isEn ? "min" : "دقيقة"}
          />
          <SwitchRow
            label={isEn ? "Cancel reason required" : "سبب الإلغاء مطلوب"}
            checked={callCycle.requireCancelReason}
            onChange={(next) => setCallCycle({ requireCancelReason: next })}
          />
        </div>
      </div>
    </SettingsSection>
  );
}
