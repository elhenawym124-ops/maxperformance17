export interface FinancialPostingItem {
  id: string;
  sourceType: string;
  direction: 'IN' | 'OUT';
  amount: number | string;
  partyName?: string | null;
  reference?: string | null;
  notes?: string | null;
  treasuryAccountId?: string | null;
  treasuryAccount?: { name: string } | null;
  createdAt: string;
}

export interface TreasuryAccount {
  id: string;
  name: string;
  balance?: number | string;
}

export type PostingModeKey =
  | 'caseInvoicePosting'
  | 'supplierPaymentPosting'
  | 'technicianPayoutPosting'
  | 'bomStockConsumption'
  | 'outsourcePosting';

/** Same field names as `policies.finance` on the server */
export interface FinancePolicy extends Record<PostingModeKey, string> {
  defaultTreasuryAccountId: string | null;
  autoEnabledAt: string | null;
}
