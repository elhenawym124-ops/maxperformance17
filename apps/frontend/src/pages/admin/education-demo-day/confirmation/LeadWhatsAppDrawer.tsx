import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Inbox,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "../../../../components/ui/sheet";
import type { QueueItem } from "./types";
import { useLeadWhatsAppDrawer } from "./useLeadWhatsAppDrawer";

interface LeadWhatsAppDrawerProps {
  lead: QueueItem | null;
  open: boolean;
  isEn: boolean;
  onClose: () => void;
  onMessageSent?: (lead: QueueItem) => void;
}

export function LeadWhatsAppDrawer({
  lead,
  open,
  isEn,
  onClose,
  onMessageSent,
}: LeadWhatsAppDrawerProps) {
  const navigate = useNavigate();
  const ctrl = useLeadWhatsAppDrawer({ lead, open, isEn, onMessageSent });

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen) onClose();
      }}
    >
      <SheetContent
        side="right"
        dir={isEn ? "ltr" : "rtl"}
        className="flex w-[95vw] flex-col gap-0 border-border/70 bg-card p-0 text-foreground sm:max-w-lg"
      >
        <SheetHeader className="border-b border-border/70 p-4 pb-3 text-start">
          <div className={`flex items-start justify-between gap-2 ${isEn ? "pe-8" : "ps-8"}`}>
            <div className="min-w-0 space-y-0.5">
              <SheetTitle className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <MessageSquare className="size-4 shrink-0 text-success" aria-hidden="true" />
                <span className="truncate">{lead?.studentName || ""}</span>
              </SheetTitle>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                {lead?.guardianName ? <span className="truncate">{lead.guardianName}</span> : null}
                {lead?.phone ? (
                  <span dir="ltr" className="font-mono tabular-nums text-foreground">
                    {lead.phone}
                  </span>
                ) : null}
                {lead?.demoDayTitle ? (
                  <span className="truncate text-primary">{lead.demoDayTitle}</span>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {lead?.conversationId ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/whatsapp?conversationId=${encodeURIComponent(lead.conversationId!)}`);
                  }}
                  title={isEn ? "Open full inbox" : "فتح في صندوق الوارد"}
                  aria-label={isEn ? "Open full inbox" : "فتح في صندوق الوارد"}
                  className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
                >
                  <Inbox className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
              {ctrl.externalWaUrl ? (
                <a
                  href={ctrl.externalWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={isEn ? "Open in WhatsApp Web" : "فتح في واتساب ويب"}
                  aria-label={isEn ? "Open in WhatsApp Web" : "فتح في واتساب ويب"}
                  className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>

          {ctrl.sessions.length > 1 ? (
            <div className="mt-2 flex items-center gap-2">
              <label className="text-[11px] font-medium text-muted-foreground">
                {isEn ? "Line:" : "الرقم:"}
              </label>
              <select
                value={ctrl.activeSession?.id || ""}
                onChange={(e) => ctrl.handleSelectSession(e.target.value)}
                className="h-7 flex-1 rounded-lg border border-border/70 bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {ctrl.sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.metaDisplayPhoneNumber || s.phoneNumber || s.name || s.id}
                  </option>
                ))}
              </select>
            </div>
          ) : ctrl.activeSession ? (
            <div className="mt-1 text-[11px] text-muted-foreground">
              {isEn ? "Connected line: " : "الخط المتصل: "}
              <span dir="ltr" className="font-mono tabular-nums text-foreground">
                {ctrl.sessionDisplay}
              </span>
            </div>
          ) : null}
        </SheetHeader>

        {/* Mode Tabs */}
        <div
          role="tablist"
          className="flex items-center gap-4 border-b border-border/70 px-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={ctrl.activeTab === "chat"}
            onClick={() => ctrl.setActiveTab("chat")}
            className={`-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
              ctrl.activeTab === "chat"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            <span>{isEn ? "Conversation" : "المحادثة"}</span>
            {ctrl.messages.length > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {ctrl.messages.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={ctrl.activeTab === "templates"}
            onClick={() => ctrl.setActiveTab("templates")}
            className={`-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 text-xs font-semibold transition-colors ${
              ctrl.activeTab === "templates"
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileText className="size-3.5" aria-hidden="true" />
            <span>{isEn ? "Templates" : "القوالب"}</span>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {ctrl.quickTemplates.length + ctrl.templates.length}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/10">
          {ctrl.activeTab === "chat" ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2.5">
                {ctrl.loadingMessages ? (
                  <div className="flex h-full items-center justify-center py-12">
                    <RefreshCw className="size-5 animate-spin text-success" />
                  </div>
                ) : ctrl.messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                    <div className="mb-2.5 grid size-11 place-items-center rounded-xl border border-success/25 bg-success/10 text-success">
                      <MessageSquare className="size-5" aria-hidden="true" />
                    </div>
                    <p className="text-xs font-semibold text-foreground">
                      {isEn ? "No prior WhatsApp messages" : "لا توجد محادثة سابقة مع هذا الرقم"}
                    </p>
                    <button
                      type="button"
                      onClick={() => ctrl.setActiveTab("templates")}
                      className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-success/30 bg-success/10 px-3 text-xs font-semibold text-success transition-colors hover:bg-success/20 active:scale-[0.97]"
                    >
                      <FileText className="size-3.5" aria-hidden="true" />
                      <span>{isEn ? "Browse templates" : "اختيار قالب جاهز"}</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {ctrl.messages.map((msg) => {
                      const timeLabel = msg.createdAt
                        ? new Date(msg.createdAt).toLocaleTimeString(isEn ? "en-GB" : "ar-EG", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "";
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${msg.fromMe ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                              msg.fromMe
                                ? "rounded-ee-xs bg-success text-white"
                                : "rounded-es-xs border border-border/70 bg-card text-foreground"
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words select-text">{msg.content}</p>
                            {timeLabel ? (
                              <div
                                className={`mt-1 flex items-center justify-end gap-1 font-mono text-[10px] tabular-nums ${
                                  msg.fromMe ? "text-white/85" : "text-muted-foreground"
                                }`}
                              >
                                <span dir="ltr">{timeLabel}</span>
                                {msg.fromMe ? <CheckCircle2 className="size-3" aria-hidden="true" /> : null}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={ctrl.messagesEndRef} />
                  </>
                )}
              </div>

              {/* Composer */}
              <div className="border-t border-border/70 bg-card p-3">
                {ctrl.activeTemplate ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {ctrl.activeTemplate.name}
                      </span>
                      <button
                        type="button"
                        onClick={ctrl.handleCancelTemplate}
                        aria-label={isEn ? "Cancel template" : "إلغاء القالب"}
                        className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {ctrl.templateVarIndexes.length > 0 ? (
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {ctrl.templateVarIndexes.map((idx) => (
                          <input
                            key={idx}
                            type="text"
                            value={ctrl.templateVars[idx] || ""}
                            onChange={(e) =>
                              ctrl.setTemplateVars((prev) => ({ ...prev, [idx]: e.target.value }))
                            }
                            placeholder={`{{${idx}}}`}
                            className="h-8 rounded-lg border border-border/70 bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                        ))}
                      </div>
                    ) : null}
                    <p className="rounded-lg border border-border/60 bg-muted/30 p-2 text-[11px] whitespace-pre-wrap text-foreground">
                      {ctrl.filledTemplateBody}
                    </p>
                    <button
                      type="button"
                      disabled={ctrl.isSending || !ctrl.activeSession}
                      onClick={() => void ctrl.handleSendTemplate()}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
                    >
                      <Send className="size-3.5" aria-hidden="true" />
                      <span>{isEn ? "Send approved template" : "إرسال القالب المعتمد"}</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={ctrl.messageText}
                      onChange={(e) => ctrl.setMessageText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void ctrl.handleSendMessage();
                        }
                      }}
                      disabled={!ctrl.activeSession || ctrl.isSending}
                      placeholder={
                        ctrl.activeSession
                          ? isEn
                            ? "Write a WhatsApp message..."
                            : "اكتب رسالة واتساب..."
                          : isEn
                            ? "No connected WhatsApp line — use WhatsApp Web icon above"
                            : "لا يوجد خط واتساب متصل — استخدم زر واتساب ويب بالأعلى"
                      }
                      className="min-h-[40px] flex-1 resize-none rounded-lg border border-border/70 bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
                    />
                    <button
                      type="button"
                      disabled={!ctrl.activeSession || !ctrl.messageText.trim() || ctrl.isSending}
                      onClick={() => void ctrl.handleSendMessage()}
                      aria-label={isEn ? "Send message" : "إرسال الرسالة"}
                      className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
                    >
                      <Send className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                  <Sparkles className="size-3.5 text-success" aria-hidden="true" />
                  <span>{isEn ? "Quick templates" : "قوالب سريعة جاهزة"}</span>
                </div>
                {ctrl.quickTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => ctrl.handleSelectQuickTemplate(tpl.text)}
                    className="flex w-full flex-col gap-1.5 rounded-lg border border-border/70 bg-card p-3 text-start transition-colors hover:border-primary/40 hover:bg-muted/40 active:scale-[0.99]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{tpl.title}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {tpl.category}
                      </span>
                    </div>
                    <p className="line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">
                      {tpl.text}
                    </p>
                  </button>
                ))}
              </div>

              {ctrl.templates.length > 0 ? (
                <div className="space-y-2 border-t border-border/70 pt-3">
                  <div className="text-[11px] font-bold text-muted-foreground">
                    {isEn ? "Approved Meta templates" : "قوالب ميتا المعتمدة"}
                  </div>
                  {ctrl.templates.map((tpl) => {
                    const body = tpl.components?.find((c) => c.type === "BODY")?.text || "";
                    return (
                      <button
                        key={tpl.id || tpl.name}
                        type="button"
                        onClick={() => ctrl.handleSelectMetaTemplate(tpl)}
                        className="flex w-full flex-col gap-1 rounded-lg border border-border/70 bg-card p-3 text-start transition-colors hover:border-primary/40 hover:bg-muted/40 active:scale-[0.99]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-foreground">
                            {tpl.name}
                          </span>
                          {tpl.category ? (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {tpl.category}
                            </span>
                          ) : null}
                        </div>
                        {body ? (
                          <p className="line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">
                            {body}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
