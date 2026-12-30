import type {
  AttributionChannel,
  CommissionEntryType,
  CommissionStatus,
  CommissionType,
  ContractStatus,
  PartnerBalance,
  PartnerDemoDay,
  PartnerKind,
  PayoutMethod,
  PayoutRequestMethod,
} from "../admin/education-partners/types";

export interface PortalPartner {
  name: string;
  kind: PartnerKind;
  code: string;
  commissionType: CommissionType;
  commissionValue: number;
  contractStatus: ContractStatus;
  contractEnd: string | null;
  isActive: boolean;
  couponCode: string | null;
}

export interface PortalStudent {
  firstName: string;
  linkedAt: string | null;
  channel: AttributionChannel | null;
  isActive: boolean;
}

export interface PortalCommission {
  id: string;
  entryType: CommissionEntryType;
  amount: number;
  status: CommissionStatus;
  availableAt: string | null;
  paidAt: string | null;
  createdAt: string;
  studentFirstName: string | null;
}

export interface PortalPayout {
  id: string;
  amount: number;
  method: PayoutMethod;
  paidAt: string;
}

export interface PortalPayoutRequest {
  id: string;
  amount: number;
  method: PayoutRequestMethod;
  account: string | null;
  status: "PENDING" | "REJECTED";
  reason: string | null;
  createdAt: string;
}

export interface PortalLastAccount {
  method: PayoutRequestMethod;
  account: string | null;
}

export interface PortalData {
  companyName: string | null;
  partner: PortalPartner;
  balance: PartnerBalance;
  students: PortalStudent[];
  commissions: PortalCommission[];
  payouts: PortalPayout[];
  demoDays: PartnerDemoDay[];
  /** Only when the partner signed in, not on the private link. */
  account?: { username: string };
  payoutRequest?: PortalPayoutRequest | null;
  lastAccount?: PortalLastAccount | null;
}
