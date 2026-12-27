// Local helpers extracted verbatim from EducationGroupsPage.tsx.

export const getWeekDays = (isEn: boolean) => [
  { id: "SATURDAY", label: isEn ? "Saturday" : "السبت" },
  { id: "SUNDAY", label: isEn ? "Sunday" : "الأحد" },
  { id: "MONDAY", label: isEn ? "Monday" : "الاثنين" },
  { id: "TUESDAY", label: isEn ? "Tuesday" : "الثلاثاء" },
  { id: "WEDNESDAY", label: isEn ? "Wednesday" : "الأربعاء" },
  { id: "THURSDAY", label: isEn ? "Thursday" : "الخميس" },
  { id: "FRIDAY", label: isEn ? "Friday" : "الجمعة" },
];

export const WEEK_DAYS = getWeekDays(false);
