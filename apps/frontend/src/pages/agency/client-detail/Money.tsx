import React from "react";
import { formatNumber } from "../dashboard/money";

/** مبلغ بعملته في سطر واحد — الرقم معزول LTR عشان ماينفصلش عن العملة ولا يتكسر بين سطرين. */
export const Money: React.FC<{ value: number; currency: string; className?: string }> = ({
  value,
  currency,
  className = "",
}) => (
  <span className={`whitespace-nowrap tabular-nums ${className}`}>
    <bdi dir="ltr">{formatNumber(value)}</bdi>{" "}
    <span className="font-sans text-[11px] font-normal text-muted-foreground">{currency}</span>
  </span>
);

export default Money;
