import React, { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { ReturnRequest } from '../../services/returnService';
import { useReturnDetailsModal } from './hooks/useReturnDetailsModal';
import { ReturnDetailsTab } from './components/ReturnDetailsTab';
import { ReturnContactHistoryTab } from './components/ReturnContactHistoryTab';
import { ReturnActivityTimelineTab } from './components/ReturnActivityTimelineTab';
import { ReturnWhatsappLogsTab } from './components/ReturnWhatsappLogsTab';
import { formatReturnDateTime } from './components/returnDateFormat';
import type { ReturnDetailsTabKey } from './components/ReturnRequestsTable';

export interface ReturnDetailsModalProps {
  request: ReturnRequest;
  initialTab?: ReturnDetailsTabKey;
  onClose: () => void;
  onUpdate: () => void;
}

const ReturnDetailsModal: React.FC<ReturnDetailsModalProps> = ({
  request,
  initialTab = 'details',
  onClose,
  onUpdate,
}) => {
  const { t } = useTranslation();
  const {
    activeTab,
    setActiveTab,
    contactHistory,
    activityLog,
    whatsappLogs,
    whatsappSummary,
    loadingLogs,
    contactMethod,
    setContactMethod,
    contactResult,
    setContactResult,
    contactNotes,
    setContactNotes,
    reasonId,
    setReasonId,
    customerNotes,
    setCustomerNotes,
    responsibleParty,
    setResponsibleParty,
    adminNotes,
    setAdminNotes,
    shippingReturnCost,
    setShippingReturnCost,
    settlementAmount,
    setSettlementAmount,
    submittingReview,
    shippingCompanies,
    returnTypes,
    shippingCompanyId,
    returnTypeId,
    categories,
    reasons,
    responsiblePartyOptions,
    activityFilter,
    setActivityFilter,
    handleShippingCompanyChange,
    handleReturnTypeChange,
    getSuggestedCost,
    handleSaveReview,
    handleAddContact,
    isDirty,
  } = useReturnDetailsModal(request, onUpdate, initialTab);

  const requestClose = useCallback(() => {
    if (isDirty && !window.confirm('لديك تعديلات غير محفوظة. هل تريد الإغلاق دون حفظ؟')) return;
    onClose();
  }, [isDirty, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose]);

  const tabs: { key: ReturnDetailsTabKey; label: string; count?: number }[] = [
    { key: 'details', label: String(t('returns.k_190')) },
    { key: 'contact', label: String(t('returns.k_191')) },
    { key: 'activity', label: String(t('returns.k_192')) },
    { key: 'whatsapp', label: 'إشعارات الواتساب', count: whatsappLogs.length },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/35 sm:items-center sm:p-4"
      dir="rtl"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="return-details-title"
        className="flex h-dvh w-full flex-col bg-card sm:h-[80vh] sm:max-w-2xl sm:rounded-lg sm:border sm:border-border/70 sm:shadow-xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
          <div className="min-w-0">
            <h2 id="return-details-title" className="text-base font-semibold text-foreground sm:text-lg">
              {t('returns.k_189')}{' '}
              <span className="font-mono tabular-nums" dir="ltr">
                {request.order?.orderNumber}
              </span>
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums sm:text-sm">
              {formatReturnDateTime(request.createdAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={String(t('returns.k_220'))}
            autoFocus
            className="-me-1 shrink-0 rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-[0.97]"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex shrink-0 overflow-x-auto scrollbar-none border-b border-border/70">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition active:scale-[0.97] ${
                activeTab === tab.key
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count ? (
                <span className="rounded-full border border-border/70 bg-muted px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-foreground">
                  {tab.count}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'details' && (
            <ReturnDetailsTab
              request={request}
              responsibleParty={responsibleParty}
              setResponsibleParty={setResponsibleParty}
              responsiblePartyOptions={responsiblePartyOptions}
              reasonId={reasonId}
              setReasonId={setReasonId}
              reasons={reasons}
              categories={categories}
              customerNotes={customerNotes}
              setCustomerNotes={setCustomerNotes}
              adminNotes={adminNotes}
              setAdminNotes={setAdminNotes}
              shippingCompanyId={shippingCompanyId}
              handleShippingCompanyChange={handleShippingCompanyChange}
              shippingCompanies={shippingCompanies}
              returnTypeId={returnTypeId}
              handleReturnTypeChange={handleReturnTypeChange}
              returnTypes={returnTypes}
              getSuggestedCost={getSuggestedCost}
              shippingReturnCost={shippingReturnCost}
              setShippingReturnCost={setShippingReturnCost}
              settlementAmount={settlementAmount}
              setSettlementAmount={setSettlementAmount}
            />
          )}

          {activeTab === 'contact' && (
            <ReturnContactHistoryTab
              handleAddContact={handleAddContact}
              contactMethod={contactMethod}
              setContactMethod={setContactMethod}
              contactResult={contactResult}
              setContactResult={setContactResult}
              contactNotes={contactNotes}
              setContactNotes={setContactNotes}
              loadingLogs={loadingLogs}
              contactHistory={contactHistory}
            />
          )}

          {activeTab === 'activity' && (
            <ReturnActivityTimelineTab
              request={request}
              loadingLogs={loadingLogs}
              activityLog={activityLog}
              activityFilter={activityFilter}
              setActivityFilter={setActivityFilter}
              reasons={reasons}
              shippingCompanies={shippingCompanies}
              returnTypes={returnTypes}
            />
          )}

          {activeTab === 'whatsapp' && (
            <ReturnWhatsappLogsTab
              logs={whatsappLogs}
              summary={whatsappSummary}
              loading={loadingLogs}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end gap-2 border-t border-border/70 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
          <button
            type="button"
            onClick={requestClose}
            className="flex-1 rounded-md border border-border/70 bg-card px-4 py-2 text-sm text-foreground transition hover:bg-muted active:scale-[0.97] sm:flex-none"
          >
            {t('returns.k_220')}
          </button>
          {activeTab === 'details' && (
            <button
              type="button"
              onClick={handleSaveReview}
              disabled={submittingReview}
              className="flex-1 rounded-md bg-primary px-6 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-primary disabled:active:scale-100 sm:flex-none"
            >
              {submittingReview ? t('returns.k_105') : t('returns.k_134')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReturnDetailsModal;
