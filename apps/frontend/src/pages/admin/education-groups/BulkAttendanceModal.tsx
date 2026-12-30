import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationGroup, GroupDetails } from "./types";
import { EducationSegments } from "../education-management/EducationSegments";
import { FormSheet } from "../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";

export interface BulkAttendanceModalProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  setAttendanceModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleSaveAttendance: (e: React.FormEvent) => Promise<void>;
  sessionDate: string | undefined;
  setSessionDate: React.Dispatch<React.SetStateAction<string | undefined>>;
  sessionTopic: string;
  setSessionTopic: React.Dispatch<React.SetStateAction<string>>;
  sessionHomework: string;
  setSessionHomework: React.Dispatch<React.SetStateAction<string>>;
  attendanceRecords: Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>;
  setAttendanceRecords: React.Dispatch<
    React.SetStateAction<Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>>
  >;
  groupDetails: GroupDetails | null;
  notifyWhatsApp: boolean;
  setNotifyWhatsApp: React.Dispatch<React.SetStateAction<boolean>>;
}

export function BulkAttendanceModal({
  activeGroup,
  isEn,
  setAttendanceModalOpen,
  handleSaveAttendance,
  sessionDate,
  setSessionDate,
  sessionTopic,
  setSessionTopic,
  sessionHomework,
  setSessionHomework,
  attendanceRecords,
  setAttendanceRecords,
  groupDetails,
  notifyWhatsApp,
  setNotifyWhatsApp,
}: BulkAttendanceModalProps) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [dateError, setDateError] = useState<string | undefined>();
  const dateRef = useRef<HTMLInputElement>(null);

  const activeMembers = groupDetails?.members?.filter((m) => m.status === "ACTIVE") || [];
  const presentCount = Object.values(attendanceRecords).filter((r) => r.status === "PRESENT").length;
  const absentCount = Object.values(attendanceRecords).filter((r) => r.status === "ABSENT").length;

  const setAllStatus = (status: "PRESENT" | "ABSENT") => {
    const updated: Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }> = {};
    Object.keys(attendanceRecords).forEach((id) => {
      updated[id] = { status, notes: "" };
    });
    setAttendanceRecords(updated);
  };

  const handleSubmit = async () => {
    if (savingRef.current) return;
    if (!sessionDate?.trim()) {
      setDateError(isEn ? "Session date is required" : "تاريخ الحصة مطلوب");
      focusAndScroll(dateRef.current);
      return;
    }
    setDateError(undefined);
    savingRef.current = true;
    setSaving(true);
    try {
      await handleSaveAttendance({ preventDefault: () => {} } as React.FormEvent);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = t(
    "education.groups.bulkAttendanceModalTitle",
    isEn ? "Group attendance" : "تسجيل حضور المجموعة"
  );
  const dateFieldCls = `${FIELD_CLS} font-mono tabular-nums`;
  const bulkBtnCls =
    "inline-flex min-h-10 items-center rounded-lg bg-muted px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/80 active:scale-[0.97] sm:min-h-8";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={() => setAttendanceModalOpen(false)} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : t("education.groups.saveAttendanceBtn", isEn ? "Save attendance" : "حفظ الحضور")}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={() => setAttendanceModalOpen(false)} footer={footer} isEn={isEn}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
        className="space-y-3.5"
      >
        <dl className="divide-y divide-border/70 border-b border-border/70 text-xs">
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-muted-foreground">{isEn ? "Group" : "المجموعة"}</dt>
            <dd className="truncate font-semibold text-foreground">{activeGroup.name}</dd>
          </div>
          {activeGroup.teacherName ? (
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">{isEn ? "Teacher" : "المدرس"}</dt>
              <dd className="truncate font-semibold text-foreground">{activeGroup.teacherName}</dd>
            </div>
          ) : null}
        </dl>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="attendance-session-date" className={LABEL_CLS}>
              {t("education.groups.sessionDateField", isEn ? "Session Date *" : "تاريخ الحصة *")}
            </label>
            <input
              ref={dateRef}
              id="attendance-session-date"
              type="date"
              dir="ltr"
              value={sessionDate || ""}
              onChange={(e) => {
                setSessionDate(e.target.value);
                if (dateError) setDateError(undefined);
              }}
              className={dateFieldCls}
            />
            {dateError ? <p role="alert" className={ERROR_CLS}>{dateError}</p> : null}
          </div>

          <div className="space-y-1">
            <label htmlFor="attendance-session-topic" className={LABEL_CLS}>
              {isEn ? "Lesson topic" : "موضوع الحصة"}
            </label>
            <input
              id="attendance-session-topic"
              type="text"
              value={sessionTopic}
              onChange={(e) => setSessionTopic(e.target.value)}
              className={FIELD_CLS}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="attendance-session-homework" className={LABEL_CLS}>
            {isEn ? "Homework" : "الواجب المنزلي"}
          </label>
          <input
            id="attendance-session-homework"
            type="text"
            value={sessionHomework}
            onChange={(e) => setSessionHomework(e.target.value)}
            className={FIELD_CLS}
          />
        </div>

        <div className="space-y-2 border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-success">
                {t("education.groups.present", isEn ? "Present" : "حاضر")}{" "}
                <span className="font-mono tabular-nums">{presentCount}</span>
              </span>
              <span className="font-semibold text-destructive">
                {t("education.groups.absent", isEn ? "Absent" : "غائب")}{" "}
                <span className="font-mono tabular-nums">{absentCount}</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setAllStatus("PRESENT")} className={bulkBtnCls}>
                {t("education.groups.markAllPresent", isEn ? "All present" : "تحضير الكل")}
              </button>
              <button type="button" onClick={() => setAllStatus("ABSENT")} className={bulkBtnCls}>
                {t("education.groups.markAllAbsent", isEn ? "All absent" : "تغييب الكل")}
              </button>
            </div>
          </div>

          <div className="divide-y divide-border/70">
            {activeMembers.map((member) => {
              const record = attendanceRecords[member.studentId] || { status: "PRESENT", notes: "" };
              return (
                <div
                  key={member.studentId}
                  className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-2 text-xs">
                    <span className="truncate font-semibold text-foreground">{member.studentName}</span>
                    {member.studentCode ? (
                      <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums" dir="ltr">
                        #{member.studentCode}
                      </span>
                    ) : null}
                  </div>
                  <EducationSegments<"PRESENT" | "ABSENT" | "EXCUSED">
                    value={record.status}
                    onChange={(status) =>
                      setAttendanceRecords({
                        ...attendanceRecords,
                        [member.studentId]: { ...record, status },
                      })
                    }
                    label={member.studentName}
                    options={[
                      { value: "PRESENT", label: t("education.groups.present", isEn ? "Present" : "حاضر") },
                      { value: "ABSENT", label: t("education.groups.absent", isEn ? "Absent" : "غائب") },
                      { value: "EXCUSED", label: t("education.groups.excused", isEn ? "Excused" : "معتذر") },
                    ]}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <label
          htmlFor="attendance-whatsapp-notify"
          className="flex min-h-10 cursor-pointer items-center gap-2.5 border-t border-border/70 pt-3 text-xs font-medium text-foreground select-none"
        >
          <input
            type="checkbox"
            id="attendance-whatsapp-notify"
            checked={notifyWhatsApp}
            onChange={(e) => setNotifyWhatsApp(e.target.checked)}
            className="h-4 w-4 shrink-0 rounded border-input text-primary focus:ring-primary"
          />
          <span>
            {isEn ? "Send WhatsApp notice to absent guardians" : "إرسال إشعار واتساب لأولياء أمور الغائبين"}
          </span>
        </label>
      </form>
    </FormSheet>
  );
}
