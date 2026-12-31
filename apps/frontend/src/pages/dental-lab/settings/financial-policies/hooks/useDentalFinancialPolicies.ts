import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { apiClient } from '@/services/apiClient';
import { fmtMoney } from '../../../shared';
import type { FinancialPostingItem, TreasuryAccount, FinancePolicy, PostingModeKey } from '../types';

const MODE_KEYS: PostingModeKey[] = [
  'caseInvoicePosting',
  'supplierPaymentPosting',
  'technicianPayoutPosting',
  'bomStockConsumption',
  'outsourcePosting',
];

/** the message is shown here, so the app-wide one would repeat it */
const OWN_ERRORS = { _skipErrorToast: true };

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;

/** Every answer of the server is `{ success, data }` */
interface Answer<T> {
  data: T;
}

const fetchPendingPostings = async () =>
  (await apiClient.get<Answer<{ items: FinancialPostingItem[] }>>('/dental-lab/financial/postings/pending')).data.data.items;

export function useDentalFinancialPolicies() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [treasuries, setTreasuries] = useState<TreasuryAccount[]>([]);
  const [pendingPostings, setPendingPostings] = useState<FinancialPostingItem[]>([]);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  /** null = could not be read, so the form stays hidden and can't save defaults over the real settings */
  const [finance, setFinance] = useState<FinancePolicy | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [polRes, postings] = await Promise.all([
        apiClient.get<Answer<{ policies: { finance: FinancePolicy }; treasuryAccounts: TreasuryAccount[] }>>(
          '/dental-lab/policies',
        ),
        fetchPendingPostings(),
      ]);
      const { policies, treasuryAccounts } = polRes.data.data;
      setTreasuries(treasuryAccounts);
      setPendingPostings(postings);
      setFinance(policies.finance);
    } catch (err) {
      console.warn('Error loading financial settings:', err);
      setFinance(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateFinance = (patch: Partial<FinancePolicy>) => setFinance((prev) => prev && { ...prev, ...patch });

  const handleSavePolicies = async () => {
    if (!finance) return;
    setSaving(true);
    try {
      const { data } = await apiClient.put<Answer<{ finance: FinancePolicy }>>('/dental-lab/policies', {
        finance: {
          ...Object.fromEntries(MODE_KEYS.map((key) => [key, finance[key]])),
          defaultTreasuryAccountId: finance.defaultTreasuryAccountId || null,
        },
      }, OWN_ERRORS);
      setFinance(data.data.finance);
      toast.success('تم حفظ إعدادات الترحيل');
    } catch (err: unknown) {
      toast.error(errorText(err, 'حدث خطأ في حفظ السياسات المالية'));
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (id: string, action: () => Promise<void>, failure: string) => {
    if (actionBusyId) return;
    setActionBusyId(id);
    try {
      await action();
      setPendingPostings((prev) => prev.filter((p) => p.id !== id));
    } catch (err: unknown) {
      toast.error(errorText(err, failure));
      // someone else may have handled this entry meanwhile
      await fetchPendingPostings().then(setPendingPostings, () => {});
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmPosting = (posting: FinancialPostingItem) =>
    runAction(
      posting.id,
      async () => {
        // an entry keeps the treasury chosen when it was recorded
        const { data } = await apiClient.post<
          Answer<{
            posting: FinancialPostingItem;
            treasuryTransaction?: { runningBalance: number | string };
          }>
        >(`/dental-lab/financial/postings/${posting.id}/confirm`, {
          treasuryAccountId: posting.treasuryAccountId ? undefined : finance?.defaultTreasuryAccountId || undefined,
        }, OWN_ERRORS);
        const { posting: posted, treasuryTransaction } = data.data;
        if (treasuryTransaction) {
          setTreasuries((prev) =>
            prev.map((t) => (t.id === posted.treasuryAccountId ? { ...t, balance: treasuryTransaction.runningBalance } : t)),
          );
        }
        toast.success(`تم ترحيل ${fmtMoney(Number(posting.amount))} ج.م`);
      },
      'فشل تأكيد الترحيل',
    );

  const handleVoidPosting = (posting: FinancialPostingItem) =>
    runAction(
      posting.id,
      async () => {
        await apiClient.post(`/dental-lab/financial/postings/${posting.id}/void`, { reason: 'إلغاء يدوي من الإعدادات' }, OWN_ERRORS);
        toast.success('تم إلغاء الترحيل');
      },
      'فشل إلغاء الترحيل',
    );

  const isGracePeriodActive = Boolean(
    finance?.autoEnabledAt &&
      MODE_KEYS.some((key) => finance[key] === 'AUTO') &&
      Date.now() - new Date(finance.autoEnabledAt).getTime() < 7 * 24 * 60 * 60 * 1000
  );

  return {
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
  };
}
