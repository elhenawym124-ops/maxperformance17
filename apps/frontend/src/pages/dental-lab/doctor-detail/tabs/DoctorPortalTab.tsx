import { toast } from "sonner";
import { Building2, Copy, KeyRound } from "lucide-react";
import { fmtDateTime, fmtMoney } from "../../shared";
import type { DoctorPortalTabProps } from "../types/doctorDetailTypes";

export function DoctorPortalTab({
  doctor,
  onOpenPinDialog,
  onOpenEditModal,
}: DoctorPortalTabProps) {
  const handleCopyPortalLink = () => {
    const url = `${window.location.origin}/dental-portal`;
    navigator.clipboard.writeText(url);
    toast.success("تم نسخ رابط بوابة الأطباء");
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Card 1: Portal Access */}
      <div className="bg-card rounded-xl border dark:border-border p-5 space-y-4 shadow-xs">
        <div className="flex items-center gap-2 text-primary font-bold">
          <KeyRound className="w-5 h-5" />
          <h3>بوابة الأطباء الذاتية (Doctor Portal)</h3>
        </div>
        <p className="text-sm text-foreground dark:text-muted-foreground">
          تتيح البوابة للدكتور تسجيل ومتابعة طلبات التركيبات مباشرة، رفع ملفات السكانات والأشعة ثلاثية الأبعاد، واستعراض ومراجعة التصاميم.
        </p>

        <div className="p-3 bg-muted dark:bg-muted rounded-xl space-y-2 text-sm">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">حالة البوابة:</span>
            <span
              className={`font-semibold ${
                doctor.hasPortalPin ? "text-success" : "text-warning"
              }`}
            >
              {doctor.hasPortalPin ? "مفعلة ومحمية بـ PIN" : "غير مفعلة (لا يوجد PIN)"}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">رقم الهاتف للدخول:</span>
            <span className="font-mono font-bold" dir="ltr">
              {doctor.phone || "غير مسجل"}
            </span>
          </div>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row gap-2">
          <button
            onClick={onOpenPinDialog}
            className="flex-1 px-4 py-2 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary flex items-center justify-center gap-2 transition-colors"
          >
            <KeyRound className="w-4 h-4" />
            <span>{doctor.hasPortalPin ? "تغيير رمز الدخول (PIN)" : "تعيين رمز الدخول (PIN)"}</span>
          </button>

          <button
            onClick={handleCopyPortalLink}
            className="px-4 py-2 border dark:border-border rounded-xl text-sm font-medium hover:bg-muted/50 flex items-center justify-center gap-2 transition-colors"
          >
            <Copy className="w-4 h-4" />
            <span>نسخ رابط البوابة</span>
          </button>
        </div>
      </div>

      {/* Card 2: Contact & Registration Details */}
      <div className="bg-card rounded-xl border dark:border-border p-5 space-y-4 shadow-xs">
        <div className="flex items-center gap-2 text-primary dark:text-primary font-bold">
          <Building2 className="w-5 h-5" />
          <h3>بيانات الاتصال والعيادة</h3>
        </div>

        <div className="divide-y dark:divide-border text-sm">
          <div className="py-2.5 flex justify-between">
            <span className="text-muted-foreground">اسم الطبيب:</span>
            <span className="font-bold text-foreground">{doctor.name}</span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-muted-foreground">رقم الهاتف:</span>
            <span className="font-mono" dir="ltr">
              {doctor.phone || "…"}
            </span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-muted-foreground">اسم العيادة / المركز:</span>
            <span>{doctor.clinicName || "…"}</span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-muted-foreground">المحافظة / العنوان:</span>
            <span>{doctor.governorate || "…"}</span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-muted-foreground">حد الائتمان المسموح:</span>
            <span className="font-bold font-mono tabular-nums">
              {doctor.creditLimit ? `${fmtMoney(doctor.creditLimit)} ج.م` : "مفتوح"}
            </span>
          </div>
          <div className="py-2.5 flex justify-between">
            <span className="text-muted-foreground">تاريخ التسجيل:</span>
            <span className="font-mono tabular-nums">
              {doctor.createdAt ? fmtDateTime(doctor.createdAt) : "…"}
            </span>
          </div>
        </div>

        <button
          onClick={onOpenEditModal}
          className="w-full px-4 py-2 border border-primary dark:border-primary text-primary dark:text-primary bg-primary/10 dark:bg-primary/20 rounded-xl text-sm font-semibold hover:bg-primary/20 transition-colors"
        >
          تعديل كامل الملف
        </button>
      </div>
    </div>
  );
}

export default DoctorPortalTab;
