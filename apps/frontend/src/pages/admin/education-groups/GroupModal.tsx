import React, { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { GroupAvailabilityPanel } from "../GroupAvailabilityPanel";
import type { BranchWithClassrooms, EducationGroup } from "./types";
import { ScheduleBuilder } from "./ScheduleBuilder";
import { FormSheet } from "../education-management/forms/FormSheet";
import { FormSection } from "../education-management/forms/FormSection";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
import { useGroupModalForm, type GroupFieldErrors } from "./forms/useGroupModalForm";

export interface GroupModalProps {
  editingGroup: Partial<EducationGroup>;
  setEditingGroup: React.Dispatch<React.SetStateAction<Partial<EducationGroup> | null>>;
  setGroupModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  enableSubjects: boolean;
  subjects: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  branches: BranchWithClassrooms[];
  handleSaveGroup: (e: React.FormEvent) => Promise<void>;
  handlePickAvailabilitySlot: (slot: { dayOfWeek: string; startTime: string; endTime: string }) => void;
  weekDays: { id: string; label: string }[];
  isEn: boolean;
}

export function GroupModal({
  editingGroup,
  setEditingGroup,
  setGroupModalOpen,
  enableSubjects,
  subjects,
  teachers,
  branches,
  handleSaveGroup,
  handlePickAvailabilitySlot,
  weekDays,
  isEn,
}: GroupModalProps) {
  const { t } = useTranslation();
  const nameRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLSelectElement>(null);
  const capacityRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);

  const gf = useGroupModalForm({
    editingGroup,
    setEditingGroup,
    enableSubjects,
    branches,
    handleSaveGroup,
    isEn,
  });

  const handleSubmit = async () => {
    const invalid = await gf.submit();
    if (invalid) {
      const refs: Record<keyof GroupFieldErrors, React.RefObject<HTMLElement>> = {
        name: nameRef,
        subjectId: subjectRef,
        capacity: capacityRef,
        endDate: endDateRef,
      };
      focusAndScroll(refs[invalid].current);
    }
  };

  const title = editingGroup.id
    ? isEn ? "Edit group" : "تعديل مجموعة"
    : isEn ? "Add group" : "إضافة مجموعة";
  const monoFieldCls = `${FIELD_CLS} font-mono tabular-nums`;

  const footer = (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={() => setGroupModalOpen(false)} className={BTN_SECONDARY_CLS}>
        {t("education.actions.cancel", isEn ? "Cancel" : "إلغاء")}
      </button>
      <button type="button" onClick={handleSubmit} disabled={gf.saving} className={BTN_PRIMARY_CLS}>
        {gf.saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {gf.saving
            ? t("education.actions.saving", isEn ? "Saving..." : "جارٍ الحفظ...")
            : t("education.actions.save", isEn ? "Save" : "حفظ")}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet title={title} onClose={() => setGroupModalOpen(false)} footer={footer} isEn={isEn}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
        className="space-y-3.5"
      >
        <div className="space-y-1">
          <label htmlFor="group-name" className={LABEL_CLS}>
            {t("education.groups.fieldName", isEn ? "Group Name *" : "اسم المجموعة *")}
          </label>
          <input
            ref={nameRef}
            id="group-name"
            type="text"
            value={editingGroup.name || ""}
            onChange={(e) => {
              setEditingGroup({ ...editingGroup, name: e.target.value });
              if (gf.errors.name) gf.setErrors((p) => ({ ...p, name: undefined }));
            }}
            className={FIELD_CLS}
          />
          {gf.errors.name ? <p role="alert" className={ERROR_CLS}>{gf.errors.name}</p> : null}
        </div>

        <div className={`grid gap-2.5 ${enableSubjects ? "grid-cols-2" : "grid-cols-1"}`}>
          {enableSubjects ? (
            <div className="space-y-1">
              <label htmlFor="group-subject" className={LABEL_CLS}>
                {t("education.groups.fieldSubject", isEn ? "Subject *" : "المادة *")}
              </label>
              <select
                ref={subjectRef}
                id="group-subject"
                value={editingGroup.subjectId || ""}
                onChange={(e) => {
                  setEditingGroup({ ...editingGroup, subjectId: e.target.value });
                  if (gf.errors.subjectId) gf.setErrors((p) => ({ ...p, subjectId: undefined }));
                }}
                className={FIELD_CLS}
              >
                <option value="">{isEn ? "Select subject" : "اختر المادة"}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              {gf.errors.subjectId ? <p role="alert" className={ERROR_CLS}>{gf.errors.subjectId}</p> : null}
            </div>
          ) : null}

          <div className="space-y-1">
            <label htmlFor="group-teacher" className={LABEL_CLS}>
              {isEn ? "Teacher" : "المدرس"}
            </label>
            <select
              id="group-teacher"
              value={editingGroup.teacherId || ""}
              onChange={(e) => setEditingGroup({ ...editingGroup, teacherId: e.target.value || null })}
              className={FIELD_CLS}
            >
              <option value="">{isEn ? "No teacher" : "بدون مدرس"}</option>
              {teachers.map((tc) => (
                <option key={tc.id} value={tc.id}>{tc.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="group-level" className={LABEL_CLS}>
              {t("education.groups.fieldLevel", isEn ? "Level / Grade" : "المستوى / المرحلة")}
            </label>
            <input
              id="group-level"
              type="text"
              value={editingGroup.level || ""}
              onChange={(e) => setEditingGroup({ ...editingGroup, level: e.target.value })}
              className={FIELD_CLS}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="group-capacity" className={LABEL_CLS}>
              {isEn ? "Capacity *" : "السعة *"}
            </label>
            <input
              ref={capacityRef}
              id="group-capacity"
              type="number"
              min={1}
              value={gf.capacityText}
              onChange={(e) => gf.handleCapacityChange(e.target.value)}
              className={monoFieldCls}
            />
            {gf.errors.capacity ? <p role="alert" className={ERROR_CLS}>{gf.errors.capacity}</p> : null}
          </div>
        </div>

        <div className={`grid gap-2.5 ${gf.showClassroom ? "grid-cols-2" : "grid-cols-1"}`}>
          <div className="space-y-1">
            <label htmlFor="group-branch" className={LABEL_CLS}>
              {isEn ? "Branch" : "الفرع"}
            </label>
            <select
              id="group-branch"
              value={editingGroup.branchId || ""}
              onChange={(e) => gf.handleBranchChange(e.target.value)}
              className={FIELD_CLS}
            >
              <option value="">{isEn ? "No branch" : "بدون فرع"}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>

          {gf.showClassroom ? (
            <div className="space-y-1">
              <label htmlFor="group-classroom" className={LABEL_CLS}>
                {isEn ? "Classroom" : "القاعة"}
              </label>
              <select
                id="group-classroom"
                value={editingGroup.classroomId || ""}
                onChange={(e) => gf.handleClassroomChange(e.target.value)}
                className={FIELD_CLS}
              >
                <option value="">{isEn ? "Manual room" : "يدوي / أونلاين"}</option>
                {gf.branchClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.capacity ? ` (${c.capacity})` : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {!editingGroup.classroomId || !gf.showClassroom ? (
          <div className="space-y-1">
            <label htmlFor="group-room" className={LABEL_CLS}>
              {t("education.groups.fieldRoom", isEn ? "Room or online link" : "القاعة أو رابط الأونلاين")}
            </label>
            <input
              id="group-room"
              type="text"
              value={editingGroup.room || ""}
              onChange={(e) => setEditingGroup({ ...editingGroup, room: e.target.value })}
              className={FIELD_CLS}
            />
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="group-start-date" className={LABEL_CLS}>
              {isEn ? "Start date" : "تاريخ البداية"}
            </label>
            <input
              id="group-start-date"
              type="date"
              dir="ltr"
              value={gf.startDateVal}
              onChange={(e) => {
                setEditingGroup({ ...editingGroup, startDate: e.target.value || null });
                if (gf.errors.endDate) gf.setErrors((p) => ({ ...p, endDate: undefined }));
              }}
              className={monoFieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="group-end-date" className={LABEL_CLS}>
              {isEn ? "End date" : "تاريخ النهاية"}
            </label>
            <input
              ref={endDateRef}
              id="group-end-date"
              type="date"
              dir="ltr"
              value={gf.endDateVal}
              onChange={(e) => {
                setEditingGroup({ ...editingGroup, endDate: e.target.value || null });
                if (gf.errors.endDate) gf.setErrors((p) => ({ ...p, endDate: undefined }));
              }}
              className={monoFieldCls}
            />
            {gf.errors.endDate ? <p role="alert" className={ERROR_CLS}>{gf.errors.endDate}</p> : null}
          </div>
        </div>

        <FormSection label={isEn ? "Schedule" : "المواعيد"} value={String(gf.slotsCount)} defaultOpen>
          <ScheduleBuilder
            editingGroup={editingGroup}
            setEditingGroup={setEditingGroup}
            weekDays={weekDays}
            isEn={isEn}
          />
          <GroupAvailabilityPanel
            teacherId={editingGroup.teacherId || null}
            classroomId={editingGroup.classroomId || null}
            room={editingGroup.room || null}
            branchId={editingGroup.branchId || null}
            excludeGroupId={editingGroup.id || null}
            isEn={isEn}
            onPickSlot={handlePickAvailabilitySlot}
          />
          <label
            htmlFor="group-auto-gen-sessions"
            className="flex min-h-10 cursor-pointer items-center gap-2.5 text-xs font-medium text-foreground select-none"
          >
            <input
              type="checkbox"
              id="group-auto-gen-sessions"
              checked={Boolean(editingGroup.autoGenerateSessions)}
              onChange={(e) =>
                setEditingGroup({ ...editingGroup, autoGenerateSessions: e.target.checked })
              }
              className="h-4 w-4 shrink-0 rounded border-input text-primary focus:ring-primary"
            />
            <span>
              {isEn ? "Create sessions for this period" : "إنشاء الحصص تلقائياً لهذه الفترة"}
            </span>
          </label>
        </FormSection>

        <FormSection
          label={t("education.groups.fieldCode", isEn ? "Group code" : "كود المجموعة")}
          value={editingGroup.code || undefined}
          defaultOpen={Boolean(editingGroup.id && editingGroup.code)}
        >
          <div className="space-y-1">
            <label htmlFor="group-code" className={LABEL_CLS}>
              {t("education.groups.fieldCode", isEn ? "Group code" : "كود المجموعة")}
            </label>
            <input
              id="group-code"
              type="text"
              dir="ltr"
              value={editingGroup.code || ""}
              onChange={(e) => setEditingGroup({ ...editingGroup, code: e.target.value })}
              className={monoFieldCls}
            />
          </div>
        </FormSection>
      </form>
    </FormSheet>
  );
}
