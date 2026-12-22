import React from "react";
import { Briefcase, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UnifiedChatMode } from "./types";

const MODES = [
  { key: "manager", label: "مدير", icon: Briefcase },
  { key: "customer_preview", label: "معاينة كعميل", icon: UserRound },
] as const;

interface ChatModeSwitchProps {
  mode: UnifiedChatMode;
  onChange: (mode: UnifiedChatMode) => void;
}

export const ChatModeSwitch: React.FC<ChatModeSwitchProps> = ({ mode, onChange }) => (
  <div role="group" aria-label="وضع المحادثة" className="inline-flex shrink-0 items-center gap-0.5">
    {MODES.map(({ key, label, icon: Icon }) => (
      <button
        key={key}
        type="button"
        aria-pressed={mode === key}
        onClick={() => onChange(key)}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
          mode === key ? "bg-card text-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className="size-3" />
        <span>{label}</span>
      </button>
    ))}
  </div>
);
