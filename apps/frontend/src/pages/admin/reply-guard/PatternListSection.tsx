import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";

export interface PatternRow {
  value: string;
  error: string | null;
}

interface PatternListSectionProps {
  title: string;
  placeholder: string;
  rows: PatternRow[];
  onEdit: (index: number, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}

export function PatternListSection({ title, placeholder, rows, onEdit, onAdd, onRemove }: PatternListSectionProps) {
  return (
    <section className="space-y-3 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{rows.length}</span>
        </div>
        <Button type="button" size="xs" variant="ghost" onClick={onAdd} className="text-muted-foreground hover:text-primary">
          <Plus className="size-3.5" />
          إضافة
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-[11px] text-muted-foreground">فارغ = القيم الافتراضية المدمجة</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div key={index} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  value={row.value}
                  onChange={(event) => onEdit(index, event.target.value)}
                  placeholder={placeholder}
                  dir="ltr"
                  aria-invalid={Boolean(row.error)}
                  className="h-8 rounded-lg border-border/70 bg-background px-2.5 text-xs"
                />
                {row.error && <p className="mt-1 text-[11px] text-destructive">{row.error}</p>}
              </div>
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => onRemove(index)} aria-label="حذف الصف" className="text-muted-foreground hover:text-destructive">
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
