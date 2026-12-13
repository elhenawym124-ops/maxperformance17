import React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { AR_MONTHS } from "./money";

interface MonthPickerProps {
  /** "YYYY-MM" */
  value: string;
  onChange: (month: string) => void;
  className?: string;
}

/**
 * اختيار الشهر بالعربي — بديل <input type="month"> اللي بيعرض الشهر بالإنجليزي
 * حسب لغة المتصفح، وبيختلف شكله من جهاز لجهاز.
 */
export const MonthPicker: React.FC<MonthPickerProps> = ({ value, onChange, className = "" }) => {
  const year = value.slice(0, 4) || String(new Date().getFullYear());
  const month = String(Number(value.slice(5, 7)) || 1);
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 5 }, (_, i) => String(currentYear - 2 + i));
  if (!years.includes(year)) years.push(year);

  const setMonth = (m: string | null) =>
    onChange(`${year}-${String(Number(m) || 1).padStart(2, "0")}`);
  const setYear = (y: string | null) =>
    onChange(`${String(y || year)}-${String(Number(month) || 1).padStart(2, "0")}`);

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      {/* العرض بيتحدد على الغلاف: SelectTrigger عنده w-full افتراضي بيلغي أي عرض عليه */}
      <div className="min-w-0 flex-1">
        <Select value={month} onValueChange={setMonth}>
          <SelectTrigger
            aria-label="الشهر"
            className="min-h-11 w-full rounded-lg bg-card text-[13px] font-semibold sm:min-h-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AR_MONTHS.map((label, i) => (
              <SelectItem key={label} value={String(i + 1)}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="w-[92px] shrink-0">
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger
            aria-label="السنة"
            className="min-h-11 w-full rounded-lg bg-card text-[13px] font-semibold tabular-nums sm:min-h-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((y) => (
              <SelectItem key={y} value={y}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};
