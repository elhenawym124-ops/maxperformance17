import React, { type Dispatch, type SetStateAction } from "react";
import {
  History,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  X,
  Copy,
  Check,
} from "lucide-react";
import type { EducationLogItem } from "../types";
import { formatDateTime, type SeverityConfigMap } from "./helpers";

export interface LogDetailModalProps {
  selectedLog: EducationLogItem | null;
  setSelectedLog: Dispatch<SetStateAction<EducationLogItem | null>>;
  isEn: boolean;
  SEVERITY_CONFIG: SeverityConfigMap;
  copiedKey: string | null;
  handleCopy: (text: string, key: string) => void;
}

export const LogDetailModal: React.FC<LogDetailModalProps> = ({
  selectedLog,
  setSelectedLog,
  isEn,
  SEVERITY_CONFIG,
  copiedKey,
  handleCopy,
}) => {
  if (!selectedLog) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      dir={isEn ? "ltr" : "rtl"}
      onClick={() => setSelectedLog(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? "Log details" : "تفاصيل السجل"}
        className="w-full max-w-2xl bg-card border border-border rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in-50 zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-primary/10 text-primary">
              <History className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-foreground">
                {isEn ? "Education Log Details" : "تفاصيل سجل النظام التعليمي"}
              </h3>
              <p className="text-[11px] text-muted-foreground ">
                {isEn ? `Log ID: ${selectedLog.id}` : `معرف السجل: ${selectedLog.id}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs font-sans">
          {/* Summary Box */}
          <div className="p-3.5 rounded-xl bg-muted/40 space-y-2">
            <div className="text-sm font-semibold text-foreground">
              {selectedLog.description}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-background text-foreground font-mono">
                {selectedLog.action}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                {selectedLog.targetType || (isEn ? "General" : "عام")}
              </span>
              {selectedLog.targetName && (
                <span className="px-2 py-0.5 rounded-md bg-muted text-foreground">
                  {isEn ? `Target: ${selectedLog.targetName}` : `الهدف: ${selectedLog.targetName}`}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-md border ${
                  SEVERITY_CONFIG[selectedLog.severity]?.color || ""
                }`}
              >
                {isEn ? "Severity:" : "أهمية:"} {SEVERITY_CONFIG[selectedLog.severity]?.label || selectedLog.severity}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                  selectedLog.isSuccess
                    ? "bg-success/10 text-success border-success/20"
                    : "bg-destructive/10 text-destructive border-destructive/20"
                }`}
              >
                {selectedLog.isSuccess ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{isEn ? "Success" : "ناجح"}</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3 h-3" />
                    <span>{isEn ? "Failed:" : "فشل:"} {selectedLog.errorMessage || (isEn ? "Unknown error" : "خطأ غير محدد")}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Actor & Time Info Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-muted/40 space-y-1.5">
              <div className="text-muted-foreground font-semibold flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-primary" />
                <span>{isEn ? "Actor Details" : "بيانات المنفذ (Actor)"}</span>
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{isEn ? "Name:" : "الاسم:"}</span>
                  <span className="font-semibold text-foreground">{selectedLog.actorName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{isEn ? "Role:" : "الدور:"}</span>
                  <span className="text-foreground">{selectedLog.actorRole}</span>
                </div>
                {selectedLog.userId && (
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className="text-muted-foreground">User ID:</span>
                    <span className="text-foreground">{selectedLog.userId}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-muted/40 space-y-1.5">
              <div className="text-muted-foreground font-semibold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-primary" />
                <span>{isEn ? "Timestamp & Session" : "التوقيت والجلسة"}</span>
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{isEn ? "Date:" : "التاريخ:"}</span>
                  <span className="text-foreground">{formatDateTime(selectedLog.createdAt, isEn).date}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{isEn ? "Time:" : "الوقت:"}</span>
                  <span className="text-foreground">{formatDateTime(selectedLog.createdAt, isEn).time}</span>
                </div>
                {selectedLog.metadata?.client?.ip && (
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className="text-muted-foreground">IP:</span>
                    <span className="text-foreground">{selectedLog.metadata.client.ip}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Extra Details / Payload */}
          {selectedLog.metadata && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">{isEn ? "Detailed Payload (Metadata):" : "بيانات العملية التفصيلية (Metadata):"}</span>
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(JSON.stringify(selectedLog.metadata, null, 2), "metadata")
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] border border-border bg-background text-muted-foreground hover:text-foreground"
                >
                  {copiedKey === "metadata" ? (
                    <>
                      <Check className="w-3 h-3 text-success" />
                      <span>{isEn ? "Copied" : "تم النسخ"}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>{isEn ? "Copy JSON" : "نسخ JSON"}</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-muted/60 font-mono text-[11px] overflow-x-auto text-foreground max-h-60" dir="ltr">
                {JSON.stringify(selectedLog.metadata, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-border flex justify-end bg-muted/20">
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            className="px-4 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors"
          >
            {isEn ? "Close" : "إغلاق"}
          </button>
        </div>
      </div>
    </div>
  );
};
