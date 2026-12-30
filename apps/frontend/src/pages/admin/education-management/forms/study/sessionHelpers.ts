const pad = (n: number) => String(n).padStart(2, "0");

export function toLocalDatetimeInput(value?: string | null): string {
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(
        parsed.getHours()
      )}:${pad(parsed.getMinutes())}`;
    }
  }
  const next = new Date();
  next.setDate(next.getDate() + 1);
  next.setHours(10, 0, 0, 0);
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T${pad(
    next.getHours()
  )}:${pad(next.getMinutes())}`;
}

export function formatSessionWhen(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(
    parsed.getHours()
  )}:${pad(parsed.getMinutes())}`;
}

export function formatSessionStatus(status: string, isEn: boolean): string {
  const labels: Record<string, [string, string]> = {
    SCHEDULED: ["مجدولة", "Scheduled"],
    CONFIRMED: ["مؤكدة", "Confirmed"],
    COMPLETED: ["مكتملة", "Completed"],
    CANCELLED: ["ملغية", "Cancelled"],
    NO_SHOW: ["غياب الطالب", "No-show"],
  };
  const pair = labels[status];
  if (!pair) return status;
  return isEn ? pair[1] : pair[0];
}

export function formatSessionType(type: string | undefined, isEn: boolean): string {
  if (type === "GROUP") return isEn ? "Group" : "مجموعة";
  return isEn ? "Private" : "حصة فردية";
}
