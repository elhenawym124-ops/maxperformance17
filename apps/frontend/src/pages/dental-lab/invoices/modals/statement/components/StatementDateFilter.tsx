import React from "react";
import { DateInput } from '../../../../../../components/ui/DateInput';
import { DeliverySelect } from "../../../components/DeliverySelect";
import type { DeliveryChoice } from "../../../utils/deliveryChoice";

interface StatementDateFilterProps {
  from: string;
  to: string;
  onFromChange: (val: string) => void;
  onToChange: (val: string) => void;
  onClear: () => void;
  delivery: DeliveryChoice;
  onDeliveryChange: (choice: DeliveryChoice) => void;
}

export const StatementDateFilter: React.FC<StatementDateFilterProps> = ({
  from,
  to,
  onFromChange,
  onToChange,
  onClear,
  delivery,
  onDeliveryChange,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-2.5 pb-3 border-b dark:border-border text-xs print:hidden">
      <span className="font-semibold text-foreground dark:text-muted-foreground">
        الفترة:
      </span>
      <div className="flex items-center gap-1.5">
        <span>من:</span>
        <DateInput
          aria-label="تاريخ البداية"
          value={from}
          onChange={(e) => onFromChange(e.target.value)}
          className="border dark:border-border rounded px-2 py-1 text-xs dark:bg-muted"
        />
      </div>
      <div className="flex items-center gap-1.5">
        <span>إلى:</span>
        <DateInput
          aria-label="تاريخ النهاية"
          value={to}
          onChange={(e) => onToChange(e.target.value)}
          className="border dark:border-border rounded px-2 py-1 text-xs dark:bg-muted"
        />
      </div>
      {(from || to) && (
        <button
          type="button"
          onClick={onClear}
          className="text-xs text-primary dark:text-primary hover:underline"
        >
          عرض الكل
        </button>
      )}
      <DeliverySelect value={delivery} onChange={onDeliveryChange} className="px-2 py-1 text-xs" />
    </div>
  );
};

export default StatementDateFilter;
