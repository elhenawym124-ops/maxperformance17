import React, { useState } from "react";
import { cn } from "@/lib/cn";

const carriesFiles = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

/** An area files can be dropped on. It says so only while files are held over it. */
export const FileDrop: React.FC<{ onFiles: (files: File[]) => void; className?: string; children: React.ReactNode }> = ({
  onFiles,
  className,
  children,
}) => {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn("relative", className)}
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setOver(false);
        onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      {children}
      {over && (
        <div className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-petrol bg-petrol-tint/90 text-[15px] font-medium text-petrol">
          أفلت الملفات هنا
        </div>
      )}
    </div>
  );
};
