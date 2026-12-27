import React, { type Dispatch, type SetStateAction } from "react";
import { Eye, User, Clock, XCircle } from "lucide-react";
import type { EducationLogItem } from "../types";
import { formatDateTime, type EntityConfigMap, type SeverityConfigMap } from "./helpers";

export interface LogsTimelineProps {
  logs: EducationLogItem[];
  isEn: boolean;
  SEVERITY_CONFIG: SeverityConfigMap;
  ENTITY_CONFIG: EntityConfigMap;
  setSelectedLog: Dispatch<SetStateAction<EducationLogItem | null>>;
}

export const LogsTimeline: React.FC<LogsTimelineProps> = ({
  logs,
  isEn,
  SEVERITY_CONFIG,
  ENTITY_CONFIG,
  setSelectedLog,
}) => {
  return (
    <div className="space-y-2.5">
      {logs.map((log) => {
        const timeInfo = formatDateTime(log.createdAt, isEn);
        const entity = ENTITY_CONFIG[log.targetType || "EDUCATION"] || ENTITY_CONFIG.EDUCATION;
        const EntityIcon = entity.icon;
        const severity = SEVERITY_CONFIG[log.severity] || SEVERITY_CONFIG.LOW;

        return (
          <div
            key={log.id}
            className="group p-3.5 rounded-xl bg-card border border-border/80 hover:border-primary/40 transition-all shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3 flex-1 min-w-0">
              {/* Entity Icon Badge */}
              <span className={`p-2 rounded-lg border shrink-0 mt-0.5 ${entity.color}`}>
                <EntityIcon className="w-4 h-4" />
              </span>

              {/* Main Details */}
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-xs text-foreground">
                    {log.description}
                  </span>
                  {log.targetName && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-muted text-foreground border border-border/60">
                      {log.targetName}
                    </span>
                  )}
                  <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${severity.color}`}>
                    {severity.label}
                  </span>
                  {!log.isSuccess && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-destructive/10 text-destructive border border-destructive/20">
                      <XCircle className="w-3 h-3" />
                      {isEn ? "Failed" : "فشل"}
                    </span>
                  )}
                </div>

                {/* Metadata & Actor Subline */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <User className="w-3 h-3" />
                    <span className="font-medium text-foreground">{log.actorName}</span>
                    {log.actorRole && <span className="opacity-70">({log.actorRole})</span>}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{timeInfo.date} - {timeInfo.time}</span>
                    <span className="text-primary font-medium">({timeInfo.relative})</span>
                  </span>
                  {log.metadata?.client?.ip && (
                    <span className="font-mono text-[10px] opacity-70">
                      IP: {log.metadata.client.ip}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Inspect Action */}
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setSelectedLog(log)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors"
              >
                <Eye className="w-3.5 h-3.5 text-primary" />
                <span>{isEn ? "Details" : "التفاصيل"}</span>
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
