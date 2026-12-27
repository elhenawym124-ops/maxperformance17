import type { DrawerTarget } from "../EducationDetailDrawer";

// Safe Date Formatter that will never throw a RangeError on invalid dates
export const formatSafeDateTime = (dateStr?: string | null, isEn = false) => {
  if (!dateStr) return { date: "…", time: "…" };
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { date: dateStr, time: "…" };
  return {
    date: d.toLocaleDateString(isEn ? "en-US" : "ar-EG"),
    time: d.toLocaleTimeString(isEn ? "en-US" : "ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
};

// Header Title
export const getDrawerHeaderTitle = (type: DrawerTarget["type"], isEn: boolean) => {
  switch (type) {
    case "student":
      return isEn ? "Student Details" : "ملف الطالب السريع";
    case "teacher":
      return isEn ? "Instructor Details" : "ملف المهندس السريع";
    case "session":
      return isEn ? "Session Details" : "تفاصيل الحصة";
    case "enrollment":
      return isEn ? "Enrollment Details" : "تفاصيل الاشتراك";
  }
};
