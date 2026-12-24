import React from "react";
import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/outline";

export const TurboTicketEmptyState: React.FC<{ title?: string }> = ({
  title = "اختر تذكرة لعرض المحادثة",
}) => (
  <main className="flex flex-1 flex-col items-center justify-center gap-3 bg-card p-8 text-center">
    <ChatBubbleLeftRightIcon className="size-10 text-muted-foreground" />
    <h3 className="text-sm font-semibold text-foreground">{title}</h3>
  </main>
);
