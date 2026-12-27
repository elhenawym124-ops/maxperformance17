import React, { useState } from "react";
import { toast } from "sonner";
import { api, getAuthHeaders } from "../education-management/api";
import type { EducationGroup } from "./types";

export function useGroupModal({
  fetchData,
  groups,
  activeGroup,
  setActiveGroup,
  fetchGroupDetails,
  enableSubjects,
  isEn,
}: {
  fetchData: () => Promise<void>;
  groups: EducationGroup[];
  activeGroup: EducationGroup | null;
  setActiveGroup: React.Dispatch<React.SetStateAction<EducationGroup | null>>;
  fetchGroupDetails: (groupId: string) => Promise<void>;
  enableSubjects: boolean;
  isEn: boolean;
}) {
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Partial<EducationGroup> | null>(null);

  const handlePickAvailabilitySlot = (slot: { dayOfWeek: string; startTime: string; endTime: string }) => {
    if (!editingGroup) return;
    const current = editingGroup.scheduleSlots || [];
    const exists = current.some((s) => s.dayOfWeek === slot.dayOfWeek && s.startTime === slot.startTime);
    if (exists) {
      toast(isEn ? "This slot is already in the schedule" : "الموعد ده مضاف بالفعل في جدول المجموعة");
      return;
    }
    const next = [...current, { ...slot, room: editingGroup.room || "" }];
    setEditingGroup({
      ...editingGroup,
      scheduleSlots: next,
      scheduleDays: [...new Set(next.map((s) => s.dayOfWeek))],
      startTime: next[0]?.startTime || editingGroup.startTime || "17:00",
      endTime: next[0]?.endTime || editingGroup.endTime || "18:30",
    });
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup?.name?.trim()) {
      toast.error(isEn ? "Group name is required" : "اسم المجموعة مطلوب");
      return;
    }
    if (enableSubjects && !editingGroup?.subjectId) {
      toast.error(isEn ? "Please select a subject" : "يرجى اختيار المادة الدراسية");
      return;
    }

    try {
      const isEdit = !!editingGroup.id;
      const url = isEdit ? api(`groups/${editingGroup.id}`) : api("groups");
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(editingGroup),
      });
      let data = await res.json();

      if (!data.success && data.code === 'STUDENT_SCHEDULE_CONFLICT') {
        const names = (data.conflicts || [])
          .map((c: any) => c.studentName)
          .filter(Boolean)
          .slice(0, 5)
          .join("، ");
        const force = window.confirm(
          `${data.error || ""}${names ? `\n${names}` : ""}\n\n${isEn ? "Save anyway?" : "هل تريد الحفظ رغم التعارض؟"}`
        );
        if (force) {
          const retry = await fetch(url, {
            method,
            headers: getAuthHeaders(),
            body: JSON.stringify({ ...editingGroup, allowConflicts: true }),
          });
          data = await retry.json();
        }
      }

      if (data.success) {
        toast.success(
          isEdit
            ? (isEn ? "Group updated successfully" : "تم تحديث المجموعة بنجاح")
            : (isEn ? "Group created successfully" : "تم إنشاء المجموعة بنجاح")
        );
        setGroupModalOpen(false);
        setEditingGroup(null);
        fetchData();
        if (editingGroup.id && activeGroup?.id === editingGroup.id) {
          fetchGroupDetails(editingGroup.id);
        }
      } else {
        toast.error(data.error || (isEn ? "Failed to save group" : "فشل حفظ المجموعة"));
      }
    } catch (err: any) {
      toast.error(err.message || (isEn ? "An error occurred while saving the group" : "حدث خطأ أثناء حفظ المجموعة"));
    }
  };

  const handleDeleteGroup = async (id: string, name: string) => {
    const confirmMsg = isEn
      ? `Are you sure you want to delete the group "${name}"? All associated attendance records will be removed.`
      : `هل أنت متأكد من حذف المجموعة "${name}"؟ سيتم حذف جميع تسجيلات الحضور الخاصة بها.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await fetch(api(`groups/${id}`), {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(isEn ? "Group deleted successfully" : "تم حذف المجموعة");
        if (activeGroup?.id === id) setActiveGroup(null);
        fetchData();
      } else {
        toast.error(data.error || (isEn ? "Failed to delete group" : "فشل حذف المجموعة"));
      }
    } catch (err: any) {
      toast.error(isEn ? "Error while deleting" : "حدث خطأ أثناء الحذف");
    }
  };

  const handleStartNewGroup = () => {
    const today = new Date().toISOString().split("T")[0];
    const threeMonthsLater = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    setEditingGroup({
      name: "",
      code: `GRP-${101 + groups.length}`,
      capacity: 15,
      classroomId: null,
      room: "",
      feeType: "MONTHLY",
      feeAmount: 0,
      teacherRateType: "PERCENTAGE",
      teacherRateValue: 0,
      startDate: today,
      endDate: threeMonthsLater,
      autoGenerateSessions: true,
      scheduleDays: ["SATURDAY", "TUESDAY"],
      scheduleSlots: [
        { dayOfWeek: "SATURDAY", startTime: "17:00", endTime: "18:30", room: "" },
        { dayOfWeek: "TUESDAY", startTime: "17:00", endTime: "18:30", room: "" },
      ],
      startTime: "17:00",
      endTime: "18:30",
      status: "OPEN",
    });
    setGroupModalOpen(true);
  };

  const handleStartEditGroup = (g: EducationGroup) => {
    const slots = g.scheduleSlots && g.scheduleSlots.length > 0
      ? g.scheduleSlots
      : (g.scheduleDays || ["SATURDAY"]).map((d) => ({
          dayOfWeek: d,
          startTime: g.startTime || "17:00",
          endTime: g.endTime || "18:30",
          room: g.room || "",
        }));
    setEditingGroup({
      ...g,
      startDate: g.startDate ? String(g.startDate).split("T")[0] : "",
      endDate: g.endDate ? String(g.endDate).split("T")[0] : "",
      autoGenerateSessions: false,
      scheduleSlots: slots,
    });
    setGroupModalOpen(true);
  };

  const handleGenerateSessions = async (g: EducationGroup) => {
    if (!g.startDate || !g.endDate) {
      toast.info(isEn ? "Please edit the group and set start/end dates first" : "يرجى تعديل المجموعة وتحديد تاريخ البداية والنهاية أولاً");
      handleStartEditGroup(g);
      return;
    }
    try {
      const res = await fetch(api(`groups/${g.id}/generate-sessions`), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          startDate: g.startDate,
          endDate: g.endDate,
          teacherId: g.teacherId,
          scheduleSlots: g.scheduleSlots,
          scheduleDays: g.scheduleDays,
          clearFutureScheduled: true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message || (isEn ? `Generated ${data.count} sessions successfully` : `تم توليد ${data.count} حصة بنجاح`));
        if (activeGroup?.id === g.id) {
          fetchGroupDetails(g.id);
        }
        fetchData();
      } else {
        toast.error(data.error || (isEn ? "Failed to generate sessions" : "فشل توليد الحصص"));
      }
    } catch {
      toast.error(isEn ? "Error generating sessions" : "حدث خطأ أثناء توليد الحصص");
    }
  };

  return {
    groupModalOpen,
    setGroupModalOpen,
    editingGroup,
    setEditingGroup,
    handlePickAvailabilitySlot,
    handleSaveGroup,
    handleDeleteGroup,
    handleStartNewGroup,
    handleStartEditGroup,
    handleGenerateSessions,
  };
}
