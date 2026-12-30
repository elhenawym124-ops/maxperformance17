import React, { useEffect, useState } from "react";
import { GraduationCap, Calendar, Clock, MapPin, User, Phone, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useRecordCompanyId } from "@/contexts/RecordCompany";
import type { InboxConversation } from "@/types/inbox.types";
import { createDemoDayRequest, fetchDemoDays, registerAttendee } from "@/pages/admin/education-demo-day/api";
import {
  countPhoneDigits,
  formatEventTypeLabel,
  resolveEventType,
  toAsciiDigits,
} from "@/pages/admin/education-demo-day/helpers";
import { resolveDemoDayPhase, sortByPhase } from "@/pages/admin/education-demo-day/lifecycle";
import type { DemoDayEvent } from "@/pages/admin/education-demo-day/types";

type ConversationWithChannel = InboxConversation & {
  channel?: string | null;
  adId?: string | null;
};

interface EducationDemoDayLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: ConversationWithChannel | null;
  onCreated?: () => void;
  onInsertConfirmation?: (text: string) => void;
}

const resolveConversationChannel = (conversation: ConversationWithChannel | null): string => {
  const metadataChannel = conversation?.metadata?.["channel"];
  const raw =
    conversation?.channel ??
    (typeof metadataChannel === "string" ? metadataChannel : undefined) ??
    conversation?.platform;
  const normalized = String(raw || "").trim().toUpperCase();
  return normalized || "FACEBOOK";
};

