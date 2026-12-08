import React from "react";
import {
  ChatBubbleOvalLeftEllipsisIcon,
  ClipboardDocumentCheckIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

export type WhatsAppDrawerTab = "chat" | "templates" | "review" | "agent";

export interface WorkspaceWhatsAppModeTabsProps {
  activeTab: WhatsAppDrawerTab;
  setActiveTab: (tab: WhatsAppDrawerTab) => void;
  messagesCount: number;
  templatesCount: number;
  reviewsCount: number;
  isArabic: boolean;
}

const tabClass = (isActive: boolean): string =>
  `flex items-center gap-2 border-b-2 px-3 py-2 text-xs font-bold transition-all ${
    isActive
      ? "border-success text-success dark:text-success"
      : "border-transparent text-muted-foreground hover:text-foreground"
  }`;

export const WorkspaceWhatsAppModeTabs: React.FC<WorkspaceWhatsAppModeTabsProps> = ({
  activeTab,
  setActiveTab,
  messagesCount,
  templatesCount,
  reviewsCount,
  isArabic,
}) => {
  return (
    <div className="flex overflow-x-auto border-b border-border/50 bg-muted/10 px-4 scrollbar-none">
      <button
        type="button"
        onClick={() => setActiveTab("chat")}
        className={tabClass(activeTab === "chat")}
      >
        <ChatBubbleOvalLeftEllipsisIcon className="h-4 w-4" />
        <span className="whitespace-nowrap">{isArabic ? "المحادثة الحية" : "Live Chat"}</span>
        {messagesCount > 0 && (
          <span className="rounded-full bg-success/10 px-1.5 py-0.5 font-mono text-[10px] text-success dark:text-success font-bold tabular-nums">
            {messagesCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => setActiveTab("templates")}
        className={tabClass(activeTab === "templates")}
      >
        <SparklesIcon className="h-4 w-4" />
        <span className="whitespace-nowrap">{isArabic ? "قوالب التأكيد والرسائل" : "Templates"}</span>
        {templatesCount > 0 && (
          <span className="rounded-full bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary font-bold tabular-nums">
            {templatesCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => setActiveTab("review")}
        className={tabClass(activeTab === "review")}
      >
        <ClipboardDocumentCheckIcon className="h-4 w-4" />
        <span className="whitespace-nowrap">{isArabic ? "إعادة تقييم الأيجنت" : "Agent Review"}</span>
        {reviewsCount > 0 && (
          <span className="rounded-full bg-warning/10 px-1.5 py-0.5 font-mono text-[10px] text-warning font-bold tabular-nums">
            {reviewsCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => setActiveTab("agent")}
        className={tabClass(activeTab === "agent")}
      >
        <SparklesIcon className="h-4 w-4" />
        <span className="whitespace-nowrap">{isArabic ? "الأيجنت" : "Agent"}</span>
      </button>
    </div>
  );
};

export default WorkspaceWhatsAppModeTabs;
