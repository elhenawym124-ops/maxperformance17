import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { ReturnRequest } from '../../../services/returnService';
import { ReturnAmount } from './ReturnAmount';

export interface ReturnSettlementSummaryBarProps {
  request: ReturnRequest;
}

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="flex items-center gap-1.5">{children}</dd>
  </div>
);

export const ReturnSettlementSummaryBar: React.FC<ReturnSettlementSummaryBarProps> = ({
  request,
}) => {
  const hasFinancialData = Boolean(
    request.order?.codDepositPaid || request.shippingReturnCost || request.settlementAmount
  );

  if (!hasFinancialData) {
    return null;
  }

  const orderCurrency = request.order?.currency || 'EGP';

  return (
    <section className="space-y-3 pb-4">
      <h3 className="text-sm font-semibold text-foreground">التسوية المالية</h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-md bg-muted/40 px-3 py-2.5 text-sm sm:grid-cols-2">
        {request.order?.codDepositPaid && (
          <Row label="دفعة مسبقة (COD Deposit)">
            <ReturnAmount
              value={request.order.codDepositAmount}
              currency={orderCurrency}
              className="font-medium text-foreground"
            />
            {request.order.codDepositRefunded ? (
              <span className="inline-flex items-center gap-1 rounded bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
                <CheckCircle2 size={12} />
                مستردة
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive">
                <XCircle size={12} />
                لم تسترد
              </span>
            )}
          </Row>
        )}
        {request.shippingReturnCost !== undefined && request.shippingReturnCost !== null && (
          <Row label="تكلفة الشحن الراجع">
            <ReturnAmount
              value={request.shippingReturnCost}
              currency={orderCurrency}
              className="font-semibold text-destructive"
            />
          </Row>
        )}
        {request.settlementAmount !== undefined && request.settlementAmount !== null && (
          <Row label="صافي التسوية">
            <ReturnAmount
              value={request.settlementAmount}
              currency={orderCurrency}
              className={`font-semibold ${
                Number(request.settlementAmount) >= 0 ? 'text-success' : 'text-destructive'
              }`}
            />
          </Row>
        )}
        {request.productCondition && (
          <Row label="حالة المنتج عند الاستلام">
            <span className="font-medium text-foreground">{request.productCondition}</span>
          </Row>
        )}
      </dl>
    </section>
  );
};
