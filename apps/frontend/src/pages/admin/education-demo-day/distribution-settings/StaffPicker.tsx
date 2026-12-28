import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { StaffMember } from "./types";
import { roleLabel } from "./labels";
import { CheckLine } from "./SettingsFields";

export function StaffPicker({
  staff,
  selectedIds,
  isEn,
  onChange,
  searchable = false,
  ariaLabel,
}: {
  staff: StaffMember[];
  selectedIds: string[];
  isEn: boolean;
  onChange: (next: string[]) => void;
  searchable?: boolean;
  ariaLabel?: string;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!searchable || !q) return staff;
    return staff.filter((member) =>
      `${member.name || ""} ${member.email || ""} ${member.role || ""} ${roleLabel(member.role, isEn)}`
        .toLowerCase()
        .includes(q)
    );
  }, [staff, query, searchable, isEn]);

  const toggle = (id: string) => {
    onChange(selectedIds.includes(id) ? selectedIds.filter((value) => value !== id) : [...selectedIds, id]);
  };

  return (
    <div className="flex flex-col gap-2" role="group" aria-label={ariaLabel || (isEn ? "Employees" : "الموظفون")}>
      {searchable ? (
        <div className="relative max-w-56">
          <Search
            className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isEn ? "Search employees" : "بحث في الموظفين"}
            aria-label={isEn ? "Search employees" : "بحث في الموظفين"}
            className="h-8 w-full rounded-lg border border-border/70 bg-card pe-2 ps-8 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>
      ) : null}
      {filtered.length === 0 ? (
        <span className="text-xs text-muted-foreground">{isEn ? "No employees" : "لا يوجد موظفون"}</span>
      ) : (
        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
          {filtered.map((member) => (
            <CheckLine
              key={member.id}
              checked={selectedIds.includes(member.id)}
              onChange={() => toggle(member.id)}
            >
              {member.name}
            </CheckLine>
          ))}
        </div>
      )}
    </div>
  );
}
