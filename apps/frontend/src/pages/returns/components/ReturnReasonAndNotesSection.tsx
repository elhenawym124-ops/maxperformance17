import React from 'react';
import { RETURN_FIELD_CLASS } from './returnDetailsConstants';

export interface ReturnReasonItem {
  id: string;
  reason: string;
  description?: string;
  categoryId?: string;
  category?: { defaultRole?: string };
}

export interface ReturnCategoryItem {
  id: string;
  name: string;
  defaultRole?: string;
}

export interface ReturnReasonAndNotesSectionProps {
  responsibleParty: string;
  setResponsibleParty: (val: string) => void;
  responsiblePartyOptions: { value: string; label: string }[];
  reasonId: string;
  setReasonId: (val: string) => void;
  reasons: ReturnReasonItem[];
  categories: ReturnCategoryItem[];
  customerNotes: string;
  setCustomerNotes: (val: string) => void;
  adminNotes: string;
  setAdminNotes: (val: string) => void;
  t: (key: string) => string;
}

const LABEL_CLASS = 'mb-1.5 block text-xs font-medium text-muted-foreground';

// Real data often repeats the reason as its description; show it only when it adds something.
export const formatReasonLabel = (reason: ReturnReasonItem): string => {
  const description = reason.description?.trim();
  return description && description !== reason.reason?.trim()
    ? `${reason.reason} - ${description}`
    : reason.reason;
};

export const ReturnReasonAndNotesSection: React.FC<ReturnReasonAndNotesSectionProps> = ({
  responsibleParty,
  setResponsibleParty,
  responsiblePartyOptions,
  reasonId,
  setReasonId,
  reasons,
  categories,
  customerNotes,
  setCustomerNotes,
  adminNotes,
  setAdminNotes,
  t,
}) => {
  // Keep the saved reason's category visible even when it doesn't match the party,
  // otherwise the select silently shows the placeholder and saving drops the reason.
  const currentReasonCategoryId = reasons.find((r) => r.id === reasonId)?.categoryId;
  const matchingCategories = categories.filter(
    (cat) =>
      cat.defaultRole !== 'OTHER' &&
      (cat.defaultRole === responsibleParty || cat.id === currentReasonCategoryId),
  );
  const otherReasons = reasons.filter((r) => {
    const cat = categories.find((c) => c.id === r.categoryId);
    return !cat || cat.defaultRole === 'OTHER';
  });

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="return-responsible-party" className={LABEL_CLASS}>
            {t('returns.k_202')}
          </label>
          <select
            id="return-responsible-party"
            value={responsibleParty}
            onChange={(e) => {
              setResponsibleParty(e.target.value);
              setReasonId('');
            }}
            className={RETURN_FIELD_CLASS}
          >
            <option value="">{t('returns.k_party_placeholder')}</option>
            {responsiblePartyOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="return-reason" className={LABEL_CLASS}>
            {t('returns.k_154')}
          </label>
          <select
            id="return-reason"
            value={reasonId}
            onChange={(e) => {
              const selectedReason = reasons.find((r) => r.id === e.target.value);
              setReasonId(e.target.value);
              if (selectedReason?.category?.defaultRole) {
                setResponsibleParty(selectedReason.category.defaultRole);
              }
            }}
            className={RETURN_FIELD_CLASS}
          >
            <option value="">{t('returns.k_30')}</option>
            {matchingCategories.map((cat) => (
              <optgroup key={cat.id} label={cat.name}>
                {reasons
                  .filter((r) => r.categoryId === cat.id)
                  .map((reason) => (
                    <option key={reason.id} value={reason.id}>
                      {formatReasonLabel(reason)}
                    </option>
                  ))}
              </optgroup>
            ))}
            {otherReasons.length > 0 && (
              <optgroup label={t('returns.k_31')}>
                {otherReasons.map((reason) => (
                  <option key={reason.id} value={reason.id}>
                    {formatReasonLabel(reason)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="return-customer-notes" className={LABEL_CLASS}>
            {t('returns.k_156')}
          </label>
          <textarea
            id="return-customer-notes"
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            rows={2}
            placeholder={t('returns.k_35')}
            className={RETURN_FIELD_CLASS}
          />
        </div>

        <div>
          <label htmlFor="return-admin-notes" className={LABEL_CLASS}>
            {t('returns.k_207')}
          </label>
          <textarea
            id="return-admin-notes"
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            rows={2}
            className={RETURN_FIELD_CLASS}
          />
        </div>
      </div>
    </>
  );
};
