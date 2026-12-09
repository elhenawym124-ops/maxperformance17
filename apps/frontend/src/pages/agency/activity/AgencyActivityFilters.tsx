import React from "react";
import { RefreshCw } from "lucide-react";
import {
  AgencyActivityActionOption,
  DATE_PRESETS,
  DatePreset,
} from "./types";

interface AgencyActivityFiltersProps {
  clients: Array<{ id: string; name: string }>;
  clientId: string;
  onClientChange: (value: string) => void;
  actions: AgencyActivityActionOption[];
  action: string;
  onActionChange: (value: string) => void;
  preset: DatePreset;
  onPresetChange: (value: DatePreset) => void;
  onRefresh: () => void;
  loading?: boolean;
}

const selectClass =
  "h-9 min-w-0 rounded-lg border border-border/70 bg-card px-2 text-[12px] font-semibold text-foreground outline-none transition-colors focus:border-primary/60";

export const AgencyActivityFilters: React.FC<AgencyActivityFiltersProps> = ({
  clients,
  clientId,
  onClientChange,
  actions,
  action,
  onActionChange,
  preset,
  onPresetChange,
  onRefresh,
  loading = false,
}) => {
  return (
    <div className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
      <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:items-center">
        <select
          aria-label="فلترة بالعميل"
          className={selectClass}
          value={clientId}
          onChange={(event) => onClientChange(event.target.value)}
        >
          <option value="ALL">كل العملاء</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>

        <select
          aria-label="فلترة بنوع الحركة"
          className={selectClass}
          value={action}
          onChange={(event) => onActionChange(event.target.value)}
        >
          <option value="ALL">كل الحركات</option>
          {actions.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex min-w-0 items-center gap-1.5">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {DATE_PRESETS.map((option) => {
            const isActive = preset === option.key;
            return (
              <button
                key={option.key}
                type="button"
                onClick={() => onPresetChange(option.key)}
                aria-pressed={isActive}
                className={`h-8 shrink-0 rounded-lg px-2.5 text-[12px] font-semibold transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title="تحديث السجل"
          aria-label="تحديث السجل"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:text-foreground active:scale-[0.97] disabled:opacity-60"
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </div>
  );
};

export default AgencyActivityFilters;
