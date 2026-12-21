import React from 'react';
import { useTranslation } from 'react-i18next';
import { Phone, MessageCircle, Calendar } from 'lucide-react';
import { ContactAttempt } from '../../../services/returnService';
import { CONTACT_RESULTS_MAP, RETURN_FIELD_CLASS } from './returnDetailsConstants';
import { formatReturnDateTime } from './returnDateFormat';

interface ReturnContactHistoryTabProps {
  handleAddContact: (e: React.FormEvent) => void;
  contactMethod: string;
  setContactMethod: (val: string) => void;
  contactResult: string;
  setContactResult: (val: string) => void;
  contactNotes: string;
  setContactNotes: (val: string) => void;
  loadingLogs: boolean;
  contactHistory: ContactAttempt[];
}

const LABEL_CLASS = 'mb-1.5 block text-xs font-medium text-muted-foreground';

export const ReturnContactHistoryTab: React.FC<ReturnContactHistoryTabProps> = ({
  handleAddContact,
  contactMethod,
  setContactMethod,
  contactResult,
  setContactResult,
  contactNotes,
  setContactNotes,
  loadingLogs,
  contactHistory,
}) => {
  const { t } = useTranslation();

  return (
    <div className="divide-y divide-border/70">
      {/* Add Attempt Form */}
      <form onSubmit={handleAddContact} className="space-y-4 pb-4">
        <h3 className="text-sm font-semibold text-foreground">{t('returns.k_209')}</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="return-contact-method" className={LABEL_CLASS}>
              {t('returns.k_210')}
            </label>
            <select
              id="return-contact-method"
              value={contactMethod}
              onChange={(e) => setContactMethod(e.target.value)}
              className={RETURN_FIELD_CLASS}
            >
              <option value="PHONE">{t('returns.k_126')}</option>
              <option value="WHATSAPP">{t('returns.k_127')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="return-contact-result" className={LABEL_CLASS}>
              {t('returns.k_211')}
            </label>
            <select
              id="return-contact-result"
              value={contactResult}
              onChange={(e) => setContactResult(e.target.value)}
              className={RETURN_FIELD_CLASS}
            >
              <option value="NO_ANSWER">{t('returns.k_128')}</option>
              <option value="ANSWERED">{t('returns.k_129')}</option>
              <option value="BUSY">{t('returns.k_130')}</option>
              <option value="WRONG_NUMBER">{t('returns.k_131')}</option>
              <option value="CALL_BACK_LATER">{t('returns.k_212')}</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="return-contact-notes" className={LABEL_CLASS}>
            {t('returns.k_213')}
          </label>
          <textarea
            id="return-contact-notes"
            value={contactNotes}
            onChange={(e) => setContactNotes(e.target.value)}
            className={RETURN_FIELD_CLASS}
            rows={2}
            placeholder={t('returns.k_132')}
          />
        </div>
        <button
          type="submit"
          className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97] sm:w-auto sm:px-6"
        >
          {t('returns.k_214')}
        </button>
      </form>

      {/* History List */}
      <section className="space-y-3 pt-4">
        <h3 className="text-sm font-semibold text-foreground">{t('returns.k_215')}</h3>
        {loadingLogs ? (
          <p className="text-center text-sm text-muted-foreground">{t('returns.k_144')}</p>
        ) : contactHistory.length === 0 ? (
          <div className="rounded-md bg-muted/40 py-8 text-center text-sm text-muted-foreground">
            {t('returns.k_216')}
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {contactHistory.map((attempt) => (
              <li key={attempt.id} className="flex items-start gap-3 py-3 first:pt-0">
                <div
                  className={`shrink-0 rounded-full p-2 ${
                    attempt.method === 'WHATSAPP'
                      ? 'bg-success/10 text-success'
                      : 'bg-primary/10 text-primary'
                  }`}
                >
                  {attempt.method === 'WHATSAPP' ? <MessageCircle size={16} /> : <Phone size={16} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="mb-1 block text-sm font-semibold text-foreground">
                        {attempt.user?.firstName} {attempt.user?.lastName}
                      </span>
                      <span className="rounded-full border border-border/70 bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {CONTACT_RESULTS_MAP[attempt.result] || attempt.result}
                      </span>
                    </div>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                      <Calendar size={12} />
                      {formatReturnDateTime(attempt.createdAt)}
                    </span>
                  </div>
                  {attempt.notes && (
                    <p className="mt-2 rounded-md bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                      "{attempt.notes}"
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
