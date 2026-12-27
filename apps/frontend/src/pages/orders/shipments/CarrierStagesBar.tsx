import React, { useEffect, useRef, useState } from "react";
import {
  PlusCircleIcon,
  ArrowPathIcon,
  Squares2X2Icon,
  ClockIcon,
  TruckIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ArrowUturnLeftIcon,
  ArchiveBoxIcon,
  TrashIcon,
  QuestionMarkCircleIcon,
  ArrowPathRoundedSquareIcon,
  BanknotesIcon,
  InboxArrowDownIcon,
  XCircleIcon,
  DocumentMinusIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";

/**
 * Five semantic tones only. Every stage maps to one of them, so the strip can
 * never drift into 14 hand-written colour strings (which is how the previous
 * version ended up with `bg-warning/80 text-warning` at 1.16:1 contrast).
 */
export type StageTone = "neutral" | "info" | "warn" | "danger" | "done";

const TONE: Record<StageTone, { idle: string; active: string; ink: string }> = {
  neutral: {
    idle: "border-border/70 bg-card text-foreground hover:bg-muted/70",
    active: "border-foreground bg-foreground text-background",
    ink: "text-foreground",
  },
  info: {
    idle: "border-primary/20 bg-primary/5 text-primary-700 hover:bg-primary/10",
    active: "border-primary bg-primary text-primary-foreground",
    ink: "text-primary-700",
  },
  warn: {
    idle: "border-warning/30 bg-warning/10 text-warning-foreground dark:text-warning hover:bg-warning/20",
    active: "border-warning bg-warning text-warning-foreground",
    ink: "text-warning-foreground dark:text-warning",
  },
  danger: {
    idle: "border-destructive/20 bg-destructive/5 text-destructive hover:bg-destructive/10",
    active: "border-destructive bg-destructive text-destructive-foreground",
    ink: "text-destructive",
  },
  done: {
    idle: "border-success/20 bg-success/5 text-success hover:bg-success/10",
    active: "border-success bg-success text-success-foreground",
    ink: "text-success",
  },
};

export interface StageDefinition {
  key: string;
  label: string;
  countKey?: string;
  tone: StageTone;
  icon: React.ElementType;
}

// Operational stages shared by every carrier (Turbo's legacy stage keys included).
export const ALL_OPERATIONAL_STAGES: StageDefinition[] = [
  { key: "ALL", label: "كل الشحنات", countKey: "all", tone: "neutral", icon: Squares2X2Icon },
  { key: "incomplete", label: "غير مكتملة", countKey: "incomplete", tone: "warn", icon: DocumentMinusIcon },
  { key: "turbo_sent", label: "قيد الإنتظار", countKey: "turbo_sent", tone: "info", icon: ClockIcon },
  { key: "processing", label: "قيد التنفيذ", countKey: "processing", tone: "info", icon: ArrowPathIcon },
  { key: "out_for_delivery", label: "مسلمة للمندوب", countKey: "out_for_delivery", tone: "info", icon: TruckIcon },
  { key: "delayed", label: "مؤجلة مع المندوب", countKey: "delayed", tone: "warn", icon: ExclamationTriangleIcon },
  { key: "delivered", label: "تم التسليم", countKey: "delivered", tone: "done", icon: CheckCircleIcon },
  { key: "returned_to_company", label: "مرتجعات في الشركة", countKey: "returned_to_company", tone: "danger", icon: ArrowUturnLeftIcon },
  { key: "returned_to_customer", label: "مرتجعة للعميل", countKey: "returned_to_customer", tone: "done", icon: ArrowUturnLeftIcon },
  { key: "returned_destroyed", label: "مرتجعات معدومة", countKey: "returned_destroyed", tone: "danger", icon: TrashIcon },
  { key: "returned_missing", label: "مرتجعات مفقودة", countKey: "returned_missing", tone: "warn", icon: QuestionMarkCircleIcon },
  { key: "returned_resent", label: "معاد ارسالها", countKey: "returned_resent", tone: "info", icon: ArrowPathRoundedSquareIcon },
  { key: "remitted", label: "تم التوريد", countKey: "remitted", tone: "done", icon: BanknotesIcon },
  { key: "returned_received", label: "مرتجعات وصلتني", countKey: "returned_received", tone: "danger", icon: InboxArrowDownIcon },
  { key: "cancelled", label: "ملغي", countKey: "cancelled", tone: "neutral", icon: XCircleIcon },
  { key: "archived", label: "مؤرشفة", countKey: "archived", tone: "neutral", icon: ArchiveBoxIcon },
];

// Seven stages that carry the daily work sit in the open; the rest live behind
// one menu so the strip is a single scannable row instead of 14 competing pills.
const PRIMARY_KEYS = [
  "ALL",
  "incomplete",
  "turbo_sent",
  "processing",
  "out_for_delivery",
  "delayed",
  "delivered",
];
const MORE_KEYS = [
  "returned_to_company",
  "returned_to_customer",
  "returned_destroyed",
  "returned_missing",
  "returned_resent",
  "returned_received",
  "remitted",
  "cancelled",
  "archived",
];

const byKey = (key: string) => ALL_OPERATIONAL_STAGES.find((s) => s.key === key)!;
const PRIMARY_STAGES = PRIMARY_KEYS.map(byKey);
const MORE_STAGES = MORE_KEYS.map(byKey);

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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const selectedMore = MORE_STAGES.find((s) => s.key === selectedStage);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const count = (stage: StageDefinition) => stageCounts[stage.countKey || stage.key] ?? 0;

  return (
    <div className="relative z-20 w-full space-y-2 pb-1">
      {/* Header: title + the two quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Squares2X2Icon className="h-4 w-4 text-primary" />
          <span>مراحل الشحنات</span>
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

      {/* Stage filters: primary stages inline, the rest behind one menu */}
      <div className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-1 no-scrollbar sm:flex-wrap">
        {PRIMARY_STAGES.map((stage) => {
          const isSelected = selectedStage === stage.key;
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
                {count(stage)}
              </span>
            </button>
          );
        })}

        {/* Remaining stages */}
        <div className="relative shrink-0" ref={moreRef}>
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all active:scale-[0.97] ${
              selectedMore ? TONE[selectedMore.tone].active : "border-dashed border-border text-muted-foreground hover:bg-muted/60"
            }`}
            title="مرتجعات وتوريد وملغي"
          >
            <ArrowUturnLeftIcon className="h-3.5 w-3.5 shrink-0 opacity-90" />
            <span className="whitespace-nowrap font-semibold">
              {selectedMore ? selectedMore.label : "حالات أخرى"}
            </span>
            {selectedMore && (
              <span className="rounded-full bg-background/25 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none tabular-nums">
                {count(selectedMore)}
              </span>
            )}
            <ChevronDownIcon
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${moreOpen ? "rotate-180" : ""}`}
            />
          </button>

          {moreOpen && (
            <div
              role="menu"
              className="absolute end-0 top-full z-30 mt-1 w-60 rounded-xl border border-border/70 bg-popover p-1 shadow-lg"
            >
              {MORE_STAGES.map((stage) => {
                const IconComp = stage.icon;
                const isSelected = selectedStage === stage.key;
                return (
                  <button
                    key={stage.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onSelectStage(stage.key);
                      setMoreOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-start text-xs transition-colors hover:bg-muted/60 ${
                      isSelected ? "bg-muted/60 font-semibold text-foreground" : "text-foreground"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <IconComp className={`h-3.5 w-3.5 shrink-0 ${TONE[stage.tone].ink}`} />
                      <span className="whitespace-nowrap">{stage.label}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                      {count(stage)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
