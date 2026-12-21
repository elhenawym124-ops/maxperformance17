import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import type {
  ReturnRequest,
  ReturnShippingCompany,
  ReturnType,
} from '../../../services/returnService';
import { parseResponsibleParty } from './returnDetailsConstants';
import { ReturnAmount } from './ReturnAmount';

const ReviewedRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3 py-0.5">
    <dt className="text-muted-foreground">{label}</dt>
    <dd>{children}</dd>
  </div>
);

export interface ReturnActivityReviewedDetailsProps {
  details: Record<string, unknown> | null;
  request: ReturnRequest;
  reasons: Array<{ id: string; reason?: string }>;
  shippingCompanies: ReturnShippingCompany[];
  returnTypes: ReturnType[];
}

export const ReturnActivityReviewedDetails: React.FC<ReturnActivityReviewedDetailsProps> = ({
  details,
  request,
  reasons,
  shippingCompanies,
  returnTypes,
}) => {
  const detailsObj = details || {};
  const resParty = parseResponsibleParty(
    (detailsObj.responsibleParty as string | undefined) || request.responsibleParty
  );

  const reasonTitle =
    (detailsObj.reason as string | undefined) ||
    (detailsObj.category as string | undefined) ||
    request.reason?.reason ||
    (request.reasonId && reasons.find((r) => r.id === request.reasonId)?.reason);

  const shippingName =
    (detailsObj.shippingCompany as string | undefined) ||
    request.shippingCompany?.name ||
    (request.shippingCompanyId &&
      shippingCompanies.find((s) => s.id === request.shippingCompanyId)?.name);

  const returnTypeName =
    (detailsObj.returnType as string | undefined) ||
    request.returnType?.name ||
    (request.returnTypeId &&
      returnTypes.find((rt) => rt.id === request.returnTypeId)?.name);

  const returnCost =
    detailsObj.shippingReturnCost !== undefined && detailsObj.shippingReturnCost !== null
      ? detailsObj.shippingReturnCost
      : request.shippingReturnCost;

  const settlement =
    detailsObj.settlementAmount !== undefined && detailsObj.settlementAmount !== null
      ? detailsObj.settlementAmount
      : request.settlementAmount;

  const admNotes = (detailsObj.adminNotes as string | undefined) || request.adminNotes;
  const custNotes = (detailsObj.customerNotes as string | undefined) || request.customerNotes;

  const hasFields =
    resParty ||
    reasonTitle ||
    shippingName ||
    returnTypeName ||
    returnCost != null ||
    settlement != null ||
    admNotes ||
    custNotes;
  if (!hasFields) {
    return (
      <div className="flex items-center gap-2 rounded-md bg-success/10 p-2.5 text-xs text-foreground">
        <CheckCircle2 size={15} className="shrink-0 text-success" />
        <span>تمت مراجعة طلب الإرجاع واعتماده بنجاح.</span>
      </div>
    );
  }

  const currency = request.order?.currency || 'ج.م';

  return (
    <div className="space-y-2 rounded-md bg-muted/40 p-3 text-xs">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {resParty && (
          <ReviewedRow label="الجهة المسؤولة:">
            <span className="rounded bg-primary/10 px-2 py-0.5 font-semibold text-primary">{resParty}</span>
          </ReviewedRow>
        )}
        {reasonTitle && (
          <ReviewedRow label="سبب الإرجاع:">
            <span className="font-semibold text-foreground">{reasonTitle}</span>
          </ReviewedRow>
        )}
        {shippingName && (
          <ReviewedRow label="شركة الشحن:">
            <span className="font-medium text-foreground">{shippingName}</span>
          </ReviewedRow>
        )}
        {returnTypeName && (
          <ReviewedRow label="نوع المرتجع:">
            <span className="font-medium text-foreground">{returnTypeName}</span>
          </ReviewedRow>
        )}
        {returnCost != null && returnCost !== '' && (
          <ReviewedRow label="تكلفة الشحن الراجع:">
            <ReturnAmount value={String(returnCost)} currency={currency} className="font-semibold text-destructive" />
          </ReviewedRow>
        )}
        {settlement != null && settlement !== '' && (
          <ReviewedRow label="صافي التسوية:">
            <ReturnAmount
              value={String(settlement)}
              currency={currency}
              className={`font-semibold ${Number(settlement) >= 0 ? 'text-success' : 'text-destructive'}`}
            />
          </ReviewedRow>
        )}
      </dl>

      {admNotes && (
        <div className="border-t border-border/70 pt-2">
          <span className="mb-0.5 block font-semibold text-muted-foreground">ملاحظات الإدارة:</span>
          <p className="text-foreground">{admNotes}</p>
        </div>
      )}

      {custNotes && (
        <div className="border-t border-border/70 pt-2">
          <span className="mb-0.5 block font-semibold text-muted-foreground">ملاحظات العميل:</span>
          <p className="text-foreground">{custNotes}</p>
        </div>
      )}
    </div>
  );
};
