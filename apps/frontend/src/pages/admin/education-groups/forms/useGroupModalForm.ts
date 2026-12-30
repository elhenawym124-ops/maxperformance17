import { useEffect, useRef, useState } from "react";
import type React from "react";
import type { BranchWithClassrooms, EducationGroup } from "../types";

export interface GroupFieldErrors {
  name?: string;
  subjectId?: string;
  capacity?: string;
  endDate?: string;
}

export interface UseGroupModalFormArgs {
  editingGroup: Partial<EducationGroup>;
  setEditingGroup: React.Dispatch<React.SetStateAction<Partial<EducationGroup> | null>>;
  enableSubjects: boolean;
  branches: BranchWithClassrooms[];
  handleSaveGroup: (e: React.FormEvent) => Promise<void>;
  isEn: boolean;
}

export function useGroupModalForm({
  editingGroup,
  setEditingGroup,
  enableSubjects,
  branches,
  handleSaveGroup,
  isEn,
}: UseGroupModalFormArgs) {
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errors, setErrors] = useState<GroupFieldErrors>({});
  const [capacityText, setCapacityText] = useState(() =>
    editingGroup.capacity != null && Number.isFinite(editingGroup.capacity)
      ? String(editingGroup.capacity)
      : ""
  );

  useEffect(() => {
    const cap = editingGroup.capacity;
    if (cap != null && Number.isFinite(cap) && String(cap) !== capacityText) {
      if (capacityText === "" || Number(capacityText) !== cap) {
        setCapacityText(String(cap));
      }
    }
  }, [editingGroup.capacity]);

  const activeBranch = branches.find((b) => b.id === editingGroup.branchId);
  const branchClassrooms = (activeBranch?.classrooms || []).filter((c) => c.isActive !== false);
  const showClassroom = Boolean(editingGroup.branchId) && branchClassrooms.length > 0;
  const startDateVal = editingGroup.startDate ? String(editingGroup.startDate).split("T")[0] : "";
  const endDateVal = editingGroup.endDate ? String(editingGroup.endDate).split("T")[0] : "";
  const slotsCount = editingGroup.scheduleSlots?.length || 2;

  const validate = (): keyof GroupFieldErrors | null => {
    const next: GroupFieldErrors = {};
    if (!editingGroup.name?.trim()) {
      next.name = isEn ? "Group name is required" : "اسم المجموعة مطلوب";
      setErrors(next);
      return "name";
    }
    if (enableSubjects && !editingGroup.subjectId) {
      next.subjectId = isEn ? "Subject is required" : "اختيار المادة مطلوب";
      setErrors(next);
      return "subjectId";
    }
    const parsedCap = Number.parseInt(capacityText, 10);
    if (!capacityText.trim() || !Number.isFinite(parsedCap) || parsedCap < 1) {
      next.capacity = isEn
        ? "Capacity must be at least 1"
        : "الطاقة الاستيعابية يجب أن تكون 1 على الأقل";
      setErrors(next);
      return "capacity";
    }
    if (startDateVal && endDateVal && endDateVal < startDateVal) {
      next.endDate = isEn
        ? "End date cannot be before start date"
        : "تاريخ النهاية لا يمكن أن يكون قبل تاريخ البداية";
      setErrors(next);
      return "endDate";
    }
    setErrors({});
    return null;
  };

  const submit = async (): Promise<keyof GroupFieldErrors | null> => {
    if (savingRef.current) return null;
    const invalid = validate();
    if (invalid) return invalid;

    savingRef.current = true;
    setSaving(true);
    try {
      await handleSaveGroup({ preventDefault: () => {} } as React.FormEvent);
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleCapacityChange = (raw: string) => {
    setCapacityText(raw);
    const parsed = Number.parseInt(raw, 10);
    setEditingGroup({
      ...editingGroup,
      capacity: raw.trim() !== "" && Number.isFinite(parsed) ? parsed : undefined,
    });
    if (errors.capacity) setErrors((p) => ({ ...p, capacity: undefined }));
  };

  const handleBranchChange = (nextBranchId: string) => {
    const prevRoom = (branches.find((b) => b.id === editingGroup.branchId)?.classrooms || []).find(
      (c) => c.id === editingGroup.classroomId
    );
    const shouldClearRoom = Boolean(
      editingGroup.classroomId && (!prevRoom || editingGroup.room === prevRoom.name)
    );
    setEditingGroup({
      ...editingGroup,
      branchId: nextBranchId || null,
      classroomId: null,
      ...(shouldClearRoom
        ? {
            room: "",
            scheduleSlots: (editingGroup.scheduleSlots || []).map((s) =>
              !prevRoom || s.room === prevRoom.name ? { ...s, room: "" } : s
            ),
          }
        : {}),
    });
  };

  const handleClassroomChange = (nextRoomId: string) => {
    const roomId = nextRoomId || null;
    const prevRoom = branchClassrooms.find((c) => c.id === editingGroup.classroomId);
    const nextRoom = branchClassrooms.find((c) => c.id === roomId);
    const nextRoomName = nextRoom
      ? nextRoom.name
      : editingGroup.room === prevRoom?.name
      ? ""
      : editingGroup.room || "";

    const nextCapacity =
      nextRoom && nextRoom.capacity
        ? Math.min(editingGroup.capacity || nextRoom.capacity, nextRoom.capacity)
        : editingGroup.capacity;

    setEditingGroup({
      ...editingGroup,
      classroomId: roomId,
      room: nextRoomName,
      capacity: nextCapacity,
      scheduleSlots: (editingGroup.scheduleSlots || []).map((s) => ({
        ...s,
        room: nextRoom ? nextRoom.name : s.room === prevRoom?.name ? "" : s.room,
      })),
    });
  };

  return {
    saving,
    errors,
    setErrors,
    capacityText,
    branchClassrooms,
    showClassroom,
    startDateVal,
    endDateVal,
    slotsCount,
    submit,
    handleCapacityChange,
    handleBranchChange,
    handleClassroomChange,
  };
}
