import { Circle as BuildingOffice2Icon, Circle as UserGroupIcon, Circle as WrenchScrewdriverIcon, Circle as CalendarDaysIcon, Circle as ChartBarSquareIcon, Type, X } from 'lucide-react';
import { buildApiUrl } from "../../../utils/urlHelper";
import tokenManager from "../../../utils/tokenManager";
;

import { BarChart4, Building2, CalendarDays, Users, Wrench, Tag, ListChecks, Printer, ShieldCheck, BadgePercent } from 'lucide-react'
export const getCompanyId = (): string | null => {
  try { return JSON.parse(localStorage.getItem("user") || "{}").companyId || null; } catch { return null; }
};

export const getAuthHeaders = () => {
  const headers = tokenManager.createAuthHeaders({ "Content-Type": "application/json" });
  const cid = getCompanyId();
  if (cid) headers["X-Company-Id"] = cid;
  return headers;
};

export const api = (path: string) => {
  const base = buildApiUrl(`booking/${path}`);
  let url: URL;
  try { url = new URL(base); } catch { url = new URL(base, window.location.origin); }
  const cid = getCompanyId();
  if (cid) url.searchParams.set("companyId", cid);
  return url.toString();
};

export type WorkingDaysMap = Record<string, string>;
export type GenderDaysMap = { male: string[]; female: string[] };

export interface BookingBranch {
  id: string; name: string; address: string; phone: string; phones?: string[];
  workingDays: WorkingDaysMap | string;
  workStart: string; workEnd: string;
  isActive: boolean; createdAt: string;
  maxBookingsPerSlot?: number;
  location?: string; landmarkImage?: string;
  facilityType?: string;
  genderDays?: GenderDaysMap | string;
}

export const FACILITY_TYPES = [
  { value: "clinic", label: "عيادة" },
  { value: "medical_center", label: "مركز طبي" },
  { value: "hospital", label: "مستشفى" },
  { value: "polyclinic", label: "مستوصف" },
  { value: "dental", label: "عيادة أسنان" },
  { value: "cosmetic", label: "مركز تجميل" },
];

export const FACILITY_TYPE_LABEL: Record<string, string> = Object.fromEntries(FACILITY_TYPES.map(f => [f.value, f.label]));

export interface BranchFormData {
  id?: string; name: string; address: string; phone?: string;
  phones: string[]; workingDays: string;
  workStart: string; workEnd: string;
  dayHours: Record<string, { start: string; end: string }>;
  maleDays: string[]; femaleDays: string[];
  isActive: boolean; maxBookingsPerSlot: number;
  location?: string; landmarkImage?: string;
  facilityType: string;
}

export interface ServiceBranchAssignment {
  branchId: string;
  packages: Array<{ count: number; price: number }>;
}

export interface ServiceFormData {
  id?: string; name: string; description: string;
  assignedBranchIds?: string[];
  branches: ServiceBranchAssignment[];
  durationMinutes?: number;
  basePrice?: number;
  imageUrl?: string;
  categoryId?: string;
  requiresConsultation?: boolean;
  doctorIds?: string[];
}

export interface ServiceCategory {
  id: string; name: string; color?: string; icon?: string;
  sortOrder: number; isActive: boolean;
}

export interface DoctorServiceLink {
  id: string; doctorId: string; serviceId: string;
  fee?: number; isActive: boolean;
  doctor?: { id: string; name: string; title: string; specialty?: string };
}

export const normalizeBranch = (b: BookingBranch): BookingBranch => ({
  ...b,
  workingDays: typeof b.workingDays === 'string' ? tryParseJSON<WorkingDaysMap>(b.workingDays) || {} as WorkingDaysMap : b.workingDays,
  genderDays: b.genderDays && typeof b.genderDays === 'string' ? tryParseJSON<GenderDaysMap>(b.genderDays) ?? undefined : b.genderDays,
});

export interface BookingDoctor {
  id: string; title: string; name: string; branchId: string; branchName?: string;
  specialty: string; phone: string; isActive: boolean; createdAt: string;
  email?: string; password?: string; consultationFee?: number; commissionRate?: number; bio?: string; avatarUrl?: string;
  serviceIds?: string[];
  doctorServices?: DoctorServiceLink[];
}

export interface DoctorAvailability {
  id: string; doctorId: string; dayOfWeek: number;
  startTime: string; endTime: string; isAvailable: boolean;
}

