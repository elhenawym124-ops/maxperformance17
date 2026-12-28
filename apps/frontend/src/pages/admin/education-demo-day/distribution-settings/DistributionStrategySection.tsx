import type { BranchOption, DistributionConfig, StaffMember } from "./types";
import { STRATEGY_OPTIONS } from "./labels";
import { SettingsSection } from "./SettingsSection";
import { StaffPicker } from "./StaffPicker";
import { SwitchRow } from "./SettingsFields";

export function DistributionStrategySection({
  config,
  staff,
  branches,
  isEn,
  onChange,
}: {
  config: DistributionConfig;
  staff: StaffMember[];
  branches: BranchOption[];
  isEn: boolean;
  onChange: (patch: Partial<DistributionConfig>) => void;
}) {
  const setBranchUsers = (branchId: string, userIds: string[]) => {
    const next = { ...config.branchAssignees };
    if (userIds.length > 0) next[branchId] = userIds;
    else delete next[branchId];
    onChange({ branchAssignees: next });
  };

  return (
    <SettingsSection title={isEn ? "Distribution" : "التوزيع"}>
      <div className="flex flex-col gap-3">
        <SwitchRow
          label={isEn ? "Auto distribution enabled" : "تشغيل التوزيع التلقائي"}
          checked={config.enabled}
          onChange={(next) => onChange({ enabled: next })}
        />

        <div role="radiogroup" aria-label={isEn ? "Strategy" : "الاستراتيجية"} className="flex flex-col">
          {STRATEGY_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer items-center gap-2 border-t border-border/70 py-2 text-xs text-foreground first:border-t-0"
            >
              <input
                type="radio"
                name="distribution-strategy"
                value={option.value}
                checked={config.strategy === option.value}
                onChange={() => onChange({ strategy: option.value })}
                className="size-3.5 accent-primary"
              />
              <span className={config.strategy === option.value ? "font-semibold" : ""}>
                {isEn ? option.en : option.ar}
              </span>
            </label>
          ))}
        </div>

        {config.strategy === "BRANCH_ROUND_ROBIN" ? (
          <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
            <div className="text-xs font-semibold text-foreground">
              {isEn ? "Branch employees" : "موظفو الفروع"}
            </div>
            {branches.length === 0 ? (
              <span className="text-xs text-muted-foreground">{isEn ? "No branches" : "لا توجد فروع"}</span>
            ) : (
              branches.map((branch) => (
                <div key={branch.id} className="flex flex-col gap-1.5 border-t border-border/70 pt-2 first:border-t-0 first:pt-0">
                  <span className="text-xs font-medium text-foreground">{branch.name}</span>
                  <StaffPicker
                    staff={staff}
                    selectedIds={config.branchAssignees[branch.id] || []}
                    isEn={isEn}
                    onChange={(ids) => setBranchUsers(branch.id, ids)}
                    ariaLabel={isEn ? `Employees for ${branch.name}` : `موظفو ${branch.name}`}
                  />
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
    </SettingsSection>
  );
}
