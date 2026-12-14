import { getCompanyId } from "../../../utils/storefrontApi";
import { api, getAuthHeaders } from "./api";
import type { StudentFilterState } from "./EducationStudentsFilters";

/** Auth headers for /education/students calls, tolerating storage edge cases. */
export function studentsAuthHeaders(isEn: boolean): Record<string, string> {
  let headers: Record<string, string> = {};
  let authHeader: string | null = null;

  try {
    headers = getAuthHeaders();
    authHeader = headers["Authorization"] || headers["authorization"] || null;
  } catch {
    // getAuthHeaders threw
  }

  if (!authHeader && typeof window !== "undefined") {
    try {
      const rawToken =
        sessionStorage.getItem("accessToken") ||
        sessionStorage.getItem("token") ||
        localStorage.getItem("accessToken") ||
        localStorage.getItem("token");

      if (rawToken) {
        authHeader = `Bearer ${rawToken}`;
        headers["Authorization"] = authHeader;
      }
    } catch {
      // storage access blocked
    }
  }

  if (!authHeader) {
    throw new Error(
      isEn
        ? "Authentication token is missing. Please log in again."
        : "تعذر العثور على رمز تسجيل الدخول. يرجى تسجيل الدخول أولاً"
    );
  }

  headers["Content-Type"] = "application/json";
  if (!headers["X-Company-Id"]) {
    try {
      const cid = getCompanyId();
      if (cid) headers["X-Company-Id"] = cid;
    } catch {
      // ignore
    }
  }

  return headers;
}

/** Fetches all students matching the active filters and downloads them as CSV. */
export async function exportStudentsCsv(
  filterState: StudentFilterState,
  isEn: boolean
): Promise<{ empty: boolean }> {
  const headers = studentsAuthHeaders(isEn);
  const params = new URLSearchParams();
  params.set("all", "true");
  if (filterState.search?.trim()) params.append("search", filterState.search.trim());
  if (filterState.status && filterState.status !== "all") params.append("isActive", filterState.status);
  if (filterState.grade && filterState.grade !== "all") params.append("grade", filterState.grade);
  if (filterState.level && filterState.level !== "all") params.append("level", filterState.level);
  if (filterState.subjectId && filterState.subjectId !== "all") params.append("subject", filterState.subjectId);
  if (filterState.packageId && filterState.packageId !== "all") params.append("packageId", filterState.packageId);
  if (filterState.teacherId && filterState.teacherId !== "all") params.append("teacherId", filterState.teacherId);
  if (filterState.groupId && filterState.groupId !== "all") params.append("groupId", filterState.groupId);
  if (filterState.paymentState && filterState.paymentState !== "all") params.append("paymentState", filterState.paymentState);
  if (filterState.dateFrom) params.append("dateFrom", filterState.dateFrom);
  if (filterState.dateTo) params.append("dateTo", filterState.dateTo);
  if (filterState.sortBy) params.append("sortBy", filterState.sortBy);
  if (filterState.sortDir) params.append("sortDir", filterState.sortDir);

  const res = await fetch(api(`students?${params.toString()}`), { headers });

  if (!res.ok) {
    throw new Error(isEn ? "Failed to export students data" : "فشل تصدير بيانات الطلاب");
  }

  const data = await res.json();
  if (!data?.success) {
    throw new Error(
      data?.error || data?.message || (isEn ? "Failed to export students data" : "فشل تصدير بيانات الطلاب")
    );
  }

  const exportItems: any[] = Array.isArray(data?.data) ? data.data : (data?.items || []);
  if (exportItems.length === 0) {
    return { empty: true };
  }

  const headersList = [
    "كود الطالب",
    "الاسم الأول",
    "اسم العائلة",
    "الصف الدراسي",
    "هاتف الطالب",
    "هاتف إضافي",
    "العنوان",
    "ولي الأمر",
    "هاتف ولي الأمر",
    "الحالة",
    "الباقة",
    "المدرّس",
    "المدفوع",
    "المتبقي",
    "حالة السداد",
  ];

  const escapeCsv = (val: any) => {
    const str = String(val ?? "").replace(/"/g, '""');
    return `"${str}"`;
  };

  const paymentStatusLabels: Record<string, string> = {
    COMPLETED: "مدفوع بالكامل",
    PARTIALLY_PAID: "مدفوع جزئياً",
    PENDING: "معلق / مستحق",
    FAILED: "فشل",
    REFUNDED: "مسترد",
  };

  const rows = exportItems.map((s: any) => {
    const enrollment = s.enrollments?.[0];
    const pkgName = enrollment?.package?.name || "";
    const teacherName = enrollment?.teacher?.name || "";
    const amountPaid = enrollment?.amountPaid !== undefined ? String(enrollment.amountPaid) : "0";
    const totalPrice = enrollment?.finalAmount ?? enrollment?.package?.price ?? 0;
    const remaining = Math.max(0, totalPrice - (enrollment?.amountPaid || 0));
    const payStatusRaw = enrollment?.paymentStatus || "";
    const payStatus = paymentStatusLabels[payStatusRaw] || payStatusRaw;

    return [
      escapeCsv(s.code || ""),
      escapeCsv(s.firstName || ""),
      escapeCsv(s.lastName || ""),
      escapeCsv(s.grade || ""),
      escapeCsv(s.phone || ""),
      escapeCsv(s.phone2 || ""),
      escapeCsv(s.address || ""),
      escapeCsv(s.customer ? `${s.customer.firstName} ${s.customer.lastName || ""}`.trim() : ""),
      escapeCsv(s.customer?.phone || ""),
      escapeCsv(s.isActive ? "نشط" : "معطل"),
      escapeCsv(pkgName),
      escapeCsv(teacherName),
      escapeCsv(amountPaid),
      escapeCsv(remaining),
      escapeCsv(payStatus),
    ];
  });

  const csvContent = "\uFEFF" + [headersList.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `students_export_${new Date().toISOString().split("T")[0]}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { empty: false };
}
