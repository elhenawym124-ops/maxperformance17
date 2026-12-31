import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eye, MoreHorizontal, Pencil, Trash2, UserCheck, UserX } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EducationStudent } from "./types";

interface EducationStudentActionsProps {
  student: EducationStudent;
  isEn: boolean;
  size?: "sm" | "md";
  onEdit: (student: EducationStudent) => void;
  onToggleStatus: (id: string, current: boolean) => Promise<void>;
  onDelete: (id: string) => void;
}

export const EducationStudentActions: React.FC<EducationStudentActionsProps> = ({
  student,
  isEn,
  size = "sm",
  onEdit,
  onToggleStatus,
  onDelete,
}) => {
  const { t } = useTranslation();
  const buttonClass =
    size === "md"
      ? "inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
      : "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]";
  const viewLabel = t("education.actions.view", isEn ? "View Profile" : "عرض ملف الطالب");
  const editLabel = t("education.actions.edit", isEn ? "Edit" : "تعديل");

  return (
    <div className="flex items-center justify-end gap-0.5">
      <Link
        to={`/admin/education/student/${student.id}`}
        className={buttonClass}
        title={viewLabel}
        aria-label={viewLabel}
      >
        <Eye className="h-4 w-4" />
      </Link>

      <button
        type="button"
        onClick={() => onEdit(student)}
        className={buttonClass}
        title={editLabel}
        aria-label={editLabel}
      >
        <Pencil className="h-4 w-4" />
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={buttonClass}
            title={isEn ? "More actions" : "إجراءات أخرى"}
            aria-label={isEn ? "More actions" : "إجراءات أخرى"}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44" dir={isEn ? "ltr" : "rtl"}>
          <DropdownMenuItem
            onClick={() => onToggleStatus(student.id, student.isActive)}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium"
          >
            {student.isActive ? (
              <>
                <UserX className="h-3.5 w-3.5 text-destructive" />
                <span>{t("education.actions.deactivate", isEn ? "Deactivate" : "تعطيل")}</span>
              </>
            ) : (
              <>
                <UserCheck className="h-3.5 w-3.5 text-success" />
                <span>{t("education.actions.activate", isEn ? "Activate" : "تفعيل")}</span>
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => onDelete(student.id)}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t("education.actions.delete", isEn ? "Delete" : "حذف")}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
