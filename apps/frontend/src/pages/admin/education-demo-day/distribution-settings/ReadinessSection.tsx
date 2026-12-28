import type { DistributionConfig, FallbackMode, StaffMember, ValidationErrors } from "./types";
import { DAY_OPTIONS, FALLBACK_OPTIONS } from "./labels";
import { SettingsSection } from "./SettingsSection";
import { CheckLine, FieldError, NumberField, SelectField, SwitchRow, TextField } from "./SettingsFields";
import { StaffPicker } from "./StaffPicker";

export function ReadinessSection({
  config,
  staff,
  isEn,
  onChange,
  errors,
}: {
  config: DistributionConfig;
  staff: StaffMember[];
  isEn: boolean;
  onChange: (patch: Partial<DistributionConfig>) => void;
  errors: ValidationErrors;
}) {
  const workingHours = config.workingHours;
  const setWorkingHours = (patch: Partial<DistributionConfig["workingHours"]>) => {
    onChange({ workingHours: { ...workingHours, ...patch } });
  };

  const toggleDay = (day: string) => {
    const next = workingHours.days.includes(day)
      ? workingHours.days.filter((value) => value !== day)
      : [...workingHours.days, day];
    setWorkingHours({ days: next });
  };

  return (
    <SettingsSection title={isEn ? "Readiness" : "الجاهزية"}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-4">
          <SwitchRow
            label={isEn ? "Sticky owner" : "نفس الرقم يرجع لنفس الموظف"}
            checked={config.stickyOwnerEnabled}
            onChange={(next) => onChange({ stickyOwnerEnabled: next })}
          />
          {config.stickyOwnerEnabled ? (
            <NumberField
              label={isEn ? "Within" : "خلال"}
              value={config.stickyOwnerDays}
              onChange={(value) => onChange({ stickyOwnerDays: value })}
              unit={isEn ? "days" : "يوم"}
              min={1}
            />
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <SwitchRow
            label={isEn ? "Online only" : "المتصلين دلوقتي بس"}
            checked={config.respectOnlineStatus}
            onChange={(next) => onChange({ respectOnlineStatus: next })}
          />
          <SwitchRow
            label={isEn ? "HR shifts" : "اللي في شيفته بس"}
            checked={config.respectHrShifts}
            onChange={(next) => onChange({ respectHrShifts: next })}
          />
        </div>

        <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
          <SwitchRow
            label={isEn ? "Working hours" : "ساعات العمل"}
            checked={workingHours.enabled}
            onChange={(next) => setWorkingHours({ enabled: next })}
          />
          {workingHours.enabled ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {DAY_OPTIONS.map((day) => (
                  <CheckLine
                    key={day.value}
                    checked={workingHours.days.includes(day.value)}
                    onChange={() => toggleDay(day.value)}
                  >
                    {isEn ? day.en : day.ar}
                  </CheckLine>
                ))}
              </div>
              <div className="flex flex-wrap items-start gap-3">
                <TextField
                  label={isEn ? "From" : "من"}
                  type="time"
                  value={workingHours.start}
                  onChange={(value) => setWorkingHours({ start: value })}
                  error={errors["workingHours.start"]}
                  disabled={false}
                />
                <TextField
                  label={isEn ? "To" : "إلى"}
                  type="time"
                  value={workingHours.end}
                  onChange={(value) => setWorkingHours({ end: value })}
                  error={errors["workingHours.end"]}
                />
              </div>
            </>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
          <SelectField
            label={isEn ? "When nobody fits" : "لو مفيش حد مناسب"}
            value={config.fallbackMode}
            onChange={(value) => onChange({ fallbackMode: value as FallbackMode })}
            options={FALLBACK_OPTIONS.map((option) => ({
              value: option.value,
              label: isEn ? option.en : option.ar,
            }))}
            ariaLabel={isEn ? "Fallback mode" : "عند عدم توفر حد مناسب"}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">{isEn ? "Supervisors" : "المشرفون"}</span>
            <StaffPicker
              staff={staff}
              selectedIds={config.supervisorUserIds}
              isEn={isEn}
              onChange={(ids) => onChange({ supervisorUserIds: ids })}
              searchable
              ariaLabel={isEn ? "Supervisors" : "المشرفون"}
            />
            <FieldError message={errors["fallbackMode.supervisorUserIds"]} />
          </div>
        </div>
      </div>
    </SettingsSection>
  );
}
