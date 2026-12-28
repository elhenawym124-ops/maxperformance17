import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { apiErrorMessage, simulateDistribution } from "./api";
import type { BranchOption, SimulationLeadPayload, SimulationResult } from "./types";
import {
  fallbackLabel,
  ruleNameLabel,
  simulationReasonText,
  simulationRowReason,
  strategyLabel,
} from "./labels";
import { CHANNEL_OPTIONS, LOCATION_OPTIONS } from "./labels";
import { SettingsSection } from "./SettingsSection";
import { FieldError, SelectField } from "./SettingsFields";

export function DistributionSimulator({
  isEn,
  branches,
  hasUnsavedChanges,
}: {
  isEn: boolean;
  branches: BranchOption[];
  hasUnsavedChanges: boolean;
}) {
  const [branchId, setBranchId] = useState("");
  const [location, setLocation] = useState("ONLINE");
  const [channel, setChannel] = useState("WHATSAPP");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);

  const handleSimulate = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const ageNumber = age.trim() === "" ? null : Number(age);
      const payload: SimulationLeadPayload = {
        kind: "DEMO_REQUEST",
        branchId: branchId || null,
        locationPreference: location || null,
        locationType: location || null,
        sourceChannel: channel || null,
        age: ageNumber !== null && Number.isFinite(ageNumber) ? ageNumber : null,
        phone: phone.trim() || null,
      };
      const res = await simulateDistribution(payload);
      setResult(res);
    } catch (err) {
      setError(apiErrorMessage(err, isEn ? "Simulation failed" : "فشل تجربة التوزيع"));
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const staffRows = result?.staff || result?.diagnostics || [];

  return (
    <SettingsSection title={isEn ? "Try distribution" : "جرّب التوزيع"}>
      <div className="flex flex-col gap-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField
            label={isEn ? "Branch" : "الفرع"}
            value={branchId}
            onChange={setBranchId}
            options={[
              { value: "", label: isEn ? "Any branch" : "أي فرع" },
              ...branches.map((branch) => ({ value: branch.id, label: branch.name })),
            ]}
            ariaLabel={isEn ? "Simulation branch" : "فرع التجربة"}
          />
          <SelectField
            label={isEn ? "Online / Offline" : "أونلاين / أوفلاين"}
            value={location}
            onChange={setLocation}
            options={LOCATION_OPTIONS.map((option) => ({
              value: option.value,
              label: isEn ? option.en : option.ar,
            }))}
            ariaLabel={isEn ? "Simulation attendance type" : "نوع حضور التجربة"}
          />
          <SelectField
            label={isEn ? "Source channel" : "المصدر"}
            value={channel}
            onChange={setChannel}
            options={CHANNEL_OPTIONS.map((option) => ({
              value: option.value,
              label: isEn ? option.en : option.ar,
            }))}
            ariaLabel={isEn ? "Simulation source channel" : "مصدر التجربة"}
          />
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>{isEn ? "Age" : "السن"}</span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                step={1}
                value={age}
                aria-label={isEn ? "Simulation age" : "سن التجربة"}
                onChange={(event) => setAge(event.target.value)}
                className="h-8 w-20 rounded-lg border border-border/70 bg-card px-2 text-xs font-mono tabular-nums text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              <span className="text-[11px] text-muted-foreground">{isEn ? "yrs" : "سنة"}</span>
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            <span>{isEn ? "Phone" : "الهاتف"}</span>
            <input
              type="tel"
              dir="ltr"
              value={phone}
              placeholder="01000000000"
              aria-label={isEn ? "Simulation phone" : "هاتف التجربة"}
              onChange={(event) => setPhone(event.target.value)}
              className="h-8 rounded-lg border border-border/70 bg-card px-2 text-xs font-mono tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSimulate()}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-transparent bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="size-3.5" aria-hidden="true" />
            )}
            <span>{loading ? (isEn ? "Simulating..." : "جارٍ التجربة...") : isEn ? "Try distribution" : "جرّب التوزيع"}</span>
          </button>
          {hasUnsavedChanges ? (
            <span className="text-[11px] text-warning">
              {isEn ? "Unsaved changes are not used" : "التغييرات غير المحفوظة مش مستخدمة"}
            </span>
          ) : null}
        </div>

        <FieldError message={error} />

        {result ? (
          <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-foreground">
                {result.assigned
                  ? isEn
                    ? `Winner: ${result.winner?.name || result.assignedToName || "—"}`
                    : `هيستلمه: ${result.winner?.name || result.assignedToName || "—"}`
                  : isEn
                    ? "No winner"
                    : "لا يوجد مستلم"}
              </span>
              {!result.assigned && result.reason ? (
                <span className="text-destructive">{simulationReasonText(result.reason, isEn)}</span>
              ) : null}
              <span className="text-muted-foreground">
                {isEn ? "Strategy: " : "الطريقة: "}
                {strategyLabel(result.strategy, isEn)}
              </span>
              {result.ruleName ? (
                <span className="text-muted-foreground">
                  {isEn ? "Rule: " : "القاعدة: "}
                  {ruleNameLabel(result.ruleName, isEn)}
                </span>
              ) : null}
              {result.fallback ? (
                <span className="text-muted-foreground">
                  {isEn ? "Fallback: " : "البديل: "}
                  {fallbackLabel(result.fallback, isEn)}
                </span>
              ) : null}
            </div>

            {staffRows.length > 0 ? (
              <ul className="flex flex-col">
                {staffRows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 py-1.5 text-xs first:border-t-0"
                  >
                    <span className={row.selected ? "font-semibold text-success" : "text-foreground"}>
                      {row.name}
                    </span>
                    <span className={row.selected ? "text-success" : "text-muted-foreground"}>
                      {simulationRowReason(row, isEn)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-xs text-muted-foreground">
                {isEn ? "No employees to show" : "لا يوجد موظفون للعرض"}
              </span>
            )}
          </div>
        ) : null}
      </div>
    </SettingsSection>
  );
}
