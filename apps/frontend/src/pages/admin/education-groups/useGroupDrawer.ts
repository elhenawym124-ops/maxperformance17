import { useMemo, useState } from "react";
import { toast } from "sonner";
import { api, getAuthHeaders } from "../education-management/api";
import type { EducationGroup, GroupDetails, GroupMember } from "./types";

export function useGroupDrawer({ fetchData, isEn }: { fetchData: () => Promise<void>; isEn: boolean }) {
  const [collectingMemberId, setCollectingMemberId] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<EducationGroup | null>(null);
  const [groupDetails, setGroupDetails] = useState<GroupDetails | null>(null);
  const [drawerTab, setDrawerTab] = useState<"members" | "attendance" | "financials">("members");
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferStudent, setTransferStudent] = useState<GroupMember | null>(null);
  const [targetGroupId, setTargetGroupId] = useState("");
  const [financialsData, setFinancialsData] = useState<any | null>(null);
  const [financialsError, setFinancialsError] = useState<string | null>(null);
  const [financialsLoadingId, setFinancialsLoadingId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");

  const filteredMembers = useMemo(() => {
    if (!groupDetails?.members) return [];
    if (!memberSearch.trim()) return groupDetails.members;
    const q = memberSearch.toLowerCase().trim();
    return groupDetails.members.filter((m) =>
      m.studentName?.toLowerCase().includes(q) ||
      m.studentCode?.toLowerCase().includes(q) ||
      m.studentPhone?.includes(q) ||
      m.guardianName?.toLowerCase().includes(q)
    );
  }, [groupDetails?.members, memberSearch]);

  const fetchGroupDetails = async (groupId: string) => {
    try {
      const res = await fetch(api(`groups/${groupId}`), { headers: getAuthHeaders() });
      const json = await res.json();
      if (json.success && json.data) {
        setGroupDetails({
          members: json.data.members || [],
          sessions: json.data.sessions || [],
        });
        fetchGroupFinancials(groupId);
      }
    } catch (err) {
      console.error("Failed to load group details:", err);
    }
  };

  const fetchGroupFinancials = async (groupId: string) => {
    setFinancialsError(null);
    setFinancialsLoadingId(groupId);
    try {
      const res = await fetch(api(`groups/${groupId}/financials`), { headers: getAuthHeaders() });
      const json = await res.json();
      if (json.success && json.data) {
        setFinancialsData(json.data);
      } else {
        setFinancialsError(json.message || (isEn ? "Failed to load settlement data" : "تعذر جلب بيانات التسوية"));
      }
    } catch (err: any) {
      console.error("Failed to fetch group financials:", err);
      setFinancialsError(err?.message || (isEn ? "Failed to load settlement data" : "تعذر جلب بيانات التسوية"));
    } finally {
      setFinancialsLoadingId(null);
    }
  };

  const handleOpenGroupDetails = (group: EducationGroup, tab: "members" | "attendance" | "financials" = "members") => {
    setActiveGroup(group);
    setDrawerTab(tab);
    fetchGroupDetails(group.id);
  };

  const handleCollectMemberFee = async (member: { id: string; studentId: string; studentName?: string }) => {
    if (!activeGroup) return;
    const amount = Number(activeGroup.feeAmount || 0);
    if (!amount || amount <= 0) {
      toast.error(isEn ? "Set the monthly fee for the group first" : "حدّد قيمة الاشتراك الشهري للمجموعة أولاً");
      return;
    }
    try {
      setCollectingMemberId(member.id);
      const res = await fetch(api("finance/payments"), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ groupMemberId: member.id, amount, method: "CASH" }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(
          isEn
            ? `Collected ${amount} EGP and renewed the month`
            : `تم تحصيل ${amount} ج.م وتجديد الشهر`
        );
        fetchGroupDetails(activeGroup.id);
        fetchData();
      } else {
        toast.error(data.error || (isEn ? "Could not collect the fee" : "تعذّر تحصيل الرسوم"));
      }
    } catch (err: any) {
      toast.error(err?.message || (isEn ? "Error while collecting" : "حدث خطأ أثناء التحصيل"));
    } finally {
      setCollectingMemberId(null);
    }
  };

  const handleTransferMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !transferStudent || !targetGroupId) {
      toast.error(isEn ? "Please select the target group" : "يرجى اختيار المجموعة المستهدفة");
      return;
    }
    try {
      const res = await fetch(api(`groups/${activeGroup.id}/transfer-member`), {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          studentId: transferStudent.studentId,
          targetGroupId,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(isEn ? "Student transferred successfully" : "تم نقل الطالب للمجموعة الجديدة بنجاح");
        setTransferModalOpen(false);
        setTransferStudent(null);
        setTargetGroupId("");
        fetchGroupDetails(activeGroup.id);
        fetchData();
        setActiveGroup((prev) => prev ? {
          ...prev,
          activeMembers: Math.max(0, (prev.activeMembers || 1) - 1),
          totalMembers: Math.max(0, (prev.totalMembers || 1) - 1),
        } : null);
      } else {
        toast.error(data.error || (isEn ? "Failed to transfer student" : "فشل نقل الطالب"));
      }
    } catch (err) {
      toast.error(isEn ? "Error while transferring student" : "حدث خطأ أثناء نقل الطالب");
    }
  };

  // إيصال PDF مجمّع لكل دفعات المجموعة في الشهر الحالي
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const handleDownloadGroupReceipt = async (groupId: string) => {
    try {
      setDownloadingReceipt(true);
      const res = await fetch(api(`groups/${groupId}/receipt-batch`), { headers: getAuthHeaders() });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || (isEn ? "Could not generate receipt" : "تعذّر إنشاء الإيصال"));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      // تنزيل مباشر بدون الاعتماد على النوافذ المنبثقة (بتتحجب بعد await)
      const link = document.createElement("a");
      link.href = url;
      link.download = `group-receipt-${groupId}-${new Date().toISOString().slice(0, 7)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err: any) {
      toast.error(err?.message || (isEn ? "Error while generating receipt" : "حدث خطأ أثناء إنشاء الإيصال"));
    } finally {
      setDownloadingReceipt(false);
    }
  };

  // تذكير أولياء الأمور بالمستحق (منع تكرار 3 أيام على السيرفر)
  const [remindingDue, setRemindingDue] = useState(false);
  const handleRemindDue = async () => {
    if (!activeGroup) return;
    try {
      setRemindingDue(true);
      const res = await fetch(api(`groups/${activeGroup.id}/remind-due`), { method: "POST", headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success) {
        const sentCount = Number(data.data?.sent || 0);
        if (sentCount > 0) {
          toast.success(isEn ? `Reminder sent to ${sentCount} guardian(s)` : `تم إرسال تذكير لـ ${sentCount} ولي أمر`);
        } else {
          toast.message(
            isEn
              ? (data.message || "No reminder was sent")
              : (data.message || "لم يتم إرسال أي تذكير")
          );
        }
        const failures = data.data?.failures || [];
        if (failures.length) {
          toast.error(
            isEn
              ? `${failures.length} reminder(s) failed - ${failures[0].reason}`
              : `${failures.length} تذكير فشل - ${failures[0].reason}`
          );
        }
        const noPhone = Number(data.data?.skippedNoPhone || 0);
        if (noPhone > 0) {
          toast.message(isEn ? `${noPhone} student(s) have no guardian phone` : `${noPhone} طالب بدون رقم ولي أمر`);
        }
      } else {
        toast.error(data.error || (isEn ? "Could not send reminders" : "تعذّر إرسال التذكيرات"));
      }
    } catch (err: any) {
      toast.error(err?.message || (isEn ? "Error while sending" : "حدث خطأ أثناء الإرسال"));
    } finally {
      setRemindingDue(false);
    }
  };

  // تحصيل جماعي: كل الأعضاء المستحقين (غير مسدد أو انتهت دورتهم) بضغطة واحدة
  const [collectingAllDue, setCollectingAllDue] = useState(false);
  const dueMembersCount =
    activeGroup?.feeType === "MONTHLY"
      ? (groupDetails?.members || []).filter(
          (m) =>
            m.status === "ACTIVE" &&
            (m.nextRenewalDate
              ? new Date(m.nextRenewalDate) <= new Date()
              : m.paymentStatus !== "PAID")
        ).length
      : 0;

  const handleCollectAllDue = async () => {
    if (!activeGroup) return;
    const confirmMsg = isEn
      ? `Collect the monthly fee for ${dueMembersCount} due student(s)?`
      : `تحصيل رسوم الشهر لـ ${dueMembersCount} طالب مستحق؟`;
    if (!window.confirm(confirmMsg)) return;
    try {
      setCollectingAllDue(true);
      const res = await fetch(api(`groups/${activeGroup.id}/collect-due`), {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        const amount = Number(data.data?.amount || 0);
        toast.success(
          isEn
            ? `Collected ${data.data?.collected || 0} payment(s) - ${amount.toLocaleString()} EGP`
            : `تم تحصيل ${data.data?.collected || 0} دفعة - ${amount.toLocaleString()} ج.م`
        );
        if (data.data?.failed?.length) {
          toast.error(
            isEn ? `${data.data.failed.length} payment(s) failed` : `${data.data.failed.length} دفعة فشلت`
          );
        }
        fetchGroupDetails(activeGroup.id);
        fetchData();
      } else {
        toast.error(data.error || (isEn ? "Could not collect" : "تعذّر التحصيل"));
      }
    } catch (err: any) {
      toast.error(err?.message || (isEn ? "Error while collecting" : "حدث خطأ أثناء التحصيل"));
    } finally {
      setCollectingAllDue(false);
    }
  };

  const handleRemoveMember = async (studentId: string, studentName: string) => {    if (!activeGroup) return;
    const confirmMsg = isEn
      ? `Are you sure you want to remove "${studentName}" from the group?`
      : `هل أنت متأكد من إزالة الطالب "${studentName}" من المجموعة؟`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await fetch(api(`groups/${activeGroup.id}/members/${studentId}`), {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(isEn ? "Student removed from group" : "تم إزالة الطالب من المجموعة");
        fetchGroupDetails(activeGroup.id);
        fetchData();
        setActiveGroup((prev) => prev ? {
          ...prev,
          activeMembers: Math.max(0, (prev.activeMembers || 1) - 1),
          totalMembers: Math.max(0, (prev.totalMembers || 1) - 1),
        } : null);
      } else {
        toast.error(data.error || (isEn ? "Failed to remove student" : "فشل إزالة الطالب"));
      }
    } catch (err) {
      toast.error(isEn ? "Error while removing student" : "حدث خطأ أثناء العملية");
    }
  };

  return {
    activeGroup,
    setActiveGroup,
    groupDetails,
    drawerTab,
    setDrawerTab,
    handleOpenGroupDetails,
    fetchGroupDetails,
    fetchGroupFinancials,
    financialsData,
    financialsError,
    financialsLoadingId,
    memberSearch,
    setMemberSearch,
    filteredMembers,
    collectingMemberId,
    handleCollectMemberFee,
    downloadingReceipt,
    handleDownloadGroupReceipt,
    remindingDue,
    handleRemindDue,
    collectingAllDue,
    dueMembersCount,
    handleCollectAllDue,
    handleRemoveMember,
    transferModalOpen,
    setTransferModalOpen,
    transferStudent,
    setTransferStudent,
    targetGroupId,
    setTargetGroupId,
    handleTransferMember,
  };
}