export interface BookingDoctorDetail extends BookingDoctor {
  branchName?: string;
  gender?: string;
  services?: { id: string; name: string; basePrice?: number | null; durationMinutes?: number | null; fee?: number | null }[];
  availability?: DoctorAvailability[];
  appointments?: {
    id: string; customerName: string; customerPhone?: string;
    appointmentDate: string; startTime: string; endTime?: string;
    status: string; branchName?: string; serviceName?: string;
    diagnosis?: string; treatmentPlan?: string; prescription?: string;
    paymentStatus?: string; source?: string;
  }[];
  todayAppointments?: BookingDoctorDetail["appointments"];
  upcomingAppointments?: BookingDoctorDetail["appointments"];
  pastAppointments?: BookingDoctorDetail["appointments"];
  stats?: {
    total: number; completed: number; pending: number; confirmed: number;
    cancelled: number; noShow: number;
    upcoming: number; today: number;
    attendanceRate: number; noShowRate: number;
    totalBilled: number; collected: number; discounts: number;
    outstanding: number; commission: number; revenue: number;
  };
}

export interface BookingBranchServiceInfo {
  id: string; serviceId: string; branchId: string;
  branch: { id: string; name: string };
  hasPackages: boolean; packages: { count: number; price: number; originalPrice?: number }[];
  isActive: boolean;
}

export interface BookingService {
  id: string; name: string; description: string;
  requiresConsultation?: boolean;
  durationMinutes?: number;
  basePrice?: number;
  imageUrl?: string;
  categoryId?: string;
  category?: { id: string; name: string; color?: string; icon?: string };
  doctorServices?: DoctorServiceLink[];
  isActive: boolean; createdAt: string;
  branchServices: BookingBranchServiceInfo[];
}

export interface BookingAppointment {
  id: string; customerName: string; customerPhone: string;
  customerEmail?: string;
  customerGender?: string;
  branchId: string; branchName?: string;
  doctorId?: string; doctorName?: string;
  serviceId?: string; serviceName?: string;
  appointmentDate: string; startTime: string; endTime: string;
  duration: number; status: string; source?: string;
  paymentRequired: boolean; paymentStatus?: string;
  notes: string; confirmedAt?: string; createdAt: string;
  createdById?: string; createdByType?: string; createdByName?: string;
  patientId?: string;
  nationalId?: string;
  address?: string;
  diagnosis?: string; treatmentPlan?: string; prescription?: string;
  vitals?: string[] | Record<string, unknown> | string;
  followUpDate?: string;
  bookingStatus?: string;
  reportStatus?: string;
  accessionNumber?: string;
  ticketNumber?: string;
  room?: string;
  preparationNote?: string;
  assignedDoctorId?: string;
  assignedDoctorName?: string;
  deliveredWithoutReport?: boolean;
  resultDelivered?: boolean;
  labelPrinted?: boolean;
}

export interface BookingPatient {
  id: string; firstName: string; lastName?: string;
  phone?: string; email?: string; gender?: string;
  nationalId?: string; nationalIdImage?: string; address?: string;
  birthDate?: string; bloodType?: string;
  allergies?: string[] | string;
  chronicDiseases?: string[] | string;
  medications?: string[] | string;
  notes?: string; isActive: boolean; createdAt: string;
  visitCount?: number;
  password?: string;
  status?: string;
  source?: string;
  maritalStatus?: string;
  occupation?: string;
  city?: string;
  medicalHistory?: string[] | Record<string, unknown> | string;
  referringPhysicianId?: string;
  referringPhysician?: { id: string; name: string; phone?: string; specialty?: string };
  priceListId?: string;
  priceList?: { id: string; name: string };
  mergedIntoId?: string;
  title?: string;
  insuranceNumber?: string;
  insuranceCompanyId?: string;
  insuranceCompany?: { id: string; name: string; priceListId?: string };
  memberTypeId?: string;
  memberType?: { id: string; name: string; coveragePercent?: number };
  homePhone?: string;
  workPhone?: string;
  fax?: string;
  postalCode?: string;
  customer?: { id: string; firstName: string; lastName: string; phone?: string };
}

export interface InsuranceCompany {
  id: string; name: string; priceListId?: string;
  phone1?: string; fax?: string; contactName?: string; contactPhone?: string;
  isActive: boolean;
  priceList?: { id: string; name: string };
}

export interface InsuranceMemberType {
  id: string; name: string; coveragePercent: number; isActive: boolean;
}

export interface PatientDocument {
  id: string; patientId: string; documentType: string;
  name?: string; fileData?: string; mimeType?: string; notes?: string;
  uploadedBy?: string; uploadedAt: string;
}

export const DOCUMENT_TYPES = [
  { value: "DRIVING_LICENSE", label: "رخصة قيادة" },
  { value: "INSURANCE", label: "تأمين" },
  { value: "PRESCRIPTION", label: "وصفة طبية" },
  { value: "IMAGE", label: "صورة" },
  { value: "VIDEO", label: "فيديو" },
  { value: "OTHER", label: "أخرى" },
];

