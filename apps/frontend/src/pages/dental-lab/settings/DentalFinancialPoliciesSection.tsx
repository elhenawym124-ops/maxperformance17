import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDentalFinancialPolicies } from './financial-policies/hooks/useDentalFinancialPolicies';
import { FinancialPoliciesHeader } from './financial-policies/components/FinancialPoliciesHeader';
import { FinancialDefaultTreasuryCard } from './financial-policies/components/FinancialDefaultTreasuryCard';
import { FinancialPostingModesGrid } from './financial-policies/components/FinancialPostingModesGrid';
import { FinancialPendingPostingsTable } from './financial-policies/components/FinancialPendingPostingsTable';

export default function DentalFinancialPoliciesSection() {
  const {
    loading,
    saving,
    treasuries,
    pendingPostings,
    actionBusyId,
    finance,
    updateFinance,
    loadData,
    handleSavePolicies,
    handleConfirmPosting,
    handleVoidPosting,
    isGracePeriodActive,
  } = useDentalFinancialPolicies();

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <RefreshCw className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!finance) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground" dir="rtl">
        تعذر تحميل إعدادات الترحيل
        <Button size="sm" variant="outline" onClick={loadData}>
          إعادة المحاولة
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6" dir="rtl">
      <FinancialPoliciesHeader
        saving={saving}
        isGracePeriodActive={isGracePeriodActive}
        onSave={handleSavePolicies}
      />

      <FinancialDefaultTreasuryCard
        treasuries={treasuries}
        defaultTreasuryId={finance.defaultTreasuryAccountId || ''}
        onChange={(id) => updateFinance({ defaultTreasuryAccountId: id || null })}
      />

      <FinancialPostingModesGrid finance={finance} onChange={updateFinance} />

      <FinancialPendingPostingsTable
        pendingPostings={pendingPostings}
        actionBusyId={actionBusyId}
        onConfirm={handleConfirmPosting}
        onVoid={handleVoidPosting}
      />
    </div>
  );
}
