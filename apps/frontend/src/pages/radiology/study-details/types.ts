import { RadiologyReport, RadiologyStudy, RadiologyStudyImage } from "../shared";

export interface StudyDetailsAppointment {
  id: string;
  appointmentDate?: string;
  appointmentTime?: string;
  status?: string;
  notes?: string;
  insuranceCompanyId?: string;
  insuranceCompanyName?: string;
  referringPhysicianId?: string;
}

export interface StudyDetailsPayment {
  id: string;
  amount: number;
  method?: string;
  note?: string;
  paidBy?: string;
  createdAt: string;
}

export interface StudyDetailsShiftPayment {
  id?: string;
  shiftId?: string;
  amount: number;
  method?: string;
  note?: string;
  createdAt: string;
}

export interface StudyDetailsHistoryEntry {
  id: string;
  dimension: string;
  status: string;
  oldStatus?: string;
  changedBy?: string;
  userName?: string;
  reason?: string;
  createdAt: string;
}

export interface StudyDetailsInsuranceInvoice {
  id: string;
  invoiceNumber?: string;
  insuranceCompanyName?: string;
  total: number;
  paidAmount: number;
  remaining: number;
  paymentStatus?: string;
}

export interface StudyDetailsTotals {
  total: number;
  paidAmount: number;
  remaining: number;
  paymentStatus?: string;
  billingType?: string;
}

export interface StudyDetailsData {
  study: RadiologyStudy;
  appointment?: StudyDetailsAppointment | null;
  images: RadiologyStudyImage[];
  report?: RadiologyReport | null;
  payments: StudyDetailsPayment[];
  shiftPayments: StudyDetailsShiftPayment[];
  statusHistory: StudyDetailsHistoryEntry[];
  insuranceInvoice?: StudyDetailsInsuranceInvoice | null;
  totals: StudyDetailsTotals;
}

export const HISTORY_DIMENSION_META: Record<string, { label: string; color: string }> = {
  ORDER: {
    label: "radiology.historyDimension.ORDER",
    color: "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary",
  },
  PREP: {
    label: "radiology.historyDimension.PREP",
    color: "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary",
  },
  REPORT: {
    label: "radiology.historyDimension.REPORT",
    color: "bg-success/10 text-success dark:bg-success/15 dark:text-success",
  },
  PAYMENT: {
    label: "radiology.historyDimension.PAYMENT",
    color: "bg-success/10 text-success dark:bg-success/15 dark:text-success",
  },
};

export const PAY_METHODS = ["CASH", "CARD", "BANK", "VODAFONE_CASH"] as const;
