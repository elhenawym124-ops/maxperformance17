import React, { useState, useRef, useEffect } from "react";
import {
  ArrowRightIcon,
  ArrowPathIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  LockClosedIcon,
  PaperAirplaneIcon,
  ShoppingBagIcon,
  ChatBubbleLeftRightIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { useAuth } from "../../../hooks/useAuthSimple";
import {
  TurboTicketMessageBubble,
  TurboTicketOrderSidebar,
  TurboTicketImageLightbox,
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
  const [searchedOrder, setSearchedOrder] = useState<TurboMatchedOrder | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchedOrder(null);
    setOrderSearchQuery("");
  }, [conversation?.code]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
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
        setSearchedOrder(found);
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
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-muted">
        <div className="h-14 w-14 rounded-2xl bg-card border border-border flex items-center justify-center mb-3 shadow-xs">
          <ChatBubbleLeftRightIcon className="h-7 w-7 text-primary" />
        </div>
        <h3 className="text-sm font-bold text-foreground mb-1">محادثات الشحنات المباشرة</h3>
        <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
          اختر أي محادثة شحنة من القائمة لعرض رسائل المندوب وفرع تربو والرد عليها مباشرة.
        </p>
      </div>
    );
  }

  return (
    <main className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-muted min-w-0 relative">
      {/* Header */}
      <header className="px-3 sm:px-4 py-2.5 bg-card border-b border-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToList}
            className="md:hidden p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
            aria-label="العودة للقائمة"
          >
            <ArrowRightIcon className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-foreground font-mono tabular-nums">
                شحنة #{conversation.code}
              </h3>
              <button
                type="button"
                onClick={() => handleCopyCode(conversation.code)}
                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                title="نسخ كود الشحنة"
              >
                {copiedCode ? (
                  <CheckIcon className="h-3.5 w-3.5 text-success" />
                ) : (
                  <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                )}
              </button>
              {conversation.status_label && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-muted border border-border font-medium text-foreground">
                  {conversation.status_label}
                </span>
              )}
              {conversation.area_name && (
                <span className="text-[10px] text-muted-foreground">{conversation.area_name}</span>
              )}
            </div>
            {conversation.collected_amount !== null &&
              conversation.collected_amount !== undefined &&
              conversation.collected_amount !== "" && (
                <p className="text-[11px] text-muted-foreground mt-0.5 font-mono tabular-nums">
                  المبلغ المورد: {conversation.collected_amount}
                </p>
              )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowOrderSidebar((prev) => !prev)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
              showOrderSidebar || activeOrder
                ? "bg-primary/10 text-primary border-primary/20"
                : "bg-card text-foreground border-border hover:bg-muted"
            }`}
            title="تفاصيل الأوردر المرتبط"
          >
            <ShoppingBagIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {activeOrder ? `طلب #${activeOrder.orderNumber}` : "تفاصيل الطلب"}
            </span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-50"
            title="تحديث المحادثة"
          >
            <ArrowPathIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {/* Body + Order Sidebar */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
          <div
            className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3.5 min-h-0 touch-pan-y"
            style={{ WebkitOverflowScrolling: "touch" }}
          >
            {loading && messages.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground space-y-2">
                <div className="h-6 w-6 border-2 border-primary border-t-transparent animate-spin rounded-full mx-auto" />
                <p>جاري تحميل رسائل الشحنة من تربو...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground space-y-1">
                <p className="font-semibold text-foreground">لا توجد رسائل مسجلة لهذه الشحنة</p>
                {conversation.last_message_text && (
                  <p className="text-[11px] max-w-md mx-auto pt-2 text-foreground bg-card p-3 rounded-xl border border-border">
                    آخر إشعار: {conversation.last_message_text}
                  </p>
                )}
              </div>
            ) : (
              messages.map((m, idx) => {
                const isStore = Boolean(m.your_message ?? m.is_client_message);
                const senderTitle =
                  m.sender_name || (isStore ? user?.company?.name?.trim() || "المتجر" : "تربو / المندوب");
                const roleName = isStore ? user?.company?.name?.trim() || "المتجر" : "تربو";
                const adaptedMsg: TurboMessage = {
                  id: m.id ?? idx,
                  message: m.message,
                  content: m.content ?? m.message,
                  created_at: m.created_at || "",
                  is_client_message: isStore ? 1 : 0,
                  media_url: m.media_url,
                  image: m.image || m.attachment || m.file || null,
                };

                return (
                  <TurboTicketMessageBubble
                    key={String(m.id ?? idx)}
                    message={adaptedMsg}
                    isStore={isStore}
                    senderTitle={senderTitle}
                    roleName={roleName}
                    onPreviewImage={setPreviewImage}
                  />
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <div className="p-3 border-t border-border bg-card shrink-0">
            {!canSend ? (
              <div className="p-2.5 rounded-xl bg-warning/10 border border-warning/30 flex items-center gap-2 text-xs text-warning">
                <LockClosedIcon className="h-4 w-4 shrink-0" />
                <span>المحادثة مغلقة على هذه الشحنة (مضى أكثر من 24 ساعة على تنفيذها أو تم إنهاؤها).</span>
              </div>
            ) : (
              <form onSubmit={handleSend} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="اكتب رسالتك للمندوب أو فرع تربو..."
                  disabled={sending}
                  className="flex-1 px-3 py-2 text-xs bg-muted border border-border rounded-xl focus:outline-hidden focus:border-primary text-foreground"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="p-2 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground transition active:scale-95 flex items-center justify-center shrink-0"
                  aria-label="إرسال"
                >
                  <PaperAirplaneIcon className="h-4 w-4 rotate-180" />
                </button>
              </form>
            )}
          </div>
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
