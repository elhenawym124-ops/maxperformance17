export interface Employee {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  mobile: string;
  avatar: string;
  dateOfBirth: string;
  gender: string;
  maritalStatus: string;
  nationalId: string;
  address: string;
  city: string;
  country: string;
  hireDate: string;
  probationEndDate: string;
  contractType: string;
  contractEndDate: string;
  status: string;
  baseSalary: number;
  annualLeaveBalance: number;
  sickLeaveBalance: number;
  bankName: string;
  bankAccountNumber: string;
  bankIban: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelation: string;
  enableAutoDeduction: boolean;
  monthlyGraceMinutes: number;
  maxDailyLateMinutes: number;
  lateDeductionRate: number;
  department: { id: string; name: string; color: string } | null;
  position: { id: string; title: string; level: number } | null;
  manager: {
    id: string;
    firstName: string;
    lastName: string;
    avatar: string;
  } | null;
  subordinates: any[];
  employeeDocuments: any[];
  leaveRequests: any[];
  attendance: any[];
}

export const statusLabels: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: "نشط", color: "bg-success/10 text-success" },
  ON_LEAVE: { label: "في إجازة", color: "bg-warning/10 text-warning" },
  SUSPENDED: { label: "موقوف", color: "bg-destructive/10 text-destructive" },
  TERMINATED: { label: "منتهي", color: "bg-muted text-foreground" },
  RESIGNED: { label: "مستقيل", color: "bg-warning/10 text-warning" },
};

export const contractLabels: Record<string, string> = {
  FULL_TIME: "دوام كامل",
  PART_TIME: "دوام جزئي",
  CONTRACT: "عقد",
  TEMPORARY: "مؤقت",
  INTERNSHIP: "تدريب",
  FREELANCE: "حر",
};

export const genderLabels: Record<string, string> = {
  MALE: "ذكر",
  FEMALE: "أنثى",
};

export const maritalLabels: Record<string, string> = {
  SINGLE: "أعزب",
  MARRIED: "متزوج",
  DIVORCED: "مطلق",
  WIDOWED: "أرمل",
};
