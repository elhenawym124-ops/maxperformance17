import React from "react";
import {
  BarChart3,
  CheckCircle2,
  Pencil,
  RefreshCw,
  Trash2,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useDateFormat } from "../../../hooks/useDateFormat";
import { AgencyActivityItem, ActivityTone } from "./types";

const TONE_CLASS: Record<string, string> = {
  create: "bg-success/10 text-success",
  update: "bg-primary/10 text-primary",
  delete: "bg-destructive/10 text-destructive",
  money: "bg-warning/10 text-warning",
  sync: "bg-info/10 text-info",
  data: "bg-muted text-muted-foreground",
  approval: "bg-primary/10 text-primary",
};

function ToneIcon({ tone }: { tone: ActivityTone }) {
  const className = "size-3.5";
  switch (tone) {
    case "create":
      return <UserPlus className={className} />;
    case "delete":
      return <Trash2 className={className} />;
    case "money":
      return <Wallet className={className} />;
    case "sync":
      return <RefreshCw className={className} />;
    case "data":
      return <BarChart3 className={className} />;
    case "approval":
      return <CheckCircle2 className={className} />;
    default:
      return <Pencil className={className} />;
  }
}

interface AgencyActivityTimelineProps {
  items: AgencyActivityItem[];
  loading?: boolean;
  error?: string | null;
  showClient?: boolean;
  compact?: boolean;
  emptyText?: string;
}

export const AgencyActivityTimeline: React.FC<AgencyActivityTimelineProps> = ({
  items,
  loading = false,
  error = null,
  showClient = true,
  compact = false,
  emptyText = "مفيش حركات مسجلة",
}) => {
  const { formatDateTime, getTimeAgo } = useDateFormat();

  if (loading && items.length === 0) {
    return (
      <div className="space-y-px" data-testid="agency-activity-loading">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-start gap-2.5 px-3 py-3">
            <span className="size-7 shrink-0 animate-pulse rounded-lg bg-muted" />
            <div className="flex-1 space-y-1.5">
              <span className="block h-3 w-32 animate-pulse rounded bg-muted" />
              <span className="block h-2.5 w-48 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p
        className="rounded-lg border border-dashed border-border/70 px-3 py-8 text-center text-[12px] text-muted-foreground"
        data-testid="agency-activity-empty"
      >
        {error || emptyText}
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border/70" data-testid="agency-activity-timeline">
      {items.map((item) => {
        const toneClass = TONE_CLASS[item.tone] || TONE_CLASS.update;
        return (
          <li key={item.id} className={`flex items-start gap-2.5 ${compact ? "px-3 py-2" : "px-3 py-2.5"}`}>
            <span
              className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${toneClass}`}
              aria-hidden="true"
            >
              <ToneIcon tone={item.tone} />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12.5px] font-bold text-foreground">{item.label}</span>
                {showClient && item.clientName && (
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {item.clientName}
                  </span>
                )}
                <span className="ms-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {getTimeAgo(item.at)}
                </span>
              </div>

              {item.description && item.description !== item.label && (
                <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              )}

              <p className="mt-0.5 text-[11px] text-muted-foreground/80">
                {item.userName || "النظام"}
                <span className="mx-1 text-border">·</span>
                <span className="tabular-nums">{formatDateTime(item.at)}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
};

export default AgencyActivityTimeline;
