import React from "react";
import { Trash2 } from "lucide-react";

interface Props {
  onConfirm: () => void;
  label: string;
}

/** حذف بتأكيد على خطوتين — بدون window.confirm. */
export const ConfirmDelete: React.FC<Props> = ({ onConfirm, label }) => {
  const [armed, setArmed] = React.useState(false);

  React.useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      className={`flex min-h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        armed ? "bg-destructive/10 text-destructive" : "text-muted-foreground hover:text-destructive"
      }`}
      aria-label={label}
    >
      <Trash2 className="size-3.5" />
      {armed ? "تأكيد الحذف" : ""}
    </button>
  );
};
