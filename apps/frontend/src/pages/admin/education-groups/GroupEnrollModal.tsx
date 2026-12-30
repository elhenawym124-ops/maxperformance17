import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationGroup } from "./types";
import { EducationSegments } from "../education-management/EducationSegments";
import { FormSheet } from "../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import { GroupStudentField, type GroupStudentOption } from "./forms/GroupStudentField";

export interface GroupEnrollModalProps {
  activeGroup: EducationGroup;
  isEn: boolean;
  setEnrollModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleEnrollStudent: (e: React.FormEvent) => Promise<void>;
  enrollStudentFilter: string;
  setEnrollStudentFilter: React.Dispatch<React.SetStateAction<string>>;
  enrollStudentId: string;
  setEnrollStudentId: React.Dispatch<React.SetStateAction<string>>;
  eligibleStudents: any[];
  enrollPaymentStatus: string;
  setEnrollPaymentStatus: React.Dispatch<React.SetStateAction<string>>;
  enrollAmountPaid: number | string;
  setEnrollAmountPaid: React.Dispatch<React.SetStateAction<number | string>>;
}

export function GroupEnrollModal({
  activeGroup,
  isEn,
  setEnrollModalOpen,
  handleEnrollStudent,
  enrollStudentFilter,
  setEnrollStudentFilter,
  enrollStudentId,
  setEnrollStudentId,
  eligibleStudents,
  enrollPaymentStatus,
  setEnrollPaymentStatus,
  enrollAmountPaid,
  setEnrollAmountPaid,
}: GroupEnrollModalProps) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [studentError, setStudentError] = useState<string | undefined>();
  const [pickedStudent, setPickedStudent] = useState<GroupStudentOption | null>(() =>
    enrollStudentId ? eligibleStudents.find((s) => s.id === enrollStudentId) || null : null
  );
  const studentSearchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!enrollStudentId) {
      setPickedStudent(null);
      return;
    }
    const found = eligibleStudents.find((s) => s.id === enrollStudentId);
    if (found) setPickedStudent(found);
  }, [enrollStudentId, eligibleStudents]);

  const normalizedPaymentStatus: "PAID" | "PARTIAL" | "PENDING" =
    enrollPaymentStatus === "PARTIAL"
      ? "PARTIAL"
      : enrollPaymentStatus === "PENDING"
      ? "PENDING"
      : "PAID";

  const handleSubmit = async () => {
    if (savingRef.current) return;
    if (!enrollStudentId) {
      setStudentError(isEn ? "Student is required" : "اختيار الطالب مطلوب");
      focusAndScroll(studentSearchRef.current);
      return;
    }
    setStudentError(undefined);
    savingRef.current = true;
    setSaving(true);
    try {
      await handleEnrollStudent({ preventDefault: () => {} } as React.FormEvent);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEn ? "Add student to group" : "إضافة طالب للمجموعة";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={() => setEnrollModalOpen(false)} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : t("education.actions.save", isEn ? "Save" : "حفظ")}
        </span>
      </button>
    </div>
  );

  const isFull = activeGroup.activeMembers >= activeGroup.capacity;
  const amountFieldCls = `${FIELD_CLS} font-mono tabular-nums`;

  return (
    <FormSheet title={title} onClose={() => setEnrollModalOpen(false)} footer={footer} isEn={isEn}>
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
        </dl>

        <GroupStudentField
          isEn={isEn}
          students={eligibleStudents}
          selectedStudent={pickedStudent}
          query={enrollStudentFilter}
          onQueryChange={setEnrollStudentFilter}
          onSelectStudent={(st) => {
            setPickedStudent(st);
            setEnrollStudentId(st.id);
            setStudentError(undefined);
          }}
          onClearStudent={() => {
            setPickedStudent(null);
            setEnrollStudentId("");
          }}
          error={studentError}
          searchInputRef={studentSearchRef}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={LABEL_CLS}>{isEn ? "Subscription payment" : "سداد الاشتراك"}</span>
          <EducationSegments<"PAID" | "PARTIAL" | "PENDING">
            value={normalizedPaymentStatus}
            onChange={(val) => setEnrollPaymentStatus(val)}
            label={isEn ? "Subscription payment" : "سداد الاشتراك"}
            options={[
              { value: "PAID", label: isEn ? "Paid" : "مسدد" },
              { value: "PARTIAL", label: isEn ? "Partial" : "جزئي" },
              { value: "PENDING", label: isEn ? "Unpaid" : "معلق" },
            ]}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="group-enroll-amount-paid" className={LABEL_CLS}>
            {isEn ? "Amount paid (EGP)" : "المبلغ المدفوع (ج.م)"}
          </label>
          <input
            id="group-enroll-amount-paid"
            type="number"
            min={0}
            value={enrollAmountPaid}
            onChange={(e) => setEnrollAmountPaid(e.target.value)}
            placeholder={activeGroup.feeAmount ? String(activeGroup.feeAmount) : "0"}
            className={amountFieldCls}
          />
        </div>

        {isFull ? (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
            {isEn ? (
              <>
                Group is full (<span className="font-mono tabular-nums">{activeGroup.capacity}</span>). Student will be added to the waitlist.
              </>
            ) : (
              <>
                المجموعة مكتملة (<span className="font-mono tabular-nums">{activeGroup.capacity}</span>). سيُضاف الطالب لقائمة الانتظار.
              </>
            )}
          </p>
        ) : null}
      </form>
    </FormSheet>
  );
}
