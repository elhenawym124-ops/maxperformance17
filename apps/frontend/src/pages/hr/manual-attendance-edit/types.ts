export interface AttendanceRecord {
  id: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: string;
  workHours: number | null;
  overtimeHours: number | null;
  lateMinutes: number | null;
  earlyLeaveMinutes?: number | null;
  notes: string | null;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    avatar: string;
    employeeNumber: string;
    department?: { name: string } | null;
  };
  isNew?: boolean;
}

export interface EditingRecord {
  id: string;
  checkIn: string;
  checkOut: string;
  status: string;
  notes: string;
  lateHours: number;
  lateMins: number;
  earlyHours: number;
  earlyMins: number;
}

export interface EmployeeOption {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string;
  avatar?: string;
  department?: { name: string } | null;
}

export interface StatusOption {
  value: string;
  label: string;
  color: string;
}

export const statusOptions: StatusOption[] = [
  { value: "PRESENT", label: "حاضر", color: "bg-success/10 text-success" },
  { value: "LATE", label: "متأخر", color: "bg-warning/10 text-warning" },
  { value: "ABSENT", label: "غائب", color: "bg-destructive/10 text-destructive" },
  { value: "HALF_DAY", label: "نصف يوم", color: "bg-primary/10 text-primary" },
  { value: "ON_LEAVE", label: "إجازة", color: "bg-primary/10 text-primary" },
  { value: "REMOTE", label: "عن بُعد", color: "bg-primary/10 text-primary" },
];
