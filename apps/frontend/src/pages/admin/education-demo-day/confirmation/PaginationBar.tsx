import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationBarProps {
  total: number;
  page: number;
  limit: number;
  isEn: boolean;
  onPageChange: (page: number) => void;
}

export function PaginationBar({ total, page, limit, isEn, onPageChange }: PaginationBarProps) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)));
  const current = Math.min(Math.max(1, page), pages);

  return (
    <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
      <span className="text-xs text-muted-foreground">
        {isEn ? "Total " : "الإجمالي "}
        <b className="font-mono tabular-nums text-foreground">{total}</b>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={isEn ? "Previous page" : "الصفحة السابقة"}
          disabled={current <= 1}
          onClick={() => onPageChange(current - 1)}
          className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isEn ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
        </button>
        <span className="text-xs text-muted-foreground">
          <span className="font-mono tabular-nums text-foreground">{current}</span>
          <span aria-hidden="true"> / </span>
          <span className="font-mono tabular-nums text-foreground">{pages}</span>
        </span>
        <button
          type="button"
          aria-label={isEn ? "Next page" : "الصفحة التالية"}
          disabled={current >= pages}
          onClick={() => onPageChange(current + 1)}
          className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isEn ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
        </button>
      </div>
    </div>
  );
}