export type TabId = "dashboard" | "branches" | "doctors" | "services" | "appointments" | "calendar" | "patients" | "invoices" | "price-lists" | "workflow" | "reports" | "operations" | "insurance-companies" | "member-types";

export const TABS: { id: TabId; label: string; icon: typeof BarChart4 }[] = [
  { id: "dashboard", label: "لوحة التحكم", icon: BarChart4 },
  { id: "appointments", label: "المواعيد", icon: CalendarDays },
  { id: "calendar", label: "التقويم", icon: CalendarDays },
  { id: "branches", label: "الفروع", icon: Building2 },
  { id: "doctors", label: "الأطباء", icon: Users },
  { id: "services", label: "الخدمات", icon: Wrench },
  { id: "patients", label: "المرضى", icon: Users },
  { id: "invoices", label: "المدفوعات", icon: BarChart4 },
  { id: "price-lists", label: "قوائم الأسعار", icon: Tag },
  { id: "workflow", label: "سير العمل", icon: ListChecks },
  { id: "reports", label: "التقارير", icon: BarChart4 },
  { id: "operations", label: "العمليات", icon: Printer },
  { id: "insurance-companies", label: "شركات التأمين", icon: ShieldCheck },
  { id: "member-types", label: "أنواع الأعضاء", icon: BadgePercent },
];

export interface BookingInvoice {
  id: string; invoiceNumber: string; patientId: string;
  patient?: { id: string; firstName: string; lastName: string; phone?: string };
  appointmentId?: string;
  appointment?: { id: string; appointmentDate: string; serviceName?: string };
  total: number; discount: number; amountPaid: number; net: number; remaining: number;
  status: string; dueDate?: string; notes?: string; createdAt: string;
  discountReason?: string;
  additionAmount?: number;
  additionReason?: string;
  insuranceAmount?: number;
  expenseSplit?: string;
  insuranceCompanyId?: string;
  insuranceCompany?: { id: string; name: string };
  ticketNumber?: string;
  cashierId?: string;
  cashierName?: string;
  payments?: { id: string; amount: number; method: string; paidAt: string; reason?: string; cashierName?: string }[];
}

export const INVOICE_STATUS_MAP: Record<string, { label: string; color: string }> = {
  UNPAID: { label: "غير مسددة", color: "bg-destructive/10 text-destructive dark:bg-destructive/40 dark:text-destructive" },
  PARTIAL: { label: "مسدد جزئياً", color: "bg-warning/10 text-warning dark:bg-warning/40 dark:text-warning" },
  PAID: { label: "مسددة", color: "bg-success/10 text-success dark:bg-success/40 dark:text-success" },
  REFUNDED: { label: "ملغاة", color: "bg-gray-100 text-foreground dark:bg-muted dark:text-muted-foreground" },
};

export const PAYMENT_METHODS = ["CASH", "CARD", "CREDIT", "VODAFONE_CASH", "PAYMOB", "INSTAPAY", "FAWRY", "VOUCHER", "REFERRAL"];
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: "نقدي", CARD: "بطاقة", CREDIT: "آجل", VODAFONE_CASH: "فودافون كاش",
  PAYMOB: "باي موب", INSTAPAY: "انستا باي", FAWRY: "فوري", VOUCHER: "قسيمة", REFERRAL: "إحالة",
};

export const PATIENT_STATUS_MAP: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: "نشط", color: "bg-success/10 text-success dark:bg-success/40 dark:text-success" },
  INACTIVE: { label: "غير نشط", color: "bg-gray-100 text-foreground dark:bg-muted dark:text-muted-foreground" },
  REVIEW: { label: "قيد المراجعة", color: "bg-warning/10 text-warning dark:bg-warning/40 dark:text-warning" },
};

export const BOOKING_STATUS_MAP: Record<string, { label: string; color: string }> = {
  UNCONFIRMED: { label: "غير مؤكد", color: "bg-gray-100 text-foreground dark:bg-muted dark:text-muted-foreground" },
  CONFIRMED: { label: "مؤكد", color: "bg-success/10 text-success dark:bg-success/40 dark:text-success" },
  CHECKED_IN: { label: "تم الحضور", color: "bg-info/10 text-primary dark:bg-primary/40 dark:text-primary" },
  PROCEDURE_STARTED: { label: "بدأ الكشف", color: "bg-indigo-100 text-primary dark:bg-primary/40 dark:text-primary" },
  PROCEDURE_COMPLETED: { label: "اكتمل الكشف", color: "bg-violet-100 text-primary dark:bg-primary/40 dark:text-primary" },
  CHECKED_OUT: { label: "غادر", color: "bg-teal-100 text-success dark:bg-success/40 dark:text-success" },
  CANCELLED: { label: "ملغي", color: "bg-destructive/10 text-destructive dark:bg-destructive/40 dark:text-destructive" },
  MISSED: { label: "لم يحضر", color: "bg-orange-100 text-warning dark:bg-warning/40 dark:text-warning" },
};

