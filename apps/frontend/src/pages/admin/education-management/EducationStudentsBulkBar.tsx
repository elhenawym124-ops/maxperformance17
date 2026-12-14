import React from "react";
import { FolderPlus, UserCheck, UserX } from "lucide-react";

interface EducationStudentsBulkBarProps {
  selectedCount: number;
  groups: Array<{ id: string; name: string }>;
  selectedGroupId: string;
  onGroupChange: (groupId: string) => void;
  loading: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  onAddToGroup: () => void;
  onClear: () => void;
  isEn: boolean;
}

export const EducationStudentsBulkBar: React.FC<EducationStudentsBulkBarProps> = ({
  selectedCount,
  groups,
  selectedGroupId,
  onGroupChange,
  loading,
  onActivate,
  onDeactivate,
  onAddToGroup,
  onClear,
  isEn,
}) => {
  if (selectedCount === 0) return null;

  return (
    <div
      className="sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-primary/30 bg-card p-3 shadow-lg animate-in fade-in md:bottom-3"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div className="flex items-center gap-2">
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {selectedCount}
        </span>
        <span className="text-xs font-semibold text-foreground">
          {isEn ? `${selectedCount} selected` : `تم تحديد ${selectedCount}`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={onActivate}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          <UserCheck className="h-3.5 w-3.5 text-success" />
          <span>{isEn ? "Activate" : "تنشيط"}</span>
        </button>

        <button
          type="button"
          disabled={loading}
          onClick={onDeactivate}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          <UserX className="h-3.5 w-3.5 text-destructive" />
          <span>{isEn ? "Deactivate" : "إيقاف"}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <select
            value={selectedGroupId}
            onChange={(e) => onGroupChange(e.target.value)}
            className="max-w-[150px] rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            aria-label={isEn ? "Select Group" : "اختر المجموعة"}
          >
            <option value="">{isEn ? "Select group..." : "اختر المجموعة..."}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={loading || !selectedGroupId}
            onClick={onAddToGroup}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>{isEn ? "Add to Group" : "إضافة لمجموعة"}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClear}
          className="px-1 text-xs text-muted-foreground underline hover:text-foreground"
        >
          {isEn ? "Deselect" : "إلغاء التحديد"}
        </button>
      </div>
    </div>
  );
};
