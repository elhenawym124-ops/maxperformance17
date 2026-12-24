import React from "react";
import { Stethoscope, Sparkles, ScanLine, RefreshCw, ListChecks, ShieldAlert, Zap, Wallet } from "lucide-react";
import { MyCase, MyWage, ROLE_CONFIG, fmtMoney } from "../shared";

interface DentalTechHeaderProps {
  technicianName?: string;
  technicianRole?: string;
  cases: MyCase[];
  overdueCases: MyCase[];
  wage: MyWage | null;
  loading: boolean;
  onRefresh: () => void;
  onOpenKiosk: () => void;
  onSelectOverdue: () => void;
}

export const DentalTechHeader: React.FC<DentalTechHeaderProps> = ({
  technicianName,
  technicianRole,
  cases,
  overdueCases,
  wage,
  loading,
  onRefresh,
  onOpenKiosk,
  onSelectOverdue,
}) => {
  const roleLabel = technicianRole && ROLE_CONFIG[technicianRole]
    ? ROLE_CONFIG[technicianRole].label
    : "فني معمل أسنان";

  const safeCases = Array.isArray(cases) ? cases : [];
  const safeOverdue = Array.isArray(overdueCases) ? overdueCases : [];

  return (
    <header className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border dark:border-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-primary/15 text-primary dark:text-primary flex items-center justify-center font-bold">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-foreground">
                {technicianName ? `محطة عمل: ${technicianName}` : "محطة عمل الفني"}
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary">
                <Sparkles className="w-3 h-3" />
                {roleLabel}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              استلام الحالات ومراحل الإنتاج، قياس الوقت، ومتابعة المستحقات وسندات الصرف
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            onClick={onOpenKiosk}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-primary/10 hover:bg-primary/10 dark:hover:bg-primary/20 text-primary dark:text-primary border border-primary dark:border-primary transition shadow-xs"
          >
            <ScanLine className="w-4 h-4 text-primary dark:text-primary" />
            <span>ماسح الباركود</span>
          </button>
          <button
            onClick={onRefresh}
            disabled={loading}
            className="p-2 rounded-lg border border-border dark:border-border hover:bg-muted dark:hover:bg-muted text-muted-foreground transition"
            title="تحديث البيانات"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Active Cases */}
        <div className="p-3.5 rounded-xl border border-border dark:border-border bg-white dark:bg-muted shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">حالات قيد العمل</span>
            <ListChecks className="w-4 h-4 text-primary" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-foreground">{safeCases.length}</span>
            <span className="text-xs text-muted-foreground">حالة</span>
          </div>
        </div>

        {/* Card 2: Overdue Cases */}
        <div
          onClick={onSelectOverdue}
          className={`p-3.5 rounded-xl border cursor-pointer transition shadow-xs ${
            safeOverdue.length > 0
              ? "border-destructive dark:border-destructive/80 bg-destructive/5 dark:bg-destructive/20 hover:bg-destructive/10"
              : "border-border dark:border-border bg-white dark:bg-muted"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${safeOverdue.length > 0 ? "text-destructive dark:text-destructive" : "text-muted-foreground"}`}>
              حالات متأخرة
            </span>
            <ShieldAlert className={`w-4 h-4 ${safeOverdue.length > 0 ? "text-destructive animate-pulse" : "text-muted-foreground"}`} />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className={`text-2xl font-black ${safeOverdue.length > 0 ? "text-destructive dark:text-destructive" : "text-foreground"}`}>
              {safeOverdue.length}
            </span>
            <span className={`text-xs ${safeOverdue.length > 0 ? "text-destructive font-semibold" : "text-muted-foreground"}`}>
              {safeOverdue.length > 0 ? "تحتاج تدخلاً سريعاً" : "لا يوجد تأخير"}
            </span>
          </div>
        </div>

        {/* Card 3: Today's Stages */}
        <div className="p-3.5 rounded-xl border border-border dark:border-border bg-white dark:bg-muted shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">إنجاز اليوم</span>
            <Zap className="w-4 h-4 text-success" />
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <div>
              <span className="text-2xl font-bold text-success dark:text-success">{wage?.todayStages ?? 0}</span>
              <span className="text-xs text-muted-foreground me-1">مراحل</span>
            </div>
            <span className="text-xs font-bold text-muted-foreground">
              +{fmtMoney(wage?.todayWage ?? 0)} ج.م
            </span>
          </div>
        </div>

        {/* Card 4: Net Balance */}
        <div className="p-3.5 rounded-xl border border-border dark:border-border bg-white dark:bg-muted shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">صافي الرصيد المستحق</span>
            <Wallet className="w-4 h-4 text-primary" />
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-black text-primary dark:text-primary">{fmtMoney(wage?.balance ?? 0)}</span>
            <span className="text-xs text-muted-foreground">ج.م</span>
          </div>
        </div>
      </div>
    </header>
  );
};

export default DentalTechHeader;
