import React, { useEffect, useState } from "react";
import { Lock, Unlock, CheckCircle2, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "../../../services/api";
import { toast } from "sonner";

interface MonthlyClosingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

export const MonthlyClosingDialog: React.FC<MonthlyClosingDialogProps> = ({
  open,
  onOpenChange,
  onSuccess,
}) => {
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [autoCalculatePayroll, setAutoCalculatePayroll] = useState(true);
  const [notes, setNotes] = useState("");
  const [closingData, setClosingData] = useState<any>(null);

  const loadStatus = async (y: number, m: number) => {
    try {
      setLoading(true);
      const res = await api.get(`/hr/attendance/monthly-closing?year=${y}&month=${m}`);
      setClosingData(res.data?.data || null);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "تعذر تحميل حالة تقفيل الشهر");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadStatus(year, month);
    }
  }, [open, year, month]);

  const handleCloseMonth = async () => {
    try {
      setSubmitting(true);
      const res = await api.post("/hr/attendance/close-month", {
        year,
        month,
        notes: notes.trim() || undefined,
        autoCalculatePayroll,
      });
      toast.success(res.data?.message || `تم تقفيل شهر ${year}-${String(month).padStart(2, "0")} بنجاح`);
      await loadStatus(year, month);
      onSuccess?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "فشل تقفيل الشهر");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopenMonth = async () => {
    try {
      setSubmitting(true);
      const res = await api.post("/hr/attendance/reopen-month", {
        year,
        month,
        reason: notes.trim() || undefined,
      });
      toast.success(res.data?.message || "تم إعادة فتح الشهر");
      await loadStatus(year, month);
      onSuccess?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "فشل إعادة فتح الشهر (متاح للمالك/الأدمن)");
    } finally {
      setSubmitting(false);
    }
  };

  const isClosed = Boolean(closingData?.isClosed);
  const summary = closingData?.closing?.summary;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            {isClosed ? <Lock className="h-4 w-4 text-amber-600" /> : <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            تقفيل حسابات شهر الحضور والغياب
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">الشهر</Label>
              <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ARABIC_MONTHS.map((label, idx) => (
                    <SelectItem key={idx + 1} value={String(idx + 1)}>
                      {idx + 1} - {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">السنة</Label>
              <Input
                type="number"
                className="h-9"
                min={2020}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || now.getFullYear())}
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-6 text-muted-foreground text-xs gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              جاري فحص حالة الشهر...
            </div>
          ) : (
            <div className={`rounded-lg border p-3 text-xs space-y-2 ${isClosed ? "bg-amber-50/70 border-amber-200 dark:bg-amber-950/20" : "bg-muted/40 border-border"}`}>
              <div className="flex items-center justify-between font-semibold">
                <span>حالة الفترة ({closingData?.periodKey || `${year}-${String(month).padStart(2, "0")}`})</span>
                <span className={isClosed ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}>
                  {isClosed ? "مُقفل (محمي من التعديل)" : "مفتوح"}
                </span>
              </div>
              {summary && (
                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] text-muted-foreground">
                  <div>الموظفين: <strong className="text-foreground">{summary.totalEmployees}</strong></div>
                  <div>أيام حضور: <strong className="text-foreground">{summary.totalPresentDays}</strong></div>
                  <div>أيام غياب: <strong className="text-foreground">{summary.totalAbsentDays}</strong></div>
                  <div>تأخير (أيام): <strong className="text-foreground">{summary.totalLateDays}</strong></div>
                  <div>ساعات عمل: <strong className="text-foreground">{summary.totalWorkHours}</strong></div>
                  <div>إضافي: <strong className="text-foreground">{summary.totalOvertimeHours}</strong></div>
                </div>
              )}
              {closingData?.closing?.closedAt && (
                <p className="text-[11px] text-muted-foreground">
                  آخر تقفيل بواسطة: {closingData.closing.closedByName || "الإدارة"} —{" "}
                  {new Date(closingData.closing.closedAt).toLocaleDateString("ar-EG")}
                </p>
              )}
            </div>
          )}

          {!isClosed && (
            <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoCalculatePayroll}
                onChange={(e) => setAutoCalculatePayroll(e.target.checked)}
                className="rounded border-border"
              />
              <span>حساب كشوف الرواتب وخصومات الحضور والغياب تلقائياً مع التقفيل</span>
            </label>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">{isClosed ? "سبب إعادة الفتح (اختياري)" : "ملاحظات التقفيل (اختياري)"}</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isClosed ? "مثال: تعديل بصمة متأخرة لموظف" : "مثال: مراجعة واعتماد شهر ديسمبر"}
              className="h-9 text-xs"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={submitting}>
            إغلاق
          </Button>
          {isClosed ? (
            <Button size="sm" variant="destructive" onClick={handleReopenMonth} disabled={submitting || loading} className="gap-1.5">
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}
              إعادة فتح الشهر
            </Button>
          ) : (
            <Button size="sm" onClick={handleCloseMonth} disabled={submitting || loading} className="gap-1.5">
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
              اعتماد وتقفيل الشهر
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