const formatEventSchedule = (scheduledAt: string): string => {
  const date = new Date(scheduledAt);
  if (!Number.isFinite(date.getTime())) return "";
  const dayPart = date.toLocaleDateString("ar-EG", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const timePart = date.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${dayPart} الساعة ${timePart}`;
};

export const EducationDemoDayLeadModal: React.FC<EducationDemoDayLeadModalProps> = ({
  isOpen,
  onClose,
  conversation,
  onCreated,
  onInsertConfirmation,
}) => {
  const recordCompanyId = useRecordCompanyId();
  const [events, setEvents] = useState<DemoDayEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [registrationType, setRegistrationType] = useState<"demo_day" | "lead_only">("demo_day");
  const [selectedEventId, setSelectedEventId] = useState<string>("");

  const [studentName, setStudentName] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [phone, setPhone] = useState("");
  const [ageInput, setAgeInput] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;
    setGuardianName(conversation?.customerName || "");
    setStudentName("");
    setPhone(toAsciiDigits(conversation?.customerPhone || ""));
    setAgeInput("");
    setNotes("");
    setRegistrationType("demo_day");
    setSelectedEventId("");

    setLoadingEvents(true);
    fetchDemoDays({}, recordCompanyId)
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        const now = Date.now();
        const bookable = sortByPhase(
          list.filter((ev) => {
            const phase = resolveDemoDayPhase(ev, now);
            return phase === "SCHEDULED" || phase === "LIVE";
          }),
          now,
        );
        setEvents(bookable);
        if (bookable.length > 0 && bookable[0]) {
          setSelectedEventId(bookable[0].id);
        } else {
          setSelectedEventId("");
          setRegistrationType("lead_only");
        }
      })
      .catch((err) => {
        if (!active) return;
        console.warn("Failed to load demo days for registration:", err);
        setEvents([]);
        setSelectedEventId("");
        setRegistrationType("lead_only");
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, conversation, recordCompanyId]);

  const bookingDisabled = !loadingEvents && events.length === 0;
  const selectedEvent = events.find((ev) => ev.id === selectedEventId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedStudent = studentName.trim();
    const trimmedGuardian = guardianName.trim();
    const normalizedPhone = toAsciiDigits(phone).trim();
    const trimmedAge = toAsciiDigits(ageInput).trim();
    const parsedAge = trimmedAge === "" ? NaN : Number(trimmedAge);

    if (!trimmedGuardian || !trimmedStudent || !normalizedPhone) {
      toast.error("يرجى إدخال اسم ولي الأمر واسم الطالب ورقم الهاتف للتواصل");
      return;
    }

    if (countPhoneDigits(normalizedPhone) < 10) {
      toast.error("رقم الهاتف يجب أن يحتوي على 10 أرقام على الأقل");
      return;
    }

    if (!Number.isInteger(parsedAge) || parsedAge < 3 || parsedAge > 18) {
      toast.error("يرجى إدخال عمر الطالب كرقم صحيح بين 3 و 18 سنة");
      return;
    }

    const sourceChannel = resolveConversationChannel(conversation);
    const trimmedNotes = notes.trim();

    if (registrationType === "lead_only") {
      setSubmitting(true);
      try {
        const requestPayload = {
          studentName: trimmedStudent,
          guardianName: trimmedGuardian,
          phone: normalizedPhone,
          age: parsedAge,
          notes: trimmedNotes || undefined,
          sourceChannel,
          conversationId: conversation?.id || undefined,
        };
        await createDemoDayRequest(requestPayload, recordCompanyId);

        toast.success(`تم تسجيل ${trimmedStudent} بنجاح كطلب متابعة`);

        if (onInsertConfirmation) {
          onInsertConfirmation(
            `تم تسجيل بيانات حضرتك (${trimmedStudent} - ${normalizedPhone})، وسيقوم مسؤول المتابعة بالتواصل معكم هاتفياً لتقديم كافة التفاصيل.`,
          );
        }

        onCreated?.();
        onClose();
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : "فشل تسجيل الطلب";
        toast.error(errorMsg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!selectedEvent) {
      toast.error("يرجى اختيار فعالية متاحة للحجز");
      return;
    }

    setSubmitting(true);
    try {
      const attendeePayload = {
        studentName: trimmedStudent,
        guardianName: trimmedGuardian,
        phone: normalizedPhone,
        age: parsedAge,
        notes: trimmedNotes || undefined,
        sourceChannel,
        leadSource: sourceChannel,
        adId: conversation?.adId || undefined,
        postId: conversation?.postId || undefined,
        conversationId: conversation?.id || undefined,
      };
      await registerAttendee(selectedEvent.id, attendeePayload, recordCompanyId);

      toast.success(`تم تسجيل ${trimmedStudent} بنجاح في ${selectedEvent.title}`);

      if (onInsertConfirmation) {
        const scheduleText = formatEventSchedule(selectedEvent.scheduledAt);
        const eventType = resolveEventType(selectedEvent.eventType);
        const numericPrice = selectedEvent.price != null ? Number(selectedEvent.price) : NaN;
        const pricePart =
          eventType === "CAMP" && Number.isFinite(numericPrice) && numericPrice > 0
            ? ` برسوم ${numericPrice} ج.م`
            : "";
        const schedulePart = scheduleText ? ` (${scheduleText})` : "";

        onInsertConfirmation(
          `تم تسجيل حجز حضرتك في ${selectedEvent.title}${schedulePart}${pricePart} باسم ${trimmedStudent} ورقم ${normalizedPhone}، تشرفونا في الموعد إن شاء الله.`,
        );
      }

      onCreated?.();
      onClose();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "فشل تسجيل الحجز";
      toast.error(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md p-5 bg-card text-foreground" dir="rtl">
        <DialogHeader className="text-start pb-2 border-b border-border/50">
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
            <span className="p-1.5 rounded-lg bg-warning/15 text-warning">
              <GraduationCap className="w-5 h-5" />
            </span>
            <span>حجز ديمو داي / طلب متابعة</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 mt-2">
          <div className="grid grid-cols-2 gap-2 p-1 bg-muted/40 rounded-lg border border-border/50 text-xs">
            <button
              type="button"
              disabled={bookingDisabled}
              onClick={() => setRegistrationType("demo_day")}
              className={`py-1.5 px-2.5 rounded-md font-semibold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
                registrationType === "demo_day"
                  ? "bg-background text-foreground shadow-2xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground cursor-pointer"
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-warning" />
              <span>حجز موعد</span>
            </button>
            <button
              type="button"
              onClick={() => setRegistrationType("lead_only")}
              className={`py-1.5 px-2.5 rounded-md font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                registrationType === "lead_only"
                  ? "bg-background text-foreground shadow-2xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-info" />
              <span>طلب تفاصيل (Lead فقط)</span>
            </button>
          </div>

          {registrationType === "demo_day" && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                <span>اختر الفعالية المتاحة</span>
              </label>

              {loadingEvents ? (
                <div className="flex items-center justify-center p-3 text-xs text-muted-foreground bg-muted/20 rounded-lg border border-border/40">
                  <Loader2 className="w-4 h-4 animate-spin me-2 text-primary" />
                  <span>جاري تحميل المواعيد المتاحة...</span>
                </div>
              ) : events.length > 0 ? (
                <div className="space-y-1.5">
                  <select
                    aria-label="اختر الفعالية المتاحة"
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-border/60 bg-background px-3 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {events.map((ev) => {
                      const typeLabel = formatEventTypeLabel(ev.eventType, ev.price, false);
                      const dateLabel = Number.isFinite(new Date(ev.scheduledAt).getTime())
                        ? new Date(ev.scheduledAt).toLocaleDateString("ar-EG", { month: "short", day: "numeric" })
                        : "";
                      const placeLabel = ev.locationType === "ONLINE" ? "أونلاين" : "بالفرع";
                      return (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} — {typeLabel}
                          {dateLabel ? ` — ${dateLabel}` : ""} ({placeLabel})
                        </option>
                      );
                    })}
                  </select>

                  {selectedEvent && (
                    <div className="p-2.5 rounded-lg bg-warning/10 border border-warning/25 text-[11px] text-foreground space-y-1">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3 text-warning" />
                          <span>
                            {new Date(selectedEvent.scheduledAt).toLocaleTimeString("ar-EG", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-warning" />
                          <span>
                            {selectedEvent.locationType === "ONLINE"
                              ? "أونلاين"
                              : selectedEvent.room || "مقر الأكاديمية بالفرع"}
                          </span>
                        </span>
                        <span className="font-semibold text-warning">
                          {formatEventTypeLabel(selectedEvent.eventType, selectedEvent.price, false)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 text-center rounded-lg bg-muted/30 border border-border/50 text-xs text-muted-foreground">
                  لا توجد فعاليات قادمة حالياً
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                <User className="w-3 h-3 text-muted-foreground" />
                <span>اسم ولي أمر الطالب *</span>
              </label>
              <input
                type="text"
                required
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="مثال: أحمد محمود"
                className="w-full h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                <GraduationCap className="w-3 h-3 text-muted-foreground" />
                <span>اسم الطالب *</span>
              </label>
              <input
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="مثال: يوسف أحمد"
                className="w-full h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                <Phone className="w-3 h-3 text-muted-foreground" />
                <span>رقم هاتف ولي الأمر *</span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(toAsciiDigits(e.target.value))}
                placeholder="010XXXXXXXX"
                className="w-full h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs font-mono tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary text-start"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground block">
                السن (3 - 18) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                dir="ltr"
                value={ageInput}
                onChange={(e) => setAgeInput(toAsciiDigits(e.target.value).replace(/[^\d]/g, ""))}
                placeholder="10"
                aria-label="سن الطالب"
                className="w-full h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs font-mono tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary text-start"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">
              ملاحظات أو أسئلة العميل
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: مهتم بتعلم بايثون، يفضل الفرع..."
              className="w-full h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>

          <DialogFooter className="gap-2 pt-2 border-t border-border/50 flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="text-xs cursor-pointer"
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>جاري التسجيل...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{registrationType === "lead_only" ? "حفظ طلب المتابعة" : "تأكيد تسجيل الحجز"}</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EducationDemoDayLeadModal;
