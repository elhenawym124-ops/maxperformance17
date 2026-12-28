import type { DentalInvoice } from "../../../../shared";

interface InvoiceSingleCaseCardProps {
  invoiceCase: NonNullable<DentalInvoice["case"]>;
}

/** Technical details the invoice table has no column for. */
export function InvoiceSingleCaseCard({ invoiceCase }: InvoiceSingleCaseCardProps) {
  const details = [
    ["الأسنان", invoiceCase.teeth],
    ["اللون (Shade)", invoiceCase.shade],
    ["الخامة", invoiceCase.material],
  ].filter(([, value]) => value);
  if (details.length === 0) return null;

  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1">
      {details.map(([label, value]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="text-muted-foreground">{label}:</dt>
          <dd className="font-semibold text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
