import React, { useState } from "react";
import { toast } from "sonner";
import { api, getAuthHeaders } from "../education-management/api";
import type { EducationGroup, GroupDetails, GroupSessionItem } from "./types";

export function useGroupAttendance({
  activeGroup,
  groupDetails,
  fetchGroupDetails,
  isEn,
}: {
  activeGroup: EducationGroup | null;
  groupDetails: GroupDetails | null;
  fetchGroupDetails: (groupId: string) => Promise<void>;
  isEn: boolean;
}) {
  const [attendanceModalOpen, setAttendanceModalOpen] = useState(false);
  const [sessionTopic, setSessionTopic] = useState("");
  const [sessionHomework, setSessionHomework] = useState("");
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }>>({});
  const [notifyWhatsApp, setNotifyWhatsApp] = useState(true);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const handleOpenAttendanceForSession = (session: GroupSessionItem) => {
    const activeMembers = groupDetails?.members?.filter((m) => m.status === "ACTIVE") || [];
    if (!activeGroup || activeMembers.length === 0) {
      toast.info(isEn ? "No active students enrolled to record attendance" : "لا يوجد طلاب منتظمين في المجموعة لتسجيل الحضور");
      return;
    }
    const initialRecords: Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }> = {};
    activeMembers.forEach((m) => {
      initialRecords[m.studentId] = { status: "PRESENT", notes: "" };
    });
    setAttendanceRecords(initialRecords);
    setSelectedSessionId(session.id);
    if (session.sessionDate) {
      setSessionDate(session.sessionDate.split("T")[0]);
    }
    setSessionTopic(session.topic || "");
    setSessionHomework(session.homework || "");
    setAttendanceModalOpen(true);
  };

  const handleOpenAttendanceModal = () => {
    const activeMembers = groupDetails?.members?.filter((m) => m.status === "ACTIVE") || [];
    if (!activeGroup || activeMembers.length === 0) {
      toast.info(isEn ? "No active students enrolled to record attendance" : "لا يوجد طلاب منتظمين في المجموعة لتسجيل الحضور");
      return;
    }
    const initialRecords: Record<string, { status: "PRESENT" | "ABSENT" | "EXCUSED"; notes: string }> = {};
    groupDetails?.members
      ?.filter((m) => m.status === "ACTIVE")
      ?.forEach((m) => {
        initialRecords[m.studentId] = { status: "PRESENT", notes: "" };
      });
    setAttendanceRecords(initialRecords);
    setSelectedSessionId(null);
    setAttendanceModalOpen(true);
  };

  const handleSaveAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;

    const list = Object.entries(attendanceRecords).map(([studentId, val]) => ({
      studentId,
      status: val.status,
      notes: val.notes,
    }));

    try {
      const res = await fetch(api(`groups/${activeGroup.id}/sessions`), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          sessionId: selectedSessionId || undefined,
          sessionDate,
          teacherId: activeGroup.teacherId,
          topic: sessionTopic,
          homework: sessionHomework,
          attendanceList: list,
          notifyAbsentWhatsApp: notifyWhatsApp,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(isEn ? "Session and attendance logged successfully" : "تم توثيق المحاضرة وتسجيل الحضور وإشعار أولياء الأمور بنجاح");
        setAttendanceModalOpen(false);
        setSelectedSessionId(null);
        setSessionTopic("");
        setSessionHomework("");
        fetchGroupDetails(activeGroup.id);
      } else {
        toast.error(data.error || (isEn ? "Failed to save attendance" : "فشل حفظ الحضور"));
      }
    } catch (err) {
      toast.error(isEn ? "Error while saving attendance" : "حدث خطأ أثناء حفظ الحضور");
    }
  };

  return {
    attendanceModalOpen,
    setAttendanceModalOpen,
    sessionTopic,
    setSessionTopic,
    sessionHomework,
    setSessionHomework,
    sessionDate,
    setSessionDate,
    attendanceRecords,
    setAttendanceRecords,
    notifyWhatsApp,
    setNotifyWhatsApp,
    selectedSessionId,
    setSelectedSessionId,
    handleOpenAttendanceForSession,
    handleOpenAttendanceModal,
    handleSaveAttendance,
  };
}
