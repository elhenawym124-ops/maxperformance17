import { DELIVERY_LABELS, type DeliveryChoice } from "../utils/deliveryChoice";

interface DeliverySelectProps {
  value: DeliveryChoice;
  onChange: (choice: DeliveryChoice) => void;
  className?: string;
}

export function DeliverySelect({ value, onChange, className = "" }: DeliverySelectProps) {
  return (
    <select
      aria-label="الحالات في الفاتورة"
      value={value}
      onChange={(e) => onChange(e.target.value as DeliveryChoice)}
      className={`border border-border bg-card text-foreground rounded-lg cursor-pointer ${className}`}
    >
      {Object.entries(DELIVERY_LABELS).map(([choice, label]) => (
        <option key={choice} value={choice}>
          {label}
        </option>
      ))}
    </select>
  );
}
