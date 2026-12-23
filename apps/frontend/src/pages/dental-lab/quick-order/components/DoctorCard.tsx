import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Stethoscope,
  Users2,
} from "lucide-react";
import { fmtMoney } from "../../shared";
import type { DoctorCardProps } from "../types/quickOrderTypes";

export function DoctorCard({ doctor, selected, onSelect }: DoctorCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={[
        "w-full text-right rounded-xl border-2 p-3 transition text-start",
        selected
          ? "border-primary bg-primary/10 dark:bg-primary/25 ring-1 ring-primary"
          : "border-border dark:border-border hover:border-primary dark:hover:border-primary bg-card",
      ].join(" ")}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold text-foreground flex items-center gap-1.5">
          <Stethoscope className="w-4 h-4 text-primary" />
          {doctor.name}
        </div>
        {selected && <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />}
      </div>
      {doctor.clinicName && (
        <div className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
          <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
          {doctor.clinicName}
        </div>
      )}
      {doctor.phone && (
        <div className="text-xs text-muted-foreground/80 mt-0.5 font-mono" dir="ltr">
          {doctor.phone}
        </div>
      )}
      {Array.isArray(doctor.doctors) && doctor.doctors.length > 0 && (
        <div className="text-[11px] text-primary dark:text-primary flex items-center gap-1 mt-1 font-medium font-mono tabular-nums">
          <Users2 className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>يضم {doctor.doctors.length} أطباء بالعيادة</span>
        </div>
      )}
      <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-[11px]">
        <div className="bg-muted dark:bg-muted rounded p-1.5 text-center">
          <div className="text-muted-foreground">الرصيد المعلق</div>
          <div
            className={`font-bold font-mono tabular-nums ${
              Number(doctor.outstanding) > 0 ? "text-warning-foreground dark:text-warning" : "text-foreground"
            }`}
            dir="ltr"
          >
            {fmtMoney(doctor.outstanding)}
          </div>
        </div>
        <div className="bg-muted dark:bg-muted rounded p-1.5 text-center">
          <div className="text-muted-foreground">حالات نشطة</div>
          <div className="font-bold text-primary dark:text-primary font-mono tabular-nums" dir="ltr">
            {doctor.activeCases ?? 0}
          </div>
        </div>
        <div className="bg-muted dark:bg-muted rounded p-1.5 text-center">
          <div className="text-muted-foreground">حد الائتمان</div>
          <div className="font-bold text-success dark:text-success font-mono tabular-nums" dir="ltr">
            {doctor.creditLimit ? fmtMoney(doctor.creditLimit) : "…"}
          </div>
        </div>
      </div>
      {doctor.creditExceeded && (
        <div className="text-[11px] text-destructive dark:text-destructive font-semibold mt-1.5 flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>تنبيه: الطبيب تجاوز حد الائتمان المسموح</span>
        </div>
      )}
    </button>
  );
}

export default DoctorCard;
