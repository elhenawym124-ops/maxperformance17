import React, { useState, useRef, useEffect } from "react";
import {
  ArrowRightIcon,
  ArrowPathIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  LockClosedIcon,
  ShoppingBagIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { useAuth } from "../../../hooks/useAuthSimple";
import {
  TurboMessageList,
  TurboThreadSkeleton,
  TurboTicketInputBar,
  TurboTicketEmptyState,
  TurboTicketOrderSidebar,
  TurboTicketImageLightbox,
  toMatchedOrder,
  type MatchedOrderData,
} from "./chat-panel";
import type {
  TurboShipmentConversationItem,
  TurboShipmentMessageItem,
  TurboMatchedOrder,
  TurboMessage,
} from "./types";

interface TurboShipmentConversationPanelProps {
  conversation: TurboShipmentConversationItem | null;
  messages: TurboShipmentMessageItem[];
  canSend: boolean;
  matchedOrder: TurboMatchedOrder | null;
  loading: boolean;
  onRefresh: () => void;
  onBackToList: () => void;
  onMessageSent?: (code: string, text: string) => void;
}

const TOOL =
  "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-[0.97] disabled:opacity-50";

export const TurboShipmentConversationPanel: React.FC<TurboShipmentConversationPanelProps> = ({
  conversation,
  messages,
  canSend,
  matchedOrder,
  loading,
  onRefresh,
  onBackToList,
  onMessageSent,
}) => {
  const { user } = useAuth();
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showOrderSidebar, setShowOrderSidebar] = useState(false);
  const [orderSearchQuery, setOrderSearchQuery] = useState("");
  const [searchingOrder, setSearchingOrder] = useState(false);
  const [searchedOrder, setSearchedOrder] = useState<MatchedOrderData | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReplyText("");
    setSearchedOrder(null);
    setOrderSearchQuery("");
  }, [conversation?.code]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ block: "end" });
  }, [messages.length, conversation?.code]);

  const activeOrder = searchedOrder || matchedOrder || undefined;

  const handleCopyCode = (code: string) => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedCode(true);
    toast.success(`تم نسخ كود الشحنة ${code}`);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSearchOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = orderSearchQuery.trim();
    if (!q) return;
    setSearchingOrder(true);
    try {
      const res = await apiClient.get<any>(`/orders?search=${encodeURIComponent(q)}&limit=1`);
      const found = res.data?.orders?.[0] || res.data?.data?.orders?.[0] || null;
      if (found) {
        setSearchedOrder(toMatchedOrder(found));
      } else {
        toast.info("لم يتم العثور على طلب مطابق");
      }
    } catch {
      toast.error("تعذر البحث عن الطلب");
    } finally {
      setSearchingOrder(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversation?.code || !replyText.trim() || sending || !canSend) return;
    const text = replyText.trim();
    setSending(true);
    try {
      const res = await apiClient.post<any>(
        `/turbo/shipment-conversations/${encodeURIComponent(conversation.code)}/send`,
        { message: text }
      );
      if (res.data?.success) {
        setReplyText("");
        toast.success("تم إرسال الرسالة بنجاح");
        onMessageSent?.(conversation.code, text);
        onRefresh();
      } else {
        toast.error(res.data?.message || "فشل إرسال الرسالة");
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || "تعذر إرسال الرسالة");
    } finally {
      setSending(false);
    }
  };

  if (!conversation) {
    return <TurboTicketEmptyState title="اختر شحنة لعرض المحادثة" />;
  }

  const hasAmount =
    conversation.collected_amount !== null &&
    conversation.collected_amount !== undefined &&
    conversation.collected_amount !== "";
  const details = [
    conversation.area_name,
    hasAmount ? `المبلغ المورد: ${conversation.collected_amount}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const storeName = user?.company?.name?.trim() || "المتجر";

  return (
    <main className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card">
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-card px-2 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={onBackToList}
            className={`${TOOL} shrink-0 md:hidden`}
            aria-label="العودة للقائمة"
          >
            <ArrowRightIcon className="size-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-sm font-bold text-foreground tabular-nums">
                شحنة #{conversation.code}
              </h3>
              <button
                type="button"
                onClick={() => handleCopyCode(conversation.code)}
                className="shrink-0 text-muted-foreground transition hover:text-foreground"
                aria-label="نسخ كود الشحنة"
                title="نسخ كود الشحنة"
              >
                {copiedCode ? (
                  <CheckIcon className="size-4 text-success" />
                ) : (
                  <ClipboardDocumentIcon className="size-4" />
                )}
              </button>
              {conversation.status_label && (
                <span className="truncate rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                  {conversation.status_label}
                </span>
              )}
            </div>
            {details && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">{details}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setShowOrderSidebar((prev) => !prev)}
            aria-pressed={showOrderSidebar}
            aria-label="تفاصيل الأوردر المرتبط"
            title="تفاصيل الأوردر المرتبط"
            className={`${TOOL} ${showOrderSidebar ? "bg-primary/10 text-primary hover:text-primary" : ""}`}
          >
            <ShoppingBagIcon className="size-4" />
            <span className="hidden tabular-nums sm:inline">
              {activeOrder ? `طلب #${activeOrder.orderNumber}` : "الأوردر"}
            </span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="تحديث المحادثة"
            title="تحديث المحادثة"
            className={TOOL}
          >
            <ArrowPathIcon className={`size-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-3 sm:p-4">
            {messages.length > 0 ? (
              <TurboMessageList
                items={messages.map((m, idx) => {
                  const isStore = Boolean(m.your_message ?? m.is_client_message);
                  const message: TurboMessage = {
                    id: m.id ?? idx,
                    message: m.message,
                    content: m.content ?? m.message,
                    created_at: m.created_at || "",
                    is_client_message: isStore ? 1 : 0,
                    media_url: m.media_url,
                    image: m.image || m.attachment || m.file || null,
                  };
                  return {
                    message,
                    isStore,
                    senderTitle: m.sender_name || (isStore ? storeName : "تربو / المندوب"),
                  };
                })}
                onPreviewImage={setPreviewImage}
              />
            ) : loading ? (
              <TurboThreadSkeleton />
            ) : (
              <div className="space-y-2 py-12 text-center text-xs text-muted-foreground">
                <p className="text-sm font-semibold text-foreground">لا توجد رسائل لهذه الشحنة</p>
                {conversation.last_message_text && (
                  <p className="mx-auto max-w-md leading-relaxed">{conversation.last_message_text}</p>
                )}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {canSend ? (
            <TurboTicketInputBar
              replyText={replyText}
              setReplyText={setReplyText}
              sending={sending}
              onSendReply={handleSend}
              placeholder="اكتب رسالتك للمندوب أو فرع تربو..."
              clearCorner={!showOrderSidebar}
            />
          ) : (
            <p className="flex shrink-0 items-center gap-2 border-t border-border/70 p-4 text-xs text-muted-foreground sm:pe-24">
              <LockClosedIcon className="size-4 shrink-0" />
              <span>المحادثة مغلقة على هذه الشحنة (مضى أكثر من 24 ساعة على تنفيذها أو تم إنهاؤها).</span>
            </p>
          )}
        </div>

        <TurboTicketOrderSidebar
          activeOrder={activeOrder}
          showOrderSidebar={showOrderSidebar}
          onClose={() => setShowOrderSidebar(false)}
          orderSearchQuery={orderSearchQuery}
          setOrderSearchQuery={setOrderSearchQuery}
          searchingOrder={searchingOrder}
          onSearchOrder={handleSearchOrder}
          onCopyCode={handleCopyCode}
        />
      </div>

      <TurboTicketImageLightbox imageUrl={previewImage} onClose={() => setPreviewImage(null)} />
    </main>
  );
};
