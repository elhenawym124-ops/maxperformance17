import React from "react";

export interface FieldHintProps {
  text: string;
}

export const FieldHint: React.FC<FieldHintProps> = ({ text }) => {
  return (
    <span
      role="note"
      aria-label={text}
      title={text}
      tabIndex={0}
      className="inline-flex size-3.5 shrink-0 cursor-help items-center justify-center rounded-full bg-muted align-middle text-[9px] font-bold leading-none text-muted-foreground dark:bg-slate-700 dark:text-muted-foreground"
    >
      i
    </span>
  );
};

export default FieldHint;
