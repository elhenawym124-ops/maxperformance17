export interface DeductionEmployee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  employeeNumber?: string;
}

export interface Deduction {
  id: string;
  employeeId: string;
  type: string;
  category?: string;
  amount: number;
  reason: string;
  description?: string;
  date: string;
  effectiveMonth: number;
  effectiveYear: number;
  status: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  appliedToPayroll: boolean;
  payrollId?: string;
  notes?: string;
  createdAt: string;
  employee?: DeductionEmployee;
}

export interface DeductionStats {
  total: number;
  totalAmount: string;
  byStatus: {
    status: string;
    _count: number;
  }[];
}

export interface CreateDeductionForm {
  employeeId: string;
  type: string;
  category: string;
  amount: string;
  reason: string;
  description: string;
  date: string;
  effectiveMonth: number;
  effectiveYear: number;
  notes: string;
}

export const DEDUCTION_TYPES: Record<string, string> = {
  PENALTY: "غرامة",
  VIOLATION: "مخالفة",
  DAMAGE: "تعويض عن ضرر",
  INSURANCE: "تأمين",
  LOAN_REPAYMENT: "سداد قرض",
  ADVANCE_REPAYMENT: "سداد سلفة",
  TAX: "ضريبة",
  SOCIAL_INSURANCE: "تأمينات اجتماعية",
  ABSENCE: "غياب",
  LATE: "تأخير",
  EARLY_LEAVE: "خروج مبكر",
  OTHER: "أخرى",
};

export const DEDUCTION_STATUS: Record<
  string,
  { label: string; color: string }
> = {
  PENDING: {
    label: "في الانتظار",
    color:
      "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning",
  },
  APPROVED: {
    label: "موافق عليه",
    color:
      "bg-success/10 text-success dark:bg-success/15 dark:text-success",
  },
  REJECTED: {
    label: "مرفوض",
    color: "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive",
  },
  APPLIED: {
    label: "تم التطبيق",
    color: "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary",
  },
  CANCELLED: {
    label: "ملغي",
    color: "bg-muted text-foreground dark:bg-muted dark:text-muted-foreground",
  },
};
