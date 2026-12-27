import { X as XMarkIcon } from "lucide-react";
import { DateInput } from "../../../../components/ui/DateInput";

interface DoctorsDateFilterProps {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}

export function DoctorsDateFilter({ from, to, onChange }: DoctorsDateFilterProps) {
  // The other end follows when needed, so the period is never reversed
  const changeFrom = (v: string) => v !== from && onChange(v, v && to && to < v ? v : to);
  const changeTo = (v: string) => v !== to && onChange(v && from > v ? v : from, v);

  return (
    <div className="flex w-full items-end gap-2 text-sm sm:w-auto sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
        <label htmlFor="dental-doctors-date-from" className="text-muted-foreground">
          من
        </label>
        <DateInput
          id="dental-doctors-date-from"
          className="w-full sm:w-[150px]"
          value={from}
          onChange={(e) => changeFrom(e.target.value)}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
        <label htmlFor="dental-doctors-date-to" className="text-muted-foreground">
          إلى
        </label>
        <DateInput
          id="dental-doctors-date-to"
          className="w-full sm:w-[150px]"
          value={to}
          onChange={(e) => changeTo(e.target.value)}
        />
      </div>
      {(from || to) && (
        <button
          type="button"
          onClick={() => onChange("", "")}
          className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          title="مسح التاريخ"
          aria-label="مسح التاريخ"
        >
          <XMarkIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export default DoctorsDateFilter;
