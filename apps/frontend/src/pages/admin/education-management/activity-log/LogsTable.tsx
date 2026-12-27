import React, { type Dispatch, type SetStateAction } from "react";
import { Eye } from "lucide-react";
import type { EducationLogItem } from "../types";
import { formatDateTime, type EntityConfigMap, type SeverityConfigMap } from "./helpers";

export interface LogsTableProps {
  logs: EducationLogItem[];
  isEn: boolean;
  SEVERITY_CONFIG: SeverityConfigMap;
  ENTITY_CONFIG: EntityConfigMap;
  setSelectedLog: Dispatch<SetStateAction<EducationLogItem | null>>;
}

export const LogsTable: React.FC<LogsTableProps> = ({
  logs,
  isEn,
  SEVERITY_CONFIG,
  ENTITY_CONFIG,
  setSelectedLog,
}) => {
  return (
    <div className="rounded-xl bg-card border border-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className={`w-full text-xs ${isEn ? "text-left" : "text-right"}`}>
          <thead className="bg-muted/50 border-b border-border text-muted-foreground font-medium">
            <tr>
              <th className="py-2.5 px-3">{isEn ? "Time" : "الوقت"}</th>
              <th className="py-2.5 px-3">{isEn ? "Section" : "القسم"}</th>
              <th className="py-2.5 px-3">{isEn ? "Action & Description" : "الإجراء والوصف"}</th>
              <th className="py-2.5 px-3">{isEn ? "Target" : "الهدف"}</th>
              <th className="py-2.5 px-3">{isEn ? "Actor" : "المنفذ"}</th>
              <th className="py-2.5 px-3">{isEn ? "Severity" : "الأهمية"}</th>
              <th className="py-2.5 px-3 text-center">{isEn ? "Actions" : "إجراءات"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {logs.map((log) => {
              const timeInfo = formatDateTime(log.createdAt, isEn);
              const entity = ENTITY_CONFIG[log.targetType || "EDUCATION"] || ENTITY_CONFIG.EDUCATION;
              const severity = SEVERITY_CONFIG[log.severity] || SEVERITY_CONFIG.LOW;

              return (
                <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-medium text-foreground">{timeInfo.time}</div>
                    <div className="text-[10px] text-muted-foreground">{timeInfo.date}</div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${entity.color}`}>
                      {entity.label}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-foreground">{log.description}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">{log.action}</div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {log.targetName ? (
                      <span className="font-medium text-foreground">{log.targetName}</span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-medium text-foreground">{log.actorName}</div>
                    <div className="text-[10px] text-muted-foreground">{log.actorRole}</div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium border ${severity.color}`}>
                      {severity.label}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                      className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-foreground transition-colors"
                      aria-label={isEn ? "View details" : "عرض التفاصيل"} title={isEn ? "View details" : "عرض التفاصيل"}
                    >
                      <Eye className="w-3.5 h-3.5 text-primary" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
