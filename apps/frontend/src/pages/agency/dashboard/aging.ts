/**
 * تقادم المستحقات — يوم استحقاق الفاتورة = آخر يوم في شهر الفاتورة + مدة السداد.
 * الهدف: تظهر على الشاشة «متأخر كام يوم» بدل ما كل حاجة تتسمى «غير مسددة».
 */

export type AgingBucket = "current" | "1-30" | "31-60" | "61-90" | "90+";

export interface AgingInfo {
  daysOverdue: number;
  bucket: AgingBucket;
  label: string;
  tone: "success" | "warning" | "danger" | "muted";
}

const BUCKET_LABEL: Record<AgingBucket, string> = {
  current: "داخل المدة",
  "1-30": "متأخر 1–30 يوم",
  "31-60": "متأخر 31–60 يوم",
  "61-90": "متأخر 61–90 يوم",
  "90+": "متأخر +90 يوم",
};

const BUCKET_TONE: Record<AgingBucket, AgingInfo["tone"]> = {
  current: "success",
  "1-30": "warning",
  "31-60": "warning",
  "61-90": "danger",
  "90+": "danger",
};

/** آخر يوم في الشهر المطلوب (UTC) كـ Date. */
function monthEnd(month: string): Date | null {
  const [yearRaw, monthRaw] = String(month || "").split("-");
  const year = Number(yearRaw);
  const idx = Number(monthRaw);
  if (!Number.isFinite(year) || !Number.isFinite(idx) || idx < 1 || idx > 12) return null;
  return new Date(Date.UTC(year, idx, 0, 23, 59, 59, 999));
}

export function computeAging(
  month: string,
  paymentTermsDays: number,
  paid: boolean,
  now: Date = new Date(),
): AgingInfo {
  if (paid) {
    return { daysOverdue: 0, bucket: "current", label: "مسددة", tone: "success" };
  }
  const end = monthEnd(month);
  if (!end) {
    return { daysOverdue: 0, bucket: "current", label: BUCKET_LABEL.current, tone: "muted" };
  }
  const terms = Number.isFinite(paymentTermsDays) ? Math.max(0, paymentTermsDays) : 0;
  const due = new Date(end.getTime() + terms * 86400000);
  const days = Math.floor((now.getTime() - due.getTime()) / 86400000);
  if (days <= 0) {
    return { daysOverdue: 0, bucket: "current", label: BUCKET_LABEL.current, tone: "success" };
  }
  const bucket: AgingBucket =
    days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : "90+";
  return { daysOverdue: days, bucket, label: BUCKET_LABEL[bucket], tone: BUCKET_TONE[bucket] };
}

export const AGING_BUCKETS: Array<{ key: AgingBucket; label: string }> = [
  { key: "current", label: BUCKET_LABEL.current },
  { key: "1-30", label: BUCKET_LABEL["1-30"] },
  { key: "31-60", label: BUCKET_LABEL["31-60"] },
  { key: "61-90", label: BUCKET_LABEL["61-90"] },
  { key: "90+", label: BUCKET_LABEL["90+"] },
];
