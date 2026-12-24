import {
  Calendar,
  Palmtree,
  Stethoscope,
  Baby,
  Heart,
  GraduationCap,
  AlertTriangle,
} from "lucide-react";

export interface LeaveRequest {
  id: string;
  userId: string;
  type: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  status: string;
  reason: string;
  isHalfDay?: boolean;
  halfDayPeriod?: string | null;
  createdAt: string;
  approvedAt: string | null;
  rejectionReason: string | null;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    avatar: string;
    department: { name: string } | null;
  };
  approver: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
}

export interface LeaveTypeOption {
  labelKey: string;
  icon: any;
  color: string;
}

export const leaveTypeConfig: Record<string, LeaveTypeOption> = {
  ANNUAL: {
    labelKey: "employee.leaves.annual",
    icon: Palmtree,
    color: "bg-success/10 text-success",
  },
  SICK: { labelKey: "employee.leaves.sick", icon: Stethoscope, color: "bg-destructive/10 text-destructive" },
  UNPAID: {
    labelKey: "employee.leaves.withoutPay",
    icon: Calendar,
    color: "bg-muted text-foreground",
  },
  MATERNITY: { labelKey: "employee.leaves.maternity", icon: Baby, color: "bg-primary/10 text-primary" },
  PATERNITY: { labelKey: "employee.leaves.paternity", icon: Baby, color: "bg-primary/10 text-primary" },
  BEREAVEMENT: {
    labelKey: "employee.leaves.funeral",
    icon: Heart,
    color: "bg-primary/10 text-primary",
  },
  MARRIAGE: { labelKey: "employee.leaves.marriage", icon: Heart, color: "bg-destructive/10 text-destructive" },
  HAJJ: { labelKey: "employee.leaves.hajj", icon: Calendar, color: "bg-warning/10 text-warning" },
  STUDY: {
    labelKey: "employee.leaves.study",
    icon: GraduationCap,
    color: "bg-primary/10 text-primary",
  },
  EMERGENCY: {
    labelKey: "employee.leaves.emergency",
    icon: AlertTriangle,
    color: "bg-warning/10 text-warning",
  },
  OTHER: {
    labelKey: "employee.leaves.other",
    icon: Calendar,
    color: "bg-muted text-foreground",
  },
};

export const statusConfig: Record<string, { labelKey: string; color: string }> = {
  PENDING: { labelKey: "employee.leaves.pendingStatus", color: "bg-warning/10 text-warning" },
  APPROVED: { labelKey: "employee.leaves.approvedStatus", color: "bg-success/10 text-success" },
  REJECTED: { labelKey: "employee.leaves.rejectedStatus", color: "bg-destructive/10 text-destructive" },
  CANCELLED: { labelKey: "employee.leaves.cancelledStatus", color: "bg-muted text-foreground" },
};

export interface LeaveFormData {
  employeeId: string;
  type: string;
  startDate: string;
  endDate: string;
  reason: string;
  isHalfDay: boolean;
  halfDayPeriod: string;
  isPaid: boolean;
}

export interface EditLeaveFormData {
  type: string;
  startDate: string;
  endDate: string;
  reason: string;
  isHalfDay: boolean;
  halfDayPeriod: string;
  isPaid: boolean;
}
