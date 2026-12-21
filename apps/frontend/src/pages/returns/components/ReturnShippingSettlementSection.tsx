import React from 'react';
import { Truck } from 'lucide-react';
import type {
  ReturnRequest,
  ReturnShippingCompany,
  ReturnType,
} from '../../../services/returnService';
import { RETURN_FIELD_CLASS } from './returnDetailsConstants';
import { ReturnAmount } from './ReturnAmount';

export interface ReturnShippingSettlementSectionProps {
  request: ReturnRequest;
  shippingCompanyId: string;
  handleShippingCompanyChange: (val: string) => void;
  shippingCompanies: ReturnShippingCompany[];
  returnTypeId: string;
  handleReturnTypeChange: (val: string) => void;
  returnTypes: ReturnType[];
  getSuggestedCost: (type: ReturnType | undefined) => number;
  shippingReturnCost: string;
  setShippingReturnCost: (val: string) => void;
  settlementAmount: string;
  setSettlementAmount: (val: string) => void;
  t: (key: string) => string;
}

const LABEL_CLASS = 'mb-1.5 block text-xs font-medium text-muted-foreground';
const AMOUNT_FIELD_CLASS = `${RETURN_FIELD_CLASS} font-mono tabular-nums text-end`;

export const ReturnShippingSettlementSection: React.FC<ReturnShippingSettlementSectionProps> = ({
  request,
  shippingCompanyId,
  handleShippingCompanyChange,
  shippingCompanies,
  returnTypeId,
  handleReturnTypeChange,
  returnTypes,
  getSuggestedCost,
  shippingReturnCost,
  setShippingReturnCost,
  settlementAmount,
  setSettlementAmount,
  t,
}) => {
  const selectedReturnType =
    returnTypes.find((x) => x.id === returnTypeId) ||
    shippingCompanies.flatMap((c) => c.returnTypes || []).find((x) => x.id === returnTypeId);

  const suggestedCost = selectedReturnType ? getSuggestedCost(selectedReturnType) : null;
  const currency = request.order?.currency || t('returns.k_22') || 'EGP';
  const canApplySuggested =
    suggestedCost !== null &&
    (shippingReturnCost.trim() === '' || Number(shippingReturnCost) !== suggestedCost);

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="return-shipping-company" className={LABEL_CLASS}>
            {t('returns.k_254')}
          </label>
          <select
            id="return-shipping-company"
            value={shippingCompanyId}
            onChange={(e) => handleShippingCompanyChange(e.target.value)}
            className={RETURN_FIELD_CLASS}
          >
            <option value="">{t('returns.k_264') || '-- اختر شركة الشحن --'}</option>
            {shippingCompanies.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="return-type" className={LABEL_CLASS}>
            {t('returns.k_255')}
          </label>
          <select
            id="return-type"
            value={returnTypeId}
            onChange={(e) => handleReturnTypeChange(e.target.value)}
            disabled={returnTypes.length === 0}
            className={RETURN_FIELD_CLASS}
          >
            <option value="">{t('returns.k_265') || '-- اختر نوع المرتجع --'}</option>
            {returnTypes.map((rt) => (
              <option key={rt.id} value={rt.id}>
                {rt.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {suggestedCost !== null && (
        <div className="flex items-center gap-2 rounded-md bg-primary/10 px-3 py-2 text-xs font-medium text-foreground">
          <Truck size={14} className="shrink-0 text-primary" />
          <span className="flex-1">
            {t('returns.k_256')}:{' '}
            <ReturnAmount value={suggestedCost} currency={currency} className="font-semibold text-primary" />
          </span>
          {canApplySuggested && (
            <button
              type="button"
              onClick={() => setShippingReturnCost(String(suggestedCost))}
              className="shrink-0 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97]"
            >
              تطبيق
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="return-shipping-cost" className={LABEL_CLASS}>
            {t('returns.k_228')}
          </label>
          <input
            id="return-shipping-cost"
            type="number"
            step="0.01"
            dir="ltr"
            value={shippingReturnCost}
            onChange={(e) => setShippingReturnCost(e.target.value)}
            placeholder="0.00"
            className={AMOUNT_FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor="return-settlement-amount" className={LABEL_CLASS}>
            {t('returns.k_229')}
          </label>
          <input
            id="return-settlement-amount"
            type="number"
            step="0.01"
            dir="ltr"
            value={settlementAmount}
            onChange={(e) => setSettlementAmount(e.target.value)}
            placeholder="0.00"
            className={AMOUNT_FIELD_CLASS}
          />
        </div>
      </div>
    </>
  );
};
