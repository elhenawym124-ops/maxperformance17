import React from "react";
import { fmtDate, type DentalLabDoctor } from "../../../../shared";
import { DELIVERY_LABELS, type DeliveryChoice } from "../../../utils/deliveryChoice";

interface StatementPrintableHeaderProps {
  doctor: DentalLabDoctor;
  from: string;
  to: string;
  delivery: DeliveryChoice;
}

export const StatementPrintableHeader: React.FC<StatementPrintableHeaderProps> = ({
  doctor,
  from,
  to,
  delivery,
}) => {
  return (
    <div className="hidden print:block pb-4 mb-4 border-b-2 border-border">
      <div className="flex justify-between items-start">
        <div className="text-right">
          <h1 className="text-xl font-bold text-foreground">
            كشف حساب العميل - معمل الأسنان
          </h1>
          <p className="text-sm font-semibold text-foreground mt-1">
            العميل / الطبيب: {doctor.name}{" "}
            {doctor.clinicName ? `(${doctor.clinicName})` : ""}
          </p>
          {doctor.phone && (
            <p className="text-xs text-foreground">هاتف: {doctor.phone}</p>
          )}
        </div>
        <div className="text-left text-xs text-foreground space-y-1 font-mono tabular-nums">
          <p className="font-semibold text-foreground">
            تاريخ الاستخراج: {new Date().toLocaleDateString("ar-EG")}
          </p>
          {from && <p>الفترة من: {fmtDate(from)}</p>}
          {to && <p>إلى: {fmtDate(to)}</p>}
          {delivery && <p className="font-sans">الحالات: {DELIVERY_LABELS[delivery]}</p>}
        </div>
      </div>
    </div>
  );
};

export default StatementPrintableHeader;
