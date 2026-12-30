import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import type { EducationGroup, GroupMember } from "./types";
import { FormSheet } from "../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";

export interface GroupTransferModalProps {
  activeGroup: EducationGroup;
  transferStudent: GroupMember;
  isEn: boolean;
  setTransferModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleTransferMember: (e: React.FormEvent) => Promise<void>;
  targetGroupId: string;
  setTargetGroupId: React.Dispatch<React.SetStateAction<string>>;
  groups: EducationGroup[];
}

export function GroupTransferModal({
  activeGroup,
  transferStudent,
  isEn,
  setTransferModalOpen,
  handleTransferMember,
  targetGroupId,
  setTargetGroupId,
  groups,
}: GroupTransferModalProps) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | undefined>();
  const targetGroupRef = useRef<HTMLSelectElement>(null);

  const handleSubmit = async () => {
    if (savingRef.current) return;
    if (!targetGroupId) {
      setError(isEn ? "Target group is required" : "اختيار المجموعة البديلة مطلوب");
      focusAndScroll(targetGroupRef.current);
      return;
    }
    setError(undefined);
    savingRef.current = true;
    setSaving(true);
    try {
      await handleTransferMember({ preventDefault: () => {} } as React.FormEvent);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const title = isEn ? "Transfer student" : "نقل طالب";

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={() => setTransferModalOpen(false)} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={saving} className={BTN_PRIMARY_CLS}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : isEn ? "Confirm transfer" : "تأكيد النقل"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={() => setTransferModalOpen(false)} footer={footer} isEn={isEn}>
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
            <dt className="text-muted-foreground">{isEn ? "Student" : "الطالب"}</dt>
            <dd className="truncate font-semibold text-foreground">{transferStudent.studentName}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-muted-foreground">{isEn ? "Current group" : "المجموعة الحالية"}</dt>
            <dd className="truncate font-semibold text-foreground">{activeGroup.name}</dd>
          </div>
        </dl>

        <div className="space-y-1">
          <label htmlFor="group-transfer-target" className={LABEL_CLS}>
            {isEn ? "Target group *" : "المجموعة البديلة *"}
          </label>
          <select
            ref={targetGroupRef}
            id="group-transfer-target"
            value={targetGroupId}
            onChange={(e) => {
              setTargetGroupId(e.target.value);
              if (error) setError(undefined);
            }}
            className={FIELD_CLS}
          >
            <option value="">{isEn ? "Select group" : "اختر المجموعة"}</option>
            {groups
              .filter((g) => g.id !== activeGroup.id)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.subjectName ? ` - ${g.subjectName}` : ""} ({Math.max(0, g.capacity - (g.activeMembers || 0))})
                </option>
              ))}
          </select>
          {error ? <p role="alert" className={ERROR_CLS}>{error}</p> : null}
        </div>
      </form>
    </FormSheet>
  );
}
