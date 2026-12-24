import React from "react";

interface TurboListRowProps {
  isSelected: boolean;
  unread: number;
  onSelect: () => void;
  time: string;
  heading: React.ReactNode;
  children: React.ReactNode;
}

/** هيكل صف القائمة المشترك بين التذاكر ومحادثات الشحنات */
export const TurboListRow: React.FC<TurboListRowProps> = ({
  isSelected,
  unread,
  onSelect,
  time,
  heading,
  children,
}) => (
  <div
    role="button"
    tabIndex={0}
    aria-current={isSelected || undefined}
    onClick={onSelect}
    onKeyDown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect();
      }
    }}
    className={`relative cursor-pointer px-3 py-3 text-start transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
      isSelected ? "bg-primary/[0.08]" : "hover:bg-muted/50"
    }`}
  >
    {isSelected && <span className="absolute inset-y-0 start-0 w-[3px] bg-primary" />}
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">{heading}</div>
      <span
        className={`shrink-0 text-[11px] tabular-nums ${
          unread > 0 ? "font-semibold text-primary" : "text-muted-foreground"
        }`}
      >
        {time}
      </span>
    </div>
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
      {unread > 0 && (
        <span
          title={`${unread} رسائل غير مقروءة`}
          className="min-w-5 shrink-0 rounded-full bg-primary px-1.5 text-center text-[11px] font-semibold leading-5 text-primary-foreground tabular-nums"
        >
          {unread}
        </span>
      )}
    </div>
  </div>
);
