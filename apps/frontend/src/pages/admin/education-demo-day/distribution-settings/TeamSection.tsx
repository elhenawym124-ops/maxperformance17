import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { DistributionConfig, StaffMember, ValidationErrors } from "./types";
import { computeWeightShares } from "./helpers";
import { roleLabel } from "./labels";
import { SettingsSection } from "./SettingsSection";
import { NumberField } from "./SettingsFields";

function emptyTeamLine(config: DistributionConfig, isEn: boolean): string {
  if ((config.eligibleRoles || []).length > 0) {
    return isEn
      ? "No team selected; employees with the allowed roles receive leads."
      : "مفيش فريق مختار؛ الموظفون بالأدوار المسموحة هما اللي هيستلموا الحجوزات.";
  }
  const hasBranch = Object.values(config.branchAssignees).some((list) => list.length > 0);
  if (config.strategy === "BRANCH_ROUND_ROBIN" && hasBranch) {
    return isEn
      ? "No team selected; the branch pools distribute leads."
      : "مفيش فريق مختار؛ مجموعات الفروع هي اللي هتوزّع الحجوزات.";
  }
  if (config.strategy === "RULE_BASED" && config.rules.some((rule) => rule.assigneeUserIds.length > 0)) {
    return isEn
      ? "No team selected; matching rules distribute leads."
      : "مفيش فريق مختار؛ القواعد المطابقة هي اللي هتوزّع الحجوزات.";
  }
  if (config.fallbackMode === "GENERAL_POOL") {
    return isEn
      ? "No team selected; leads go to all available staff."
      : "مفيش فريق مختار؛ الحجوزات هتتوزّع على كل الموظفين المتاحين.";
  }
  if (config.fallbackMode === "SUPERVISOR") {
    return isEn
      ? "No team selected; leads go to the selected supervisors."
      : "مفيش فريق مختار؛ الحجوزات هتتوزّع على المشرفين المختارين.";
  }
  return isEn
    ? "No team selected; leads stay unassigned and supervisors are alerted."
    : "مفيش فريق مختار؛ الحجوزات هتفضل غير موزّعة ويتنبّه المشرفون.";
}

export function TeamSection({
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
  const [query, setQuery] = useState("");
  // Chosen people first, as of opening the page: a row must not jump away while it is being ticked.
  const [chosenAtOpen] = useState(() => new Set(config.assigneeUserIds));
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const ordered = [...staff].sort((a, b) => Number(chosenAtOpen.has(b.id)) - Number(chosenAtOpen.has(a.id)));
    if (!q) return ordered;
    return ordered.filter((member) =>
      `${member.name || ""} ${member.email || ""} ${member.role || ""} ${roleLabel(member.role, isEn)}`
        .toLowerCase()
        .includes(q)
    );
  }, [staff, query, isEn, chosenAtOpen]);

  const selected = config.assigneeUserIds;
  const shares = useMemo(
    () => (config.strategy === "WEIGHTED" ? computeWeightShares(selected, config.memberWeights) : {}),
    [config.strategy, selected, config.memberWeights]
  );

  const toggleMember = (id: string) => {
    const next = selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id];
    onChange({ assigneeUserIds: next });
  };

  const setWeight = (id: string, value: number) => {
    const next = { ...config.memberWeights };
    if (Number.isFinite(value) && value > 0) next[id] = value;
    else delete next[id];
    onChange({ memberWeights: next });
  };

  const setQuota = (id: string, value: number) => {
    const next = { ...config.memberDailyQuotas };
    if (Number.isFinite(value) && value > 0) next[id] = Math.floor(value);
    else delete next[id];
    onChange({ memberDailyQuotas: next });
  };

  return (
    <SettingsSection title={isEn ? "Team" : "الفريق"}>
      <div className="flex flex-col gap-3">
        <div className="relative max-w-64">
          <Search
            className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isEn ? "Search team" : "بحث في الفريق"}
            aria-label={isEn ? "Search team" : "بحث في الفريق"}
            className="h-8 w-full rounded-lg border border-border/70 bg-card pe-2 ps-8 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>

        <div className="flex max-h-80 flex-col overflow-y-auto">
          {filtered.length === 0 ? (
            <span className="py-2 text-xs text-muted-foreground">
              {isEn ? "No employees match" : "لا يوجد موظفون مطابقون"}
            </span>
          ) : (
            filtered.map((member) => {
              const checked = selected.includes(member.id);
              const weight = config.memberWeights[member.id] ?? 1;
              const quota = config.memberDailyQuotas[member.id];
              return (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 py-2 first:border-t-0"
                >
                  <label className="inline-flex min-w-0 cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={isEn ? `Select ${member.name}` : `اختيار ${member.name}`}
                      onChange={() => toggleMember(member.id)}
                      className="size-3.5 accent-primary"
                    />
                    <span className="truncate font-medium text-foreground">{member.name}</span>
                    <span className="text-[11px] text-muted-foreground">{roleLabel(member.role, isEn)}</span>
                    <span className="text-[11px] text-muted-foreground">
                      <span className="font-mono tabular-nums">{Number(member.activeLoad || 0)}</span>{" "}
                      {isEn ? "leads" : "حجز"}
                    </span>
                  </label>

                  {checked && config.strategy === "WEIGHTED" ? (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{isEn ? "Weight" : "الوزن"}</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={weight}
                        aria-label={isEn ? `Weight for ${member.name}` : `وزن ${member.name}`}
                        onChange={(event) => {
                          const raw = event.target.value.trim();
                          setWeight(member.id, raw === "" ? 0 : Number(raw));
                        }}
                        className="h-8 w-16 rounded-lg border border-border/70 bg-card px-2 font-mono tabular-nums text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <span className="font-mono tabular-nums text-foreground">
                        {(shares[member.id] ?? 100) + "%"}
                      </span>
                    </label>
                  ) : null}

                  {checked && config.strategy === "QUOTA_BATCH" ? (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{isEn ? "Daily quota" : "الحصة اليومية"}</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={quota && quota > 0 ? quota : ""}
                        aria-label={isEn ? `Daily quota for ${member.name}` : `الحصة اليومية لـ ${member.name}`}
                        onChange={(event) => {
                          const raw = event.target.value.trim();
                          setQuota(member.id, raw === "" ? 0 : Number(raw));
                        }}
                        className="h-8 w-16 rounded-lg border border-border/70 bg-card px-2 font-mono tabular-nums text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <span>{quota && quota > 0 ? (isEn ? "leads" : "حجز") : isEn ? "No limit" : "بدون حد"}</span>
                    </label>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        {selected.length === 0 ? (
          <p className="text-xs text-warning">{emptyTeamLine(config, isEn)}</p>
        ) : null}

        <div className="flex flex-wrap items-end gap-4 border-t border-border/70 pt-3">
          <NumberField
            label={isEn ? "Max open leads" : "أقصى حجوزات مفتوحة"}
            value={config.maxOpenLeads}
            onChange={(value) => onChange({ maxOpenLeads: value })}
            unit={isEn ? "leads" : "حجز"}
            zeroLabel={isEn ? "No limit" : "بدون حد"}
            error={errors["maxOpenLeads"]}
          />
          <NumberField
            label={isEn ? "Daily cap" : "أقصى حجوزات في اليوم"}
            value={config.dailyCap}
            onChange={(value) => onChange({ dailyCap: value })}
            unit={isEn ? "leads" : "حجز"}
            zeroLabel={isEn ? "No limit" : "بدون حد"}
            error={errors["dailyCap"]}
          />
        </div>
      </div>
    </SettingsSection>
  );
}
