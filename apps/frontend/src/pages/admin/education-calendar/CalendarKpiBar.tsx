import React from "react";
import { useTranslation } from "react-i18next";
import { Calendar as CalendarIcon, CheckCircle2, Clock, XCircle } from "lucide-react";

export interface CalendarKpiBarProps {
  isEn: boolean;
  stats: { total: number; confirmed: number; scheduled: number; cancelled: number };
}

export const CalendarKpiBar: React.FC<CalendarKpiBarProps> = ({ isEn, stats }) => {
  const { t } = useTranslation();
  return (
    <>
      {/* Telemetry Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-card border border-border/80 rounded-xl p-3 flex items-center justify-between shadow-xs">
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted-foreground">{t("education.calendar.totalDisplayed", isEn ? "Total Displayed" : "إجمالي الحصص المعروضة")}</div>
            <div className="text-lg font-bold text-foreground font-mono tabular-nums">{stats.total}</div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center border border-primary/20">
            <CalendarIcon className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-card border border-border/80 rounded-xl p-3 flex items-center justify-between shadow-xs">
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted-foreground">{t("education.calendar.confirmedSessions", isEn ? "Confirmed Sessions" : "حصص مؤكدة")}</div>
            <div className="text-lg font-bold text-success dark:text-success font-mono tabular-nums">
              {stats.confirmed}
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-success/10 text-success dark:text-success flex items-center justify-center border border-success/20">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-card border border-border/80 rounded-xl p-3 flex items-center justify-between shadow-xs">
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted-foreground">{t("education.calendar.scheduledSessions", isEn ? "Scheduled Sessions" : "حصص مجدولة")}</div>
            <div className="text-lg font-bold text-primary dark:text-primary font-mono tabular-nums">
              {stats.scheduled}
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary dark:text-primary flex items-center justify-center border border-primary/20">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-card border border-border/80 rounded-xl p-3 flex items-center justify-between shadow-xs">
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted-foreground">{t("education.calendar.cancelledSessions", isEn ? "Cancelled Sessions" : "حصص ملغية")}</div>
            <div className="text-lg font-bold text-destructive dark:text-destructive font-mono tabular-nums">
              {stats.cancelled}
            </div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-destructive/10 text-destructive dark:text-destructive flex items-center justify-center border border-destructive/20">
            <XCircle className="w-4 h-4" />
          </div>
        </div>
      </div>
    </>
  );
};