export const REPORT_STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "بانتظار التقارير", color: "bg-gray-100 text-foreground dark:bg-muted dark:text-muted-foreground" },
  NOTES_IN_PROGRESS: { label: "كتابة الملاحظات", color: "bg-info/10 text-primary dark:bg-primary/40 dark:text-primary" },
  NOTES_COMPLETED: { label: "اكتملت الملاحظات", color: "bg-indigo-100 text-primary dark:bg-primary/40 dark:text-primary" },
  UNDER_REVIEW: { label: "قيد المراجعة", color: "bg-warning/10 text-warning dark:bg-warning/40 dark:text-warning" },
  APPROVED: { label: "معتمد", color: "bg-success/10 text-success dark:bg-success/40 dark:text-success" },
};

export interface ReferringPhysician {
  id: string; name: string; phone?: string; specialty?: string; isActive: boolean;
}

export interface PriceList {
  id: string; name: string; description?: string; baseListId?: string;
  isActive: boolean; createdAt: string;
  items?: PriceListItem[];
}

export interface PriceListItem {
  id: string; priceListId: string; serviceId: string; price: number; isActive: boolean;
  service?: { id: string; name: string; basePrice?: number };
}

export interface ExamLabel {
  id: string; appointmentId: string; patientId?: string;
  labelType: string; printedAt: string; printedBy?: string;
}

export interface ReportDelivery {
  id: string; appointmentId: string; patientId?: string;
  status: string; deliveredAt?: string; deliveredBy?: string; paidStatus?: string;
}

export interface TransactionLog {
  id: string; entityType: string; entityId: string; action: string;
  description?: string; amount?: number; payer?: string;
  userId?: string; userName?: string; createdAt: string;
}

export interface CashierShift {
  id: string; cashierId: string; cashierName: string;
  openedAt: string; closedAt?: string;
  openingBalance: number; closingBalance?: number;
  status: string;
}

export const STATUS_MAP: Record<string, { label: string; color: string }> = {
  pending: { label: "قيد الانتظار", color: "bg-warning/10 text-warning dark:bg-warning/40 dark:text-warning" },
  confirmed: { label: "مؤكد", color: "bg-success/10 text-success dark:bg-success/40 dark:text-success" },
  completed: { label: "مكتمل", color: "bg-info/10 text-primary dark:bg-primary/40 dark:text-primary" },
  cancelled: { label: "ملغي", color: "bg-destructive/10 text-destructive dark:bg-destructive/40 dark:text-destructive" },
  no_show: { label: "لم يحضر", color: "bg-gray-100 text-foreground dark:bg-muted dark:text-muted-foreground" },
};

export const MODAL_CONTENT_CLS = "bg-white dark:bg-muted rounded-xl shadow-2xl p-6 w-full max-w-xl mx-4";
export const MODAL_INPUT_CLS = "w-full border rounded-lg px-3 py-2 dark:border-border dark:bg-muted dark:text-muted-foreground";

export const DAYS = [
  { value: "sat", label: "السبت" }, { value: "sun", label: "الأحد" },
  { value: "mon", label: "الإثنين" }, { value: "tue", label: "الثلاثاء" },
  { value: "wed", label: "الأربعاء" }, { value: "thu", label: "الخميس" },
  { value: "fri", label: "الجمعة" },
];

export const DAY_NAMES: Record<string, string> = {sat:"السبت",sun:"الأحد",mon:"الإثنين",tue:"الثلاثاء",wed:"الأربعاء",thu:"الخميس",fri:"الجمعة"};

export const fetchJson = async <T>(url: string, options?: RequestInit, retries = 2): Promise<T> => {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: getAuthHeaders(), ...options });
      if (res.status === 502 || res.status === 503) {
        if (attempt < retries) { await new Promise(r => setTimeout(r, 1000 * (attempt + 1))); continue; }
        throw new Error("الخادم غير متاح حالياً - جارٍ إعادة التشغيل");
      }
      const data = await res.json();
      if (!data.success) throw new Error(data.error || data.message || "فشل العملية");
      return data.data;
    } catch (e: unknown) {
      if (attempt < retries) {
        const msg = e instanceof Error ? e.message : "";
        if (msg.includes("502") || msg.includes("503") || msg.includes("fetch")) {
          await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
      }
      throw e;
    }
  }
};

export const tryParseJSON = <T = unknown>(v: unknown): T | null => {
  if (!v) return null;
  if (typeof v === 'object') return v as T;
  try { return JSON.parse(v as string) as T; } catch { return null; }
};
