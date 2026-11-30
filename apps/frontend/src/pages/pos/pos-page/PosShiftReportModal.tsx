import React from "react";
import {
  X,
  DollarSign,
  Package,
  TrendingUp,
  Clock,
  RotateCcw,
} from "lucide-react";
import { ShiftData } from "./types";

interface PosShiftReportModalProps {
  show: boolean;
  onClose: () => void;
  shiftData: ShiftData;
  onResetShift: () => void;
  locale: string;
  t: (key: string) => string;
}

export const PosShiftReportModal: React.FC<PosShiftReportModalProps> = ({
  show,
  onClose,
  shiftData,
  onResetShift,
  locale,
  t,
}) => {
  if (!show) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card rounded-2xl shadow-2xl max-w-lg w-full p-6">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-foreground">
            {t("pos.k_56")}
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-muted/50 rounded-full transition-colors"
          >
            <X className="h-5 w-5 text-muted-foreground" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-primary/5 rounded-xl p-4 text-center border border-primary/20">
            <DollarSign className="h-8 w-8 text-primary mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {t("posPage.totalSales")}
            </p>
            <p className="text-xl font-bold text-primary font-mono tabular-nums">
              {shiftData.totalSales.toLocaleString(locale)} {t("posPage.egp")}
            </p>
          </div>
          <div className="bg-success/10 rounded-xl p-4 text-center border border-success/30">
            <Package className="h-8 w-8 text-success mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {t("posPage.ordersCount")}
            </p>
            <p className="text-xl font-bold text-success font-mono tabular-nums">
              {shiftData.totalOrders}
            </p>
          </div>
          <div className="bg-muted/40 rounded-xl p-4 text-center border border-border/70">
            <TrendingUp className="h-8 w-8 text-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {t("posPage.totalProducts")}
            </p>
            <p className="text-xl font-bold text-foreground font-mono tabular-nums">
              {shiftData.totalItems}
            </p>
          </div>
          <div className="bg-warning/10 rounded-xl p-4 text-center border border-warning/20">
            <Clock className="h-8 w-8 text-warning mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {t("posPage.shiftStart")}
            </p>
            <p className="text-lg font-bold text-warning-foreground font-mono tabular-nums">
              {shiftData.startTime.toLocaleTimeString("ar-EG")}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onResetShift}
            className="flex-1 bg-destructive hover:bg-destructive/90 text-destructive-foreground py-3 rounded-xl font-medium flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 text-xs sm:text-sm"
          >
            <RotateCcw className="h-5 w-5" />
            {t("posPage.newShift")}
          </button>
          <button
            onClick={onClose}
            className="flex-1 bg-muted text-foreground py-3 rounded-xl font-medium hover:bg-muted/70 transition-colors text-xs sm:text-sm"
          >
            {t("posPage.close")}
          </button>
        </div>
      </div>
    </div>
  );
};
