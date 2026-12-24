import React from "react";
import { FileSpreadsheet, FileText, Mic } from "lucide-react";
import type { UnifiedAttachment } from "./types";

export const AttachmentIcon: React.FC<{ type: UnifiedAttachment["type"] }> = ({ type }) => {
  const Icon = type === "audio" ? Mic : type === "excel" ? FileSpreadsheet : FileText;
  return <Icon className="size-4 shrink-0 text-petrol" />;
};
