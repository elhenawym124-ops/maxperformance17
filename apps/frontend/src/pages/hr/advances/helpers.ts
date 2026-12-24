import type { AdvanceRequest, AdvanceInstallment } from "./types";

export const statusConfig: Record<string, { label: string; color: string }> = {
  PENDING: {
    label: "بانتظار الموافقة",
    color: "bg-warning/10 text-warning dark:bg-warning/15 dark:text-warning",
  },
  APPROVED: {
    label: "معتمد",
    color: "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary",
  },
  REJECTED: {
    label: "مرفوض",
    color: "bg-destructive/10 text-destructive dark:bg-destructive/15 dark:text-destructive",
  },
  COMPLETED: {
    label: "مكتمل",
    color: "bg-success/10 text-success dark:bg-success/15 dark:text-success",
  },
};

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat("ar-EG", {
    style: "currency",
    currency: "EGP",
    minimumFractionDigits: 0,
  }).format(amount);
};

export const calculatePaidAmount = (
  installments?: AdvanceInstallment[] | null,
): number => {
  if (!installments || !Array.isArray(installments)) return 0;
  return installments
    .filter((i) => i.status === "PAID")
    .reduce((sum, i) => sum + parseFloat(i.amount.toString()), 0);
};

export const calculateProgress = (request: AdvanceRequest): number => {
  if (!request.installments || !Array.isArray(request.installments)) return 0;
  const paid = calculatePaidAmount(request.installments);
  const total = parseFloat(request.amount.toString());
  if (total <= 0) return 0;
  return (paid / total) * 100;
};

export const calculateRemaining = (request: AdvanceRequest): number => {
  const total = parseFloat(request.amount.toString());
  const paid = calculatePaidAmount(request.installments || []);
  const remaining = request.remainingBalance ?? total - paid;
  return remaining;
};

export const isRequestPaid = (request: AdvanceRequest): boolean => {
  return Boolean(request.isPaidOff) || calculateRemaining(request) <= 0;
};
