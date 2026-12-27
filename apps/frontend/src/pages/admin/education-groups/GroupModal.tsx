import React from "react";
import { useTranslation } from "react-i18next";
import { XCircle } from "lucide-react";
import { GroupAvailabilityPanel } from "../GroupAvailabilityPanel";
import type { BranchWithClassrooms, EducationGroup } from "./types";
import { ScheduleBuilder } from "./ScheduleBuilder";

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

  return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" dir={isEn ? "ltr" : "rtl"}>
          <div className="bg-card border border-border rounded-xl shadow-2xl p-6 w-full max-w-xl mx-auto space-y-4 max-h-[90vh] overflow-y-auto font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                {editingGroup.id
                  ? t("education.groups.editGroupTitle", isEn ? "Edit Study Group" : "تعديل بيانات المجموعة")
                  : t("education.groups.createGroupTitle", isEn ? "Create New Study Group" : "إنشاء مجموعة دراسية جديدة")}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGroup} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.fieldName", isEn ? "Group Name *" : "اسم المجموعة *")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingGroup.name || ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, name: e.target.value })}
                    placeholder={t("education.groups.namePlaceholder", isEn ? "e.g. English - Elementary Heroes - Level 1" : "مثال: لغة إنجليزية - أبطال الابتدائي - ليفل 1")}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.fieldCode", isEn ? "Group Code" : "كود المجموعة")}
                  </label>
                  <input
                    type="text"
                    value={editingGroup.code || ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, code: e.target.value })}
                    placeholder="GRP-101"
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>

                {enableSubjects && (
                  <div className="space-y-1">
                    <label className="font-semibold text-foreground">
                      {t("education.groups.fieldSubject", isEn ? "Subject *" : "المادة الدراسية *")}
                    </label>
                    <select
                      required={enableSubjects}
                      value={editingGroup.subjectId || ""}
                      onChange={(e) => setEditingGroup({ ...editingGroup, subjectId: e.target.value })}
                      className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                    >
                      <option value="">{t("education.groups.selectSubjectPrompt", isEn ? "Select Subject..." : "اختر المادة...")}</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    {subjects.length === 0 && (
                      <span className="text-[10px] text-warning dark:text-warning block">
                        {t("education.groups.noSubjectsAlert", isEn ? "No subjects registered yet. Add a subject first." : "لا توجد مواد مسجلة بعد. أضف مادة أولاً من تبويب المواد.")}
                      </span>
                    )}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.fieldTeacher", isEn ? "Assigned Instructor" : "المعلم المسؤول")}
                  </label>
                  <select
                    value={editingGroup.teacherId || ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, teacherId: e.target.value })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  >
                    <option value="">{t("education.groups.selectTeacherOptional", isEn ? "Select Instructor (Optional)..." : "اختر المعلم (اختياري)...")}</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {teachers.length === 0 && (
                    <span className="text-[10px] text-muted-foreground block">
                      ({t("education.groups.assignTeacherLater", isEn ? "You can assign instructor later" : "يمكنك إنشاء المجموعة وتعيين المعلم لاحقاً")})
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.fieldLevel", isEn ? "Level / Grade" : "المستوى / المرحلة")}
                  </label>
                  <input
                    type="text"
                    value={editingGroup.level || ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, level: e.target.value })}
                    placeholder="Grade 4 / Level 2"
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.fieldCapacity", isEn ? "Capacity (Maximum Students) *" : "الطاقة الاستيعابية (الحد الأقصى) *")}
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={editingGroup.capacity || 15}
                    onChange={(e) => setEditingGroup({ ...editingGroup, capacity: parseInt(e.target.value, 10) })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {t("education.groups.fieldBranch", isEn ? "Educational Branch" : "الفرع التعليمي")}
                  </label>
                  <select
                    value={editingGroup.branchId || ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, branchId: e.target.value || null })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  >
                    <option value="">{isEn ? "-- Select Branch (Optional) --" : "-- اختر الفرع (اختياري) --"}</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {isEn ? "Classroom" : "القاعة"}
                  </label>
                  <select
                    value={editingGroup.classroomId || ""}
                    onChange={(e) => {
                      const roomId = e.target.value || null;
                      const room = (branches.find((b) => b.id === editingGroup.branchId)?.classrooms || []).find(
                        (c) => c.id === roomId
                      );
                      setEditingGroup({
                        ...editingGroup,
                        classroomId: roomId,
                        room: room ? room.name : editingGroup.room,
                        capacity:
                          room && room.capacity
                            ? Math.min(editingGroup.capacity || room.capacity, room.capacity)
                            : editingGroup.capacity,
                        scheduleSlots: (editingGroup.scheduleSlots || []).map((s) => ({
                          ...s,
                          room: room ? room.name : s.room,
                        })),
                      });
                    }}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  >
                    <option value="">
                      {isEn ? "-- No specific classroom (manual room text) --" : "-- بدون قاعة محددة (اسم القاعة يدوياً) --"}
                    </option>
                    {(branches.find((b) => b.id === editingGroup.branchId)?.classrooms || [])
                      .filter((c) => c.isActive !== false)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.capacity ? ` - ${c.capacity} ${isEn ? "seats" : "مقعد"}` : ""}
                        </option>
                      ))}
                  </select>
                  {!editingGroup.branchId && (
                    <p className="text-[10px] text-muted-foreground">
                      {isEn ? "Select a branch first to list its classrooms." : "اختر الفرع أولاً لعرض قاعاته."}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {isEn ? "Course Start Date" : "تاريخ بداية الكورس / المجموعة"}
                  </label>
                  <input
                    type="date"
                    value={editingGroup.startDate ? String(editingGroup.startDate).split("T")[0] : ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, startDate: e.target.value })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">
                    {isEn ? "Course End Date" : "تاريخ نهاية الكورس / المجموعة"}
                  </label>
                  <input
                    type="date"
                    value={editingGroup.endDate ? String(editingGroup.endDate).split("T")[0] : ""}
                    onChange={(e) => setEditingGroup({ ...editingGroup, endDate: e.target.value })}
                    className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Multi-Slot Schedule Builder */}
              <ScheduleBuilder
                editingGroup={editingGroup}
                setEditingGroup={setEditingGroup}
                weekDays={weekDays}
                isEn={isEn}
              />
              {/* Available / busy times for the chosen teacher or classroom */}
              <GroupAvailabilityPanel
                teacherId={editingGroup.teacherId || null}
                classroomId={editingGroup.classroomId || null}
                room={editingGroup.room || null}
                branchId={editingGroup.branchId || null}
                excludeGroupId={editingGroup.id || null}
                isEn={isEn}
                onPickSlot={handlePickAvailabilitySlot}
              />

              {/* Location / Room */}
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  {t("education.groups.fieldRoom", isEn ? "Classroom or Online Link" : "القاعة أو رابط الأونلاين")}
                </label>
                <input
                  type="text"
                  value={editingGroup.room || ""}
                  onChange={(e) => setEditingGroup({ ...editingGroup, room: e.target.value })}
                  placeholder={t("education.groups.roomPlaceholder", isEn ? "Room 3, 2nd Floor or Zoom link" : "مثال: قاعة 3 - الدور الثاني أو رابط Zoom")}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Auto Generate Toggle */}
              <div className="flex items-center gap-2.5 bg-primary/5 p-3 rounded-xl border border-primary/20">
                <input
                  type="checkbox"
                  id="autoGenSessions"
                  checked={!!editingGroup.autoGenerateSessions}
                  onChange={(e) => setEditingGroup({ ...editingGroup, autoGenerateSessions: e.target.checked })}
                  className="rounded border-input text-primary focus:ring-primary size-4"
                />
                <label htmlFor="autoGenSessions" className="text-xs font-semibold text-foreground cursor-pointer select-none">
                  {isEn ? "Auto-generate scheduled sessions for this period and assign to teacher" : "توليد جدول الحصص تلقائياً لهذه الفترة وتعيينها للمدرس"}
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  {t("education.common.cancel", isEn ? "Cancel" : "إلغاء")}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 shadow-sm"
                >
                  {editingGroup.id
                    ? t("education.groups.updateGroupBtn", isEn ? "Update Group" : "تحديث المجموعة")
                    : t("education.groups.createGroupBtn", isEn ? "Create Group" : "إنشاء المجموعة")}
                </button>
              </div>
            </form>
          </div>
        </div>
  );
}
