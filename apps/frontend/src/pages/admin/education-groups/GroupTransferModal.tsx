import React from "react";
import { useTranslation } from "react-i18next";
import { XCircle } from "lucide-react";
import type { EducationGroup, GroupMember } from "./types";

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

  return (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" dir={isEn ? "ltr" : "rtl"}>
          <div className="bg-card border border-border rounded-xl shadow-2xl p-6 w-full max-w-md mx-auto space-y-4 font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-base font-bold text-foreground">
                {t("education.groups.transferStudentTitle", isEn ? "Transfer Student" : "نقل الطالب")} ({transferStudent.studentName})
              </h3>
              <button
                type="button"
                onClick={() => setTransferModalOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTransferMember} className="space-y-4 text-xs">
              <p className="text-muted-foreground">
                {isEn
                  ? `Student will be transferred from current group (${activeGroup.name}) to the target group selected below along with enrollment record.`
                  : `سيتم نقل الطالب من المجموعة الحالية (${activeGroup.name}) إلى المجموعة المحددة أدناه مع نقل سجل اشتراكه.`}
              </p>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  {t("education.groups.selectTargetGroupLabel", isEn ? "Select Target Group *" : "اختر المجموعة البديلة *")}
                </label>
                <select
                  required
                  value={targetGroupId}
                  onChange={(e) => setTargetGroupId(e.target.value)}
                  className="w-full bg-background border border-input rounded-xl px-3 py-2 text-xs text-foreground focus:ring-1 focus:ring-primary"
                >
                  <option value="">{t("education.groups.selectGroupPrompt", isEn ? "Select Group..." : "اختر المجموعة...")}</option>
                  {groups
                    .filter((g) => g.id !== activeGroup.id)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} - ({g.subjectName}) - {isEn ? "Vacant:" : "شاغر:"} {g.capacity - (g.activeMembers || 0)}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted"
                >
                  {t("education.common.cancel", isEn ? "Cancel" : "إلغاء")}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary"
                >
                  {t("education.groups.confirmTransferBtn", isEn ? "Confirm Instant Transfer" : "تأكيد النقل الفوري")}
                </button>
              </div>
            </form>
          </div>
        </div>
  );
}
