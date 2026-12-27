import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { api, getAuthHeaders } from "../education-management/api";
import type { EducationGroup, GroupDetails } from "./types";

export function useGroupEnroll({
  activeGroup,
  setActiveGroup,
  groupDetails,
  allStudents,
  fetchGroupDetails,
  fetchData,
  isEn,
}: {
  activeGroup: EducationGroup | null;
  setActiveGroup: React.Dispatch<React.SetStateAction<EducationGroup | null>>;
  groupDetails: GroupDetails | null;
  allStudents: any[];
  fetchGroupDetails: (groupId: string) => Promise<void>;
  fetchData: () => Promise<void>;
  isEn: boolean;
}) {
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [enrollStudentId, setEnrollStudentId] = useState("");
  const [enrollPaymentStatus, setEnrollPaymentStatus] = useState("PAID");
  const [enrollAmountPaid, setEnrollAmountPaid] = useState<number | string>("");

  const [enrollStudentFilter, setEnrollStudentFilter] = useState("");

  const eligibleStudents = useMemo(() => {
    const enrolledIds = new Set(groupDetails?.members?.map((m) => m.studentId) || []);
    return allStudents.filter((st) => {
      if (enrolledIds.has(st.id)) return false;
      if (!enrollStudentFilter.trim()) return true;
      const q = enrollStudentFilter.toLowerCase().trim();
      const name = `${st.firstName || ""} ${st.lastName || ""}`.toLowerCase();
      const code = (st.code || "").toLowerCase();
      const phone = st.phone || "";
      return name.includes(q) || code.includes(q) || phone.includes(q);
    });
  }, [allStudents, groupDetails?.members, enrollStudentFilter]);

  const handleEnrollStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !enrollStudentId) {
      toast.error(isEn ? "Please select a student" : "يرجى اختيار الطالب");
      return;
    }
    try {
      const res = await fetch(api(`groups/${activeGroup.id}/members`), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          studentId: enrollStudentId,
          paymentStatus: enrollPaymentStatus,
          amountPaid: enrollAmountPaid || (enrollPaymentStatus === "PAID" ? (activeGroup.feeAmount || 0) : 0),
        }),
      });
      let data = await res.json();

      if (!data.success && data.code === 'STUDENT_SCHEDULE_CONFLICT') {
        const conflicts = (data.conflicts || [])
          .map((c: any) => (c.groupName ? `${c.groupName} ${c.startTime || ""}-${c.endTime || ""}` : c.subjectName || "حصة خاصة"))
          .filter(Boolean)
          .slice(0, 5)
          .join("\n");
        const force = window.confirm(
          `${data.error || ""}${conflicts ? `\n${conflicts}` : ""}\n\n${isEn ? "Enroll anyway?" : "هل تريد تسجيل الطالب رغم التعارض؟"}`
        );
        if (force) {
          const retry = await fetch(api(`groups/${activeGroup.id}/members`), {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({
              studentId: enrollStudentId,
              paymentStatus: enrollPaymentStatus,
              amountPaid: enrollAmountPaid || (enrollPaymentStatus === "PAID" ? (activeGroup.feeAmount || 0) : 0),
              allowConflicts: true,
            }),
          });
          data = await retry.json();
        }
      }
      if (data.success) {
        toast.success(data.data?.message || (isEn ? "Student enrolled successfully" : "تم تسجيل الطالب بنجاح"));
        setEnrollModalOpen(false);
        setEnrollStudentId("");
        setEnrollAmountPaid("");
        setEnrollStudentFilter("");
        fetchGroupDetails(activeGroup.id);
        fetchData();
        setActiveGroup((prev) => prev ? {
          ...prev,
          activeMembers: data.data?.status === "ACTIVE" ? (prev.activeMembers || 0) + 1 : prev.activeMembers,
          waitingMembers: data.data?.status === "WAITING_LIST" ? (prev.waitingMembers || 0) + 1 : prev.waitingMembers,
          totalMembers: (prev.totalMembers || 0) + 1,
        } : null);
      } else {
        toast.error(data.error || (isEn ? "Failed to enroll student" : "فشل تسجيل الطالب"));
      }
    } catch (err: any) {
      toast.error(isEn ? "Error while enrolling" : "حدث خطأ أثناء التسجيل");
    }
  };

  return {
    enrollModalOpen,
    setEnrollModalOpen,
    enrollStudentId,
    setEnrollStudentId,
    enrollPaymentStatus,
    setEnrollPaymentStatus,
    enrollAmountPaid,
    setEnrollAmountPaid,
    enrollStudentFilter,
    setEnrollStudentFilter,
    eligibleStudents,
    handleEnrollStudent,
  };
}
