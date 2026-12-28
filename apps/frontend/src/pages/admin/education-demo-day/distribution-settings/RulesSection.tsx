import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type {
  BranchOption,
  DistributionConfig,
  DistributionRule,
  StaffMember,
  ValidationErrors,
} from "./types";
import { createRule, reorderRules } from "./helpers";
import { CHANNEL_OPTIONS, LOCATION_OPTIONS } from "./labels";
import { SettingsSection } from "./SettingsSection";
import { CheckLine, FieldError, SelectField } from "./SettingsFields";

export function RulesSection({
  config,
  staff,
  branches,
  isEn,
  onChange,
  errors,
}: {
  config: DistributionConfig;
  staff: StaffMember[];
  branches: BranchOption[];
  isEn: boolean;
  onChange: (patch: Partial<DistributionConfig>) => void;
  errors: ValidationErrors;
}) {
  const rules = config.rules;

  const updateRule = (id: string, updater: (rule: DistributionRule) => DistributionRule) => {
    onChange({ rules: rules.map((rule) => (rule.id === id ? updater(rule) : rule)) });
  };

  const patchMatch = (id: string, patch: Partial<DistributionRule["match"]>) => {
    updateRule(id, (rule) => ({ ...rule, match: { ...rule.match, ...patch } }));
  };

  const move = (index: number, direction: -1 | 1) => {
    onChange({ rules: reorderRules(rules, index, direction) });
  };

  const branchOptions = [
    { value: "", label: isEn ? "Any branch" : "أي فرع" },
    ...branches.map((branch) => ({ value: branch.id, label: branch.name })),
  ];
  const locationOptions = [
    { value: "", label: isEn ? "Any type" : "أي نوع" },
    ...LOCATION_OPTIONS.map((option) => ({ value: option.value, label: isEn ? option.en : option.ar })),
  ];
  const channelOptions = [
    { value: "", label: isEn ? "Any source" : "أي مصدر" },
    ...CHANNEL_OPTIONS.map((option) => ({ value: option.value, label: isEn ? option.en : option.ar })),
  ];

  return (
    <SettingsSection title={isEn ? "Rules" : "القواعد"}>
      <div className="flex flex-col gap-3">
        <div>
          <button
            type="button"
            onClick={() => onChange({ rules: [...rules, createRule(rules.length, isEn)] })}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>{isEn ? "Add rule" : "إضافة قاعدة"}</span>
          </button>
        </div>

        {rules.length === 0 ? (
          <p className="text-xs text-muted-foreground">{isEn ? "No rules yet" : "لا توجد قواعد بعد"}</p>
        ) : (
          <div className="flex flex-col">
            {rules.map((rule, index) => {
              const matchError = errors[`rules.${rule.id}.match`];
              const peopleError = errors[`rules.${rule.id}.assigneeUserIds`];
              return (
                <div key={rule.id} className="flex flex-col gap-3 border-t border-border/70 py-3 first:border-t-0 first:pt-0">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs text-muted-foreground">
                      <span>{isEn ? "Rule name" : "اسم القاعدة"}</span>
                      <input
                        type="text"
                        value={rule.name}
                        aria-label={isEn ? "Rule name" : "اسم القاعدة"}
                        onChange={(event) => updateRule(rule.id, (current) => ({ ...current, name: event.target.value }))}
                        className="h-8 w-full rounded-lg border border-border/70 bg-card px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={isEn ? "Move rule up" : "تحريك القاعدة لأعلى"}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={isEn ? "Move rule down" : "تحريك القاعدة لأسفل"}
                      disabled={index === rules.length - 1}
                      onClick={() => move(index, 1)}
                      className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={isEn ? "Delete rule" : "حذف القاعدة"}
                      onClick={() => onChange({ rules: rules.filter((item) => item.id !== rule.id) })}
                      className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-destructive hover:bg-destructive/10 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <SelectField
                      label={isEn ? "Branch" : "الفرع"}
                      value={rule.match.branchIds[0] || ""}
                      onChange={(value) => patchMatch(rule.id, { branchIds: value ? [value] : [] })}
                      options={branchOptions}
                      ariaLabel={isEn ? "Rule branch" : "فرع القاعدة"}
                    />
                    <SelectField
                      label={isEn ? "Online / Offline" : "أونلاين / أوفلاين"}
                      value={rule.match.locationTypes[0] || ""}
                      onChange={(value) => patchMatch(rule.id, { locationTypes: value ? [value] : [] })}
                      options={locationOptions}
                      ariaLabel={isEn ? "Rule attendance type" : "نوع حضور القاعدة"}
                    />
                    <SelectField
                      label={isEn ? "Source channel" : "المصدر"}
                      value={rule.match.sourceChannels[0] || ""}
                      onChange={(value) => patchMatch(rule.id, { sourceChannels: value ? [value] : [] })}
                      options={channelOptions}
                      ariaLabel={isEn ? "Rule source channel" : "مصدر القاعدة"}
                    />
                    <div className="flex items-end gap-2">
                      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        <span>{isEn ? "Age from" : "من سن"}</span>
                        <span className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={rule.match.ageMin ?? ""}
                            aria-label={isEn ? "Age from" : "من سن"}
                            onChange={(event) => {
                              const raw = event.target.value.trim();
                              const parsed = Number(raw);
                              patchMatch(rule.id, {
                                ageMin: raw === "" || !Number.isFinite(parsed) ? null : parsed,
                              });
                            }}
                            className="h-8 w-16 rounded-lg border border-border/70 bg-card px-2 font-mono tabular-nums text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          />
                          <span className="text-[11px] text-muted-foreground">{isEn ? "yrs" : "سنة"}</span>
                        </span>
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                        <span>{isEn ? "Age to" : "إلى سن"}</span>
                        <span className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={rule.match.ageMax ?? ""}
                            aria-label={isEn ? "Age to" : "إلى سن"}
                            onChange={(event) => {
                              const raw = event.target.value.trim();
                              const parsed = Number(raw);
                              patchMatch(rule.id, {
                                ageMax: raw === "" || !Number.isFinite(parsed) ? null : parsed,
                              });
                            }}
                            className="h-8 w-16 rounded-lg border border-border/70 bg-card px-2 font-mono tabular-nums text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          />
                          <span className="text-[11px] text-muted-foreground">{isEn ? "yrs" : "سنة"}</span>
                        </span>
                      </label>
                    </div>
                  </div>
                  <FieldError message={matchError} />

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">{isEn ? "Rule employees" : "موظفو القاعدة"}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {staff.map((member) => (
                        <CheckLine
                          key={member.id}
                          checked={rule.assigneeUserIds.includes(member.id)}
                          onChange={(checked) =>
                            updateRule(rule.id, (current) => ({
                              ...current,
                              assigneeUserIds: checked
                                ? [...current.assigneeUserIds, member.id]
                                : current.assigneeUserIds.filter((id) => id !== member.id),
                            }))
                          }
                        >
                          {member.name}
                        </CheckLine>
                      ))}
                    </div>
                    {staff.length === 0 ? (
                      <span className="text-xs text-muted-foreground">{isEn ? "No employees" : "لا يوجد موظفون"}</span>
                    ) : null}
                    <FieldError message={peopleError} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
