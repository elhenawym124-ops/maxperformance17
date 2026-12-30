export type PartnerKind = "MARKETER" | "SCHOOL";
export type SchoolType = "GOVERNMENT" | "PRIVATE" | "INTERNATIONAL";
export type CommissionType = "PERCENTAGE" | "FIXED";
export type ContractStatus = "DRAFT" | "ACTIVE" | "ENDED";
export type PayoutMethod = "CASH" | "TRANSFER" | "INSTAPAY" | "WALLET" | "OTHER";
export type PayoutRequestMethod = "INSTAPAY" | "WALLET" | "TRANSFER" | "CASH";
export type PayoutRequestStatus = "PENDING" | "REJECTED";

export interface PartnerPendingRequestSummary {
  amount: number;
  createdAt: string;
}

export interface PartnerPendingPayoutRequest {
  id: string;
  amount: number;
  method: PayoutMethod;
  account: string | null;
  createdAt: string;
  accountChanged: boolean;
}
export type AttributionChannel = "LINK" | "COUPON" | "MANUAL" | "DEMO";
export type CommissionEntryType = "EARNING" | "ADJUSTMENT";
export type CommissionStatus = "OPEN" | "PAID" | "CANCELLED";

export interface PartnerBalance {
  due: number;
  pending: number;
  earned: number;
  paid: number;
  students: number;
}

export interface Partner {
  id: string;
  kind: PartnerKind;
  name: string;
  phone: string | null;
  email: string | null;
  contactName: string | null;
  schoolType: SchoolType | null;
  area: string | null;
  code: string;
  commissionType: CommissionType;
  commissionValue: number;
  contractStatus: ContractStatus;
  contractStart: string | null;
  contractEnd: string | null;
  contractFileUrl: string | null;
  isActive: boolean;
  couponId?: string | null;
  contractDaysLeft?: number | null;
  notes: string | null;
  createdAt: string;
  balance?: PartnerBalance;
}

export interface PartnerWithBalance extends Partner {
  balance: PartnerBalance;
  pendingRequest?: PartnerPendingRequestSummary | null;
}

export interface PartnerStudent {
  id: string;
  code: string | null;
  firstName: string;
  lastName: string;
  isActive: boolean;
  partnerAttributedAt: string | null;
  partnerChannel: AttributionChannel | null;
}

export interface CommissionPaymentRef {
  paymentNumber: string | null;
  studentName: string | null;
  paidAt: string | null;
  status: string;
}

export interface CommissionEntry {
  id: string;
  entryType: CommissionEntryType;
  baseAmount: number;
  commissionType: CommissionType;
  commissionValue: number;
  amount: number;
  status: CommissionStatus;
  availableAt: string | null;
  paidAt: string | null;
  createdAt: string;
  payment: CommissionPaymentRef | null;
}

export interface PartnerPayout {
  id: string;
  amount: number;
  method: PayoutMethod;
  reference: string | null;
  notes: string | null;
  paidAt: string;
}

export interface PartnerDemoDay {
  id: string;
  title: string;
  scheduledAt: string;
}

export interface DiscountCouponOption {
  id: string;
  code: string;
  isActive: boolean;
  type: "PERCENT" | "AMOUNT";
  value: number;
}

export interface PartnerAccessLink {
  token: string;
  createdAt: string;
}

export interface PartnerLogin {
  username: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

export type PartnerLoginPayload = Partial<{ username: string; password: string; isActive: boolean }>;

export interface PartnerDetail {
  partner: Partner;
  balance: PartnerBalance;
  students: PartnerStudent[];
  commissions: CommissionEntry[];
  payouts: PartnerPayout[];
  demoDays?: PartnerDemoDay[];
  login?: PartnerLogin | null;
  payoutRequest?: PartnerPendingPayoutRequest | null;
}

export interface PartnerPayload {
  kind: PartnerKind;
  name: string;
  phone?: string;
  email?: string;
  contactName?: string;
  schoolType?: SchoolType | "";
  area?: string;
  code?: string;
  commissionType: CommissionType;
  commissionValue?: number;
  contractStatus: ContractStatus;
  contractStart?: string;
  contractEnd?: string;
  couponId?: string | null;
  notes?: string;
}

export interface CreatePayoutPayload {
  method: PayoutMethod;
  reference?: string;
  notes?: string;
}

export interface StudentPickerItem {
  id: string;
  firstName: string;
  lastName: string;
  code?: string | null;
  phone?: string | null;
}

export interface PartnerSettings {
  holdDays: number;
  defaultMarketerRate: number;
  defaultSchoolRate: number;
  contractAlertDays: number;
  notifyPartners: boolean;
  /** Why the latest message to a partner did not go out; read only. */
  messageProblem?: string | null;
}

export interface PartnerReportRow {
  id: string;
  name: string;
  kind: PartnerKind;
  code: string;
  isActive: boolean;
  contractStatus: ContractStatus;
  contractEnd: string | null;
  students: number;
  newStudents: number;
  payments: number;
  collected: number;
  commission: number;
  paidOut: number;
  due: number;
  pending: number;
}

export type PartnerReportTotals = Pick<
  PartnerReportRow,
  "students" | "newStudents" | "payments" | "collected" | "commission" | "paidOut" | "due" | "pending"
>;

export interface PartnerReport {
  from: string;
  to: string;
  rows: PartnerReportRow[];
  totals: PartnerReportTotals;
}
