import React from "react";
import {
  PlusCircleIcon,
  ArrowPathIcon,
  Squares2X2Icon,
  ClockIcon,
  TruckIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ArrowUturnLeftIcon,
  TrashIcon,
  QuestionMarkCircleIcon,
  ArrowPathRoundedSquareIcon,
  BanknotesIcon,
  InboxArrowDownIcon,
  XCircleIcon,
  DocumentMinusIcon,
} from "@heroicons/react/24/outline";

/**
 * Five semantic tones only. Every stage maps to one of them, so the strip can
 * never drift into 14 hand-written colour strings (which is how the previous
 * version ended up with `bg-warning/80 text-warning` at 1.16:1 contrast).
 */
export type StageTone = "neutral" | "info" | "warn" | "danger" | "done";

const TONE: Record<StageTone, { idle: string; active: string }> = {
  neutral: {
    idle: "border-border/70 bg-card text-foreground hover:bg-muted/70",
    active: "border-foreground bg-foreground text-background",
  },
  info: {
    idle: "border-primary/20 bg-primary/5 text-primary-700 hover:bg-primary/10",
    active: "border-primary bg-primary text-primary-foreground",
  },
  warn: {
    idle: "border-warning/30 bg-warning/10 text-warning-foreground hover:bg-warning/20",
    active: "border-warning bg-warning text-warning-foreground",
  },
  danger: {
    idle: "border-destructive/20 bg-destructive/5 text-destructive hover:bg-destructive/10",
    active: "border-destructive bg-destructive text-destructive-foreground",
  },
  done: {
    idle: "border-success/20 bg-success/5 text-success hover:bg-success/10",
    active: "border-success bg-success text-success-foreground",
  },
};

export interface StageDefinition {
  key: string;
  label: string;
  countKey?: string;
  tone: StageTone;
  icon: React.ElementType;
}

// Complete 14 Operational Stages matching Turbo Express & Multi-Carrier Operations
export const ALL_OPERATIONAL_STAGES: StageDefinition[] = [
  { key: "ALL", label: "كل الشحنات", countKey: "all", tone: "neutral", icon: Squares2X2Icon },
  { key: "incomplete", label: "غير مكتملة", countKey: "incomplete", tone: "warn", icon: DocumentMinusIcon },
  { key: "turbo_sent", label: "قيد الإنتظار", countKey: "turbo_sent", tone: "info", icon: ClockIcon },
  { key: "processing", label: "قيد التنفيذ", countKey: "processing", tone: "info", icon: ArrowPathIcon },
  { key: "out_for_delivery", label: "مسلمة للمندوب", countKey: "out_for_delivery", tone: "info", icon: TruckIcon },
  { key: "delayed", label: "مؤجلة مع المندوب", countKey: "delayed", tone: "warn", icon: ExclamationTriangleIcon },
  { key: "delivered", label: "تم التسليم", countKey: "delivered", tone: "done", icon: CheckCircleIcon },
  { key: "returned_to_company", label: "مرتجعات في الشركة", countKey: "returned_to_company", tone: "danger", icon: ArrowUturnLeftIcon },
  { key: "returned_destroyed", label: "مرتجعات معدومة", countKey: "returned_destroyed", tone: "danger", icon: TrashIcon },
  { key: "returned_missing", label: "مرتجعات مفقودة", countKey: "returned_missing", tone: "warn", icon: QuestionMarkCircleIcon },
  { key: "returned_resent", label: "معاد ارسالها", countKey: "returned_resent", tone: "info", icon: ArrowPathRoundedSquareIcon },
  { key: "remitted", label: "تم التوريد", countKey: "remitted", tone: "done", icon: BanknotesIcon },
  { key: "returned_received", label: "مرتجعات وصلتني", countKey: "returned_received", tone: "info", icon: InboxArrowDownIcon },
  { key: "cancelled", label: "ملغي", countKey: "cancelled", tone: "neutral", icon: XCircleIcon },
];

interface CarrierStagesBarProps {
  carrierType?: string;
  selectedStage: string;
  onSelectStage: (stageKey: string) => void;
  stageCounts?: Record<string, number>;
  onOpenCreateShipment: () => void;
  onLiveSync?: () => void;
  isLiveSyncing?: boolean;
}

export const CarrierStagesBar: React.FC<CarrierStagesBarProps> = ({
  selectedStage,
  onSelectStage,
  stageCounts = {},
  onOpenCreateShipment,
  onLiveSync,
  isLiveSyncing = false,
}) => {
  return (
    <div className="w-full space-y-2.5 pb-1">
      {/* Top Controls: Quick Actions + Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Squares2X2Icon className="h-4 w-4 text-primary" />
          <span>مراحل الشحنات التشغيلية</span>
        </span>

        <div className="flex items-center gap-1.5">
          {onLiveSync && (
            <button
              type="button"
              onClick={onLiveSync}
              disabled={isLiveSyncing}
              className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted/60 active:scale-[0.97] disabled:opacity-50"
              title="تحديث ومزامنة الحالات الحية لجميع الشحنات من شركة الشحن"
            >
              <ArrowPathIcon className={`h-3.5 w-3.5 ${isLiveSyncing ? "animate-spin" : ""}`} />
              <span>{isLiveSyncing ? "جاري التحديث..." : "مزامنة سريعة"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCreateShipment}
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97]"
            title="إضافة وتوجيه شحنة لشركة الشحن"
          >
            <PlusCircleIcon className="h-3.5 w-3.5" />
            <span>إضافة شحنة</span>
          </button>
        </div>
      </div>

      {/* Stage filters: one tone map, counts inherit the pill colour.
          Mobile keeps them on one scrollable row instead of 8 stacked lines. */}
      <div className="-mx-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-1 no-scrollbar sm:flex-wrap">
        {ALL_OPERATIONAL_STAGES.map((stage) => {
          const isSelected = selectedStage === stage.key;
          const count = stage.countKey ? stageCounts[stage.countKey] : stageCounts[stage.key];
          const IconComp = stage.icon;

          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => onSelectStage(stage.key)}
              aria-pressed={isSelected}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all active:scale-[0.97] ${
                isSelected ? TONE[stage.tone].active : TONE[stage.tone].idle
              }`}
            >
              <IconComp className="h-3.5 w-3.5 shrink-0 opacity-90" />
              <span className="whitespace-nowrap font-semibold">{stage.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none tabular-nums ${
                  isSelected ? "bg-background/25" : "bg-foreground/5"
                }`}
              >
                {count ?? 0}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
