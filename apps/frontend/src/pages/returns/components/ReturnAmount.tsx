import React from 'react';

interface ReturnAmountProps {
  value: React.ReactNode;
  currency?: string;
  className?: string;
}

// LTR-isolated so minus signs and currency codes don't flip inside RTL rows.
// Mono applies to the number only; the currency may be Arabic (ج.م).
export const ReturnAmount: React.FC<ReturnAmountProps> = ({ value, currency, className = '' }) => (
  <span dir="ltr" className={`whitespace-nowrap ${className}`}>
    <span className="font-mono tabular-nums">{value}</span>
    {currency ? (
      <>
        {' '}
        <span>{currency}</span>
      </>
    ) : null}
  </span>
);
