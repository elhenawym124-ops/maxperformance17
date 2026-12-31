import { buildApiUrl } from "../../../../utils/urlHelper";
import tokenManager from "../../../../utils/tokenManager";
import { formatCairoDateTime } from "./time";
import type { QueueItem } from "./types";

export interface LeadWhatsAppSession {
  id: string;
  name?: string;
  phoneNumber?: string | null;
  metaDisplayPhoneNumber?: string | null;
  provider: string;
  status: string;
  outboundEnabled?: boolean;
}

export interface LeadWhatsAppMessage {
  id: string;
  fromMe: boolean;
  content: string;
  createdAt?: string;
  status?: string;
}

export interface LeadMetaTemplate {
  id: string;
  name: string;
  status: string;
  category?: string;
  language?: string;
  components?: Array<{ type: string; text?: string }>;
}

export interface QuickEducationTemplate {
  id: string;
  title: string;
  category: string;
  text: string;
}

export type LeadWhatsAppTab = "chat" | "templates";

function getCompanyId(): string | null {
  try {
    const token = tokenManager.getAccessToken();
    if (token) {
      const parts = token.split(".");
      if (parts.length === 3) {
        const b64 = (parts[1] || "").replace(/-/g, "+").replace(/_/g, "/");
        const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=");
        const payload = JSON.parse(atob(padded));
        if (payload?.companyId && typeof payload.companyId === "string") return payload.companyId;
      }
    }
  } catch {}
  try {
    if (typeof window !== "undefined") {
      return (
        localStorage.getItem("activeCompanyId") ||
        localStorage.getItem("currentCompanyId") ||
        sessionStorage.getItem("currentCompanyId") ||
        localStorage.getItem("companyId") ||
        null
      );
    }
  } catch {}
  return null;
}

export async function waFetch<T = any>(path: string, init?: RequestInit): Promise<{ ok: boolean; data: T }> {
  const headers = tokenManager.createAuthHeaders({ "Content-Type": "application/json" });
  const cid = getCompanyId();
  if (cid) headers["X-Company-Id"] = cid;
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: { ...(headers as Record<string, string>), ...(init?.headers || {}) },
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, data };
}

export function buildQuickEducationTemplates(
  lead: QueueItem | null,
  isEn: boolean,
): QuickEducationTemplate[] {
  if (!lead) return [];
  const recipient = lead.guardianName || lead.studentName;
  const student = lead.studentName;
  const place =
    lead.branchName ||
    (lead.locationType === "ONLINE"
      ? isEn ? "online" : "أونلاين"
      : isEn ? "at the center" : "في الفرع");
  const eventTime = lead.demoDayAt ? formatCairoDateTime(lead.demoDayAt, isEn) : "";

  const list: QuickEducationTemplate[] = [
    {
      id: "confirm_booking",
      title: isEn ? "Confirm booking" : "تأكيد الحجز والتواصل",
      category: isEn ? "Confirm" : "تأكيد",
      text: isEn
        ? `Hello ${recipient}, we are reaching out to confirm ${student}'s booking${lead.demoDayTitle ? ` for ${lead.demoDayTitle}` : ""} (${place}). Please reply to confirm.`
        : `أهلاً بحضرتك ${recipient}، بنتواصل مع حضرتك لتأكيد حجز ${student}${lead.demoDayTitle ? ` في ${lead.demoDayTitle}` : ""} (${place}). يسعدنا رد حضرتك لتثبيت الحجز.`,
    },
    {
      id: "no_answer",
      title: isEn ? "Missed call follow-up" : "محاولة اتصال لم يتم الرد",
      category: isEn ? "Follow-up" : "متابعة",
      text: isEn
        ? `Hello ${recipient}, we tried calling regarding ${student}'s registration but couldn't reach you. Let us know a good time to call you back.`
        : `أهلاً بحضرتك ${recipient}، حاولنا نتواصل هاتفياً بخصوص تسجيل ${student} ولم نتمكن من الوصول. بلغنا بالميعاد المناسب نكلم حضرتك فيه.`,
    },
    {
      id: "schedule_callback",
      title: isEn ? "Pick a suitable time" : "تحديد موعد مناسب",
      category: isEn ? "Schedule" : "موعد",
      text: isEn
        ? `Hello ${recipient}, which day and time works best for ${student} (${place}) so we can reserve a spot?`
        : `أهلاً بحضرتك ${recipient}، إيه اليوم والميعاد الأنسب لـ ${student} (${place}) عشان نحجز لكم المقعد؟`,
    },
  ];

  if (lead.demoDayTitle) {
    list.splice(1, 0, {
      id: "event_reminder",
      title: isEn ? "Event reminder" : "تذكير بموعد الفعالية",
      category: isEn ? "Reminder" : "تذكير",
      text: isEn
        ? `Hello ${recipient}, reminder for ${student}'s upcoming event: ${lead.demoDayTitle}${eventTime ? ` on ${eventTime}` : ""} (${place}). Looking forward to seeing you!`
        : `أهلاً بحضرتك ${recipient}، تذكير بموعد فعالية ${lead.demoDayTitle} للطالب ${student}${eventTime ? ` يوم ${eventTime}` : ""} (${place}). في انتظاركم!`,
    });
  }

  return list;
}
