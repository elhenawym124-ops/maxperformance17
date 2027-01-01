import React, { memo } from "react";
import {
  Bot,
  Mic,
  Image as ImageIcon,
  Video,
  Paperclip,
  Star,
  UserCheck,
  Clock,
  Tag,
} from "lucide-react";
import { InboxConversation } from "../../../types/inbox.types";
import { getInboxCustomerAvatarUrl } from "../../../utils/imageUrl";
import { CompanyTag } from "../../common/CompanyScopeSelect";

interface ConversationItemProps {
  conversation: InboxConversation;
  showCompany?: boolean;
  isSelected: boolean;
  isMultiSelected?: boolean;
  onToggleSelection?: (e: React.MouseEvent) => void;
  onClick: () => void;
}

const ConversationItem: React.FC<ConversationItemProps> = memo(
  ({
    conversation,
    showCompany,
    isSelected,
    isMultiSelected = false,
    onToggleSelection,
    onClick,
  }) => {
    const customerAvatarUrl = getInboxCustomerAvatarUrl(
      conversation.customerId,
      conversation.customerAvatar,
    );

    const isFacebook = !conversation.platform || conversation.platform === 'facebook';
    let isWindowExpired = Boolean(conversation.isWindowExpired);
    let remainingHours: number | null = null;

    if (isFacebook) {
      let convInboundTime = 0;
      if (conversation.windowExpiresAt) {
        convInboundTime = new Date(conversation.windowExpiresAt).getTime() - 24 * 60 * 60 * 1000;
      } else if (conversation.lastInboundAt) {
        convInboundTime = new Date(conversation.lastInboundAt).getTime();
      } else if (conversation.lastMessageIsFromCustomer && conversation.lastMessageTime) {
        convInboundTime = new Date(conversation.lastMessageTime).getTime();
      }

      if (convInboundTime > 0 && !isNaN(convInboundTime)) {
        const diff = convInboundTime + 24 * 60 * 60 * 1000 - Date.now();
        if (diff <= 0) {
          isWindowExpired = true;
          remainingHours = null;
        } else {
          isWindowExpired = false;
          remainingHours = Math.max(1, Math.ceil(diff / (1000 * 60 * 60)));
        }
      } else if (conversation.lastMessageTime) {
        const lastMsgTime = new Date(conversation.lastMessageTime).getTime();
        if (!isNaN(lastMsgTime) && Date.now() - lastMsgTime < 24 * 60 * 60 * 1000) {
          isWindowExpired = false;
          remainingHours = Math.max(1, Math.ceil((lastMsgTime + 24 * 60 * 60 * 1000 - Date.now()) / (1000 * 60 * 60)));
        }
      }
    }

    const hasFailedDelivery = Boolean(
      conversation.hasFailedDelivery ||
      conversation.lastMessageDeliveryStatus === 'FAILED'
    );

    const getConversationPreviewContent = (raw?: string | null) => {
      if (!raw || !raw.trim() || raw.trim().toLowerCase() === "no messages") {
        return <span>لا توجد رسائل</span>;
      }
      const text = raw.trim();

      // Voice note
      if (
        /audioclip|\.mp4|\.m4a|\.mp3|\.aac|\.opus|\.oga|\.ogg/i.test(text) &&
        (/fbsbx\.com|uploads\/chat-media|chat-media|https?:\/\//i.test(text) || text.endsWith(".mp4"))
      ) {
        return (
          <span className="inline-flex items-center gap-1 text-primary">
            <Mic className="w-3 h-3" />
            <span>رسالة صوتية</span>
          </span>
        );
      }

      // Image
      if (
        /proxy-image|\/uploads\/chat-media.*?\.(jpg|jpeg|png|webp|gif)/i.test(text) ||
        /scontent.*?\.fbcdn\.net/i.test(text)
      ) {
        return (
          <span className="inline-flex items-center gap-1 text-primary">
            <ImageIcon className="w-3 h-3" />
            <span>صورة</span>
          </span>
        );
      }

      // Video
      if (/^https?:\/\/.*?\.(mp4|mov|webm)/i.test(text) && !/audioclip/i.test(text)) {
        return (
          <span className="inline-flex items-center gap-1 text-primary">
            <Video className="w-3 h-3" />
            <span>فيديو</span>
          </span>
        );
      }

      // Attachment
      if (/^https?:\/\/.*\/uploads\//i.test(text) || text.startsWith("/uploads/")) {
        return (
          <span className="inline-flex items-center gap-1 text-primary">
            <Paperclip className="w-3 h-3" />
            <span>مرفق</span>
          </span>
        );
      }

      // Strip leading internal Meta template slugs
      const cleanedTemplate = text
        .replace(/^(?:Template:\s*)?[a-z0-9_]{10,}(?:\r?\n)+/i, "")
        .trim();

      return <span>{cleanedTemplate || text}</span>;
    };

    const formatTime = (date: Date) => {
      const now = new Date();
      const diff = now.getTime() - date.getTime();
      const minutes = Math.floor(diff / 60000);
      const hours = Math.floor(diff / 3600000);
      const days = Math.floor(diff / 86400000);

      if (minutes < 1) return "الآن";
      if (minutes < 60) return `${minutes} د`;
      if (hours < 24) return `${hours} س`;
      if (days < 7) return `${days} يوم`;

      return date.toLocaleDateString("ar-EG", {
        day: "numeric",
        month: "short",
        calendar: "gregory",
      });
    };

    const isAiPausedOrDisabled = Boolean(
      conversation.aiEnabled === false ||
        (conversation.aiPausedUntil &&
          new Date(conversation.aiPausedUntil).getTime() > Date.now()),
    );
    const isSnoozed = Boolean(
      conversation.snoozedUntil &&
        new Date(conversation.snoozedUntil).getTime() > Date.now(),
    );
    const isWindowUrgent =
      isFacebook && !isWindowExpired && remainingHours !== null && remainingHours <= 4;
    const hasMetaBadges = Boolean(
      hasFailedDelivery ||
        (isFacebook && (isWindowExpired || isWindowUrgent)) ||
        conversation.priority ||
        conversation.assignedTo ||
        isAiPausedOrDisabled ||
        isSnoozed ||
        conversation.tags.length > 0,
    );

    return (
      <div
        onClick={onClick}
        className={`px-2.5 py-2 border-b border-border/50 transition-all cursor-pointer group text-start relative select-none ${
          isSelected
            ? "bg-primary/10 border-s-2 border-s-primary text-foreground"
            : "hover:bg-muted/40 text-foreground"
        }`}
      >
        <div className="flex items-start gap-2.5">
          {/* Avatar Container */}
          <div className="relative shrink-0 mt-0.5">
            {onToggleSelection && (
              <div
                className={`absolute inset-0 z-10 flex items-center justify-center rounded-full bg-background/80 backdrop-blur-xs transition-opacity duration-150 ${
                  isMultiSelected
                    ? "opacity-100"
                    : "opacity-0 group-hover:opacity-100"
                }`}
                onClick={onToggleSelection}
              >
                <input
                  type="checkbox"
                  checked={isMultiSelected}
                  onChange={() => {}}
                  className="w-4 h-4 rounded text-primary focus:ring-primary/20 cursor-pointer"
                />
              </div>
            )}

            {customerAvatarUrl ? (
              <img
                src={customerAvatarUrl}
                alt={conversation.customerName}
                loading="lazy"
                className="w-9 h-9 rounded-full object-cover border border-border/60"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = "none";
                  const fallback = e.currentTarget.nextElementSibling;
                  if (fallback) (fallback as HTMLElement).style.display = "flex";
                }}
              />
            ) : null}
            <div
              className="w-9 h-9 rounded-full bg-muted/60 border border-border/60 items-center justify-center text-xs font-semibold text-muted-foreground uppercase"
              style={{ display: customerAvatarUrl ? "none" : "flex" }}
            >
              {conversation.customerName?.charAt(0) || "؟"}
            </div>

            {isFacebook && !isWindowExpired && (
              <div
                className="absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full border-2 border-card bg-success"
                title={
                  remainingHours
                    ? `نافذة الرد مفتوحة — متبقي ${remainingHours} ساعة`
                    : "نافذة الرد مفتوحة"
                }
              />
            )}
          </div>

          <div className="flex-1 min-w-0">
            {/* Row 1: Customer name + company + subtle window hours + time */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                {conversation.unreadCount > 0 && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                    aria-label="رسائل جديدة"
                  />
                )}
                <h4
                  className={`truncate text-xs text-foreground ${
                    conversation.unreadCount > 0 ? "font-bold" : "font-semibold"
                  }`}
                >
                  {conversation.customerName}
                </h4>
                {showCompany && conversation.companyName && (
                  <CompanyTag name={conversation.companyName} />
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {isFacebook && !isWindowExpired && !isWindowUrgent && remainingHours && (
                  <span
                    className="text-[10px] font-mono tabular-nums text-emerald-600/80 dark:text-emerald-400/80"
                    title={`نافذة الرد مفتوحة — متبقي ${remainingHours} ساعة`}
                  >
                    {remainingHours}س
                  </span>
                )}
                <span className="text-[10px] text-muted-foreground font-mono tabular-nums">
                  {formatTime(conversation.lastMessageTime)}
                </span>
              </div>
            </div>

            {/* Row 2: Last message preview + inline unread count badge */}
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <p
                className={`truncate text-[11px] leading-snug min-w-0 flex-1 ${
                  conversation.unreadCount > 0
                    ? "font-medium text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {conversation.lastMessageIsFromCustomer ? "" : "أنت: "}
                {getConversationPreviewContent(conversation.lastMessage)}
              </p>

              {conversation.unreadCount > 0 && (
                <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center px-1.5 rounded-full text-[10px] font-bold font-mono tabular-nums bg-primary text-primary-foreground shrink-0">
                  {conversation.unreadCount}
                </span>
              )}
            </div>

            {/* Row 3 (conditional): Actionable status badges only */}
            {hasMetaBadges && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {hasFailedDelivery && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-destructive/15 text-destructive border border-destructive/30"
                    title={conversation.lastMessageFailureReason || "فشل إرسال رسالة إلى فيسبوك (Meta)"}
                  >
                    <span>⚠️</span>
                    <span>فشل</span>
                  </span>
                )}

                {isFacebook && isWindowExpired && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-medium bg-muted text-muted-foreground border border-border/60"
                    title="انتهت نافذة الـ 24 ساعة للرد حسب سياسة ميتا"
                  >
                    <Clock className="w-2.5 h-2.5" />
                    <span>مغلقة</span>
                  </span>
                )}

                {isWindowUrgent && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-500/15 text-warning dark:text-amber-300 border border-amber-500/30"
                    title={`نافذة الرد قربت تقفل — متبقي ${remainingHours} ساعة`}
                  >
                    <Clock className="w-2.5 h-2.5" />
                    <span>متبقي {remainingHours}س</span>
                  </span>
                )}

                {conversation.priority && (
                  <span
                    className="inline-flex items-center p-0.5 rounded text-warning"
                    title="أولوية"
                  >
                    <Star className="w-3 h-3 fill-current" />
                  </span>
                )}

                {conversation.assignedTo && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-medium bg-success/10 text-success border border-success/20">
                    <UserCheck className="w-2.5 h-2.5" />
                    <span>معين</span>
                  </span>
                )}

                {isAiPausedOrDisabled && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-medium bg-warning/10 text-warning border border-warning/20"
                    title="الذكاء الاصطناعي متوقف (تدخل بشري)"
                  >
                    <Bot className="w-2.5 h-2.5" />
                    <span>يدوي</span>
                  </span>
                )}

                {isSnoozed && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-medium bg-primary/10 text-primary border border-primary/20"
                    title="محادثة مؤجلة"
                  >
                    <Clock className="w-2.5 h-2.5" />
                    <span>مؤجلة</span>
                  </span>
                )}

                {conversation.tags.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums bg-muted text-muted-foreground border border-border/50">
                    <Tag className="w-2.5 h-2.5" />
                    <span>{conversation.tags.length}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.conversation.id === nextProps.conversation.id &&
      prevProps.conversation.companyId === nextProps.conversation.companyId &&
      prevProps.conversation.companyName === nextProps.conversation.companyName &&
      prevProps.showCompany === nextProps.showCompany &&
      prevProps.conversation.lastMessage === nextProps.conversation.lastMessage &&
      prevProps.conversation.lastMessageTime.getTime() ===
        nextProps.conversation.lastMessageTime.getTime() &&
      prevProps.conversation.unreadCount ===
        nextProps.conversation.unreadCount &&
      prevProps.isSelected === nextProps.isSelected &&
      prevProps.isMultiSelected === nextProps.isMultiSelected &&
      prevProps.conversation.priority === nextProps.conversation.priority &&
      prevProps.conversation.assignedTo === nextProps.conversation.assignedTo &&
      prevProps.conversation.aiEnabled === nextProps.conversation.aiEnabled &&
      prevProps.conversation.aiPausedUntil === nextProps.conversation.aiPausedUntil &&
      prevProps.conversation.snoozedUntil === nextProps.conversation.snoozedUntil &&
      prevProps.conversation.tags.length === nextProps.conversation.tags.length &&
      prevProps.conversation.hasFailedDelivery === nextProps.conversation.hasFailedDelivery &&
      prevProps.conversation.lastMessageDeliveryStatus === nextProps.conversation.lastMessageDeliveryStatus &&
      prevProps.conversation.isWindowExpired === nextProps.conversation.isWindowExpired &&
      prevProps.conversation.windowExpiresAt === nextProps.conversation.windowExpiresAt
    );
  },
);

export default ConversationItem;
