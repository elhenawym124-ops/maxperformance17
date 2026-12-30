import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import "./education-forms.css";

export interface FormSheetProps {
  title: string;
  onClose: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
  isEn: boolean;
}

export const FormSheet: React.FC<FormSheetProps> = ({
  title,
  onClose,
  footer,
  children,
  isEn,
}) => {
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center bg-background/80 backdrop-blur-xs sm:items-center sm:p-4">
      <div
        data-edu-form=""
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        dir={isEn ? "ltr" : "rtl"}
        className="flex h-[100dvh] w-full flex-col bg-card text-foreground sm:h-auto sm:max-h-[90vh] sm:max-w-xl sm:overflow-hidden sm:rounded-xl sm:border sm:border-border/70 sm:shadow-xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-3 sm:px-5">
          <h2 id={titleId} className="truncate text-sm font-semibold text-foreground">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "إغلاق"}
            className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97] sm:min-h-8 sm:min-w-8"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {children}
        </div>

        <div className="shrink-0 border-t border-border/70 bg-card px-4 pt-3 pb-[calc(0.75rem+max(env(safe-area-inset-bottom,0px),var(--app-safe-bottom,0px)))] sm:px-5 sm:pb-3">
          {footer}
        </div>
      </div>
    </div>
  );
};
