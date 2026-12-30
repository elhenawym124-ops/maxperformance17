import React, { useState, useEffect, useRef, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import i18n from "../../i18n";
import { inCompany, useCommentService } from "./useCommentService";

const dtf = new Intl.DateTimeFormat("ar-EG", { dateStyle: "short", timeStyle: "short" });
import {
  MessageSquare,
  CheckCircle,
  Clock,
  Trash2,
  ArrowRight,
  Settings,
  RefreshCw,
  Send,
  ChevronDown,
  User,
  AlertCircle,
  CheckCheck,
  Filter,
} from "lucide-react";
import { toast } from "sonner";
import { tToast } from "../../utils/i18n-toast";

/* ────────────────────────────────────────────
   Helper: Avatar initials with deterministic colour
──────────────────────────────────────────── */
function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
}

/* ────────────────────────────────────────────
   Avatar component
──────────────────────────────────────────── */
function Avatar({ name, size = "md" }) {
  const sz = size === "sm" ? "w-8 h-8 text-xs" : "w-10 h-10 text-sm";
  return (
    <div
      className={`${sz} flex shrink-0 items-center justify-center rounded-full bg-petrol-tint font-semibold text-petrol`}
    >
      {initials(name) || <User className="w-4 h-4" />}
    </div>
  );
}

/* ────────────────────────────────────────────
   Inline Reply Box
──────────────────────────────────────────── */
function ReplyBox({ commentId, onReplySent }) {
  const { service } = useCommentService();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const textareaRef = useRef(null);

  const send = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      tToast.warning("postComments.msg_82fc");
      textareaRef.current?.focus();
      return;
    }
    setSending(true);
    try {
      const result = await service.sendManualResponseToFacebook(commentId, trimmed);
      if (result.success) {
        setText("");
        tToast.success("postComments.success_send_e82a");
        onReplySent?.();
      } else {
        toast.error(i18n.t("postComments.msg_6164", { error: result.message || "خطأ غير معروف" }));
      }
    } catch (err) {
      toast.error(i18n.t("postComments.msg_5470", { error: err.message }));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send();
  };

  return (
    <div className="mt-3 flex gap-2 items-end">
      <div className="flex-1 relative" dir="rtl">
        <textarea
          ref={textareaRef}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="اكتب ردك هنا... (Ctrl+Enter للإرسال)"
          className="w-full ps-4 pe-10 py-2.5 text-sm border border-border rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-petrol/30 focus:border-petrol transition-all bg-card shadow-sm placeholder:text-muted-foreground text-right"
          disabled={sending}
        />
        <span className="absolute bottom-2 end-2 text-[10px] text-muted-foreground select-none">
          {text.length}
        </span>
      </div>
      <button
        onClick={send}
        disabled={sending || !text.trim()}
        className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-sm transition-all shadow-sm flex-shrink-0 ${
          sending || !text.trim()
            ? "bg-muted text-muted-foreground cursor-not-allowed"
            : "bg-petrol hover:bg-petrol-hover text-on-petrol"
        }`}
      >
        {sending ? (
          <RefreshCw className="w-4 h-4 animate-spin" />
        ) : (
          <Send className="w-4 h-4" />
        )}
        {sending ? "جاري..." : "إرسال"}
      </button>
    </div>
  );
}

/* ────────────────────────────────────────────
   Single Comment Card
──────────────────────────────────────────── */
function CommentCard({ comment, selected, onToggleSelect, onDelete, onReplySent }) {
  const { service } = useCommentService();
  const [showReply, setShowReply] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const responded = !!comment.respondedAt;

  const handleDelete = async () => {
    if (deleting) return;
    // Use toast confirm pattern instead of window.confirm
    toast(
      <div className="text-right" dir="rtl">
        <p className="font-bold text-foreground mb-1">حذف التعليق؟</p>
        <p className="text-sm text-muted-foreground mb-3">لا يمكن التراجع عن هذا الإجراء</p>
        <div className="flex gap-2 justify-end">
          <button
            onClick={() => toast.dismiss()}
            className="px-3 py-1 text-sm bg-muted rounded-lg hover:bg-muted text-foreground"
          >
            إلغاء
          </button>
          <button
            onClick={async () => {
              toast.dismiss();
              setDeleting(true);
              try {
                const result = await service.deleteFacebookComment(comment.id);
                if (result.success) {
                  tToast.success("postComments.success_delete_ea34");
                  onDelete?.(comment.id);
                } else {
                  tToast.error("postComments.msg_8e60");
                }
              } catch (err) {
                toast.error(i18n.t("postComments.msg_2ae6", { error: err.message }));
              } finally {
                setDeleting(false);
              }
            }}
            className="px-3 py-1 text-sm bg-destructive rounded-lg hover:bg-destructive text-white"
          >
            حذف
          </button>
        </div>
      </div>,
      { duration: 8000 }
    );
  };

  return (
    <div
      className={`bg-card rounded-xl border transition-all duration-200 overflow-hidden ${
        selected
          ? "border-petrol/40 ring-1 ring-petrol/20"
          : "border-border/70 hover:border-border"
      } ${deleting ? "opacity-50" : ""}`}
    >
      {/* Card Header */}
      <div className="flex items-start gap-3 p-4 pb-3">
        {/* Checkbox */}
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="mt-1 w-4 h-4 rounded accent-petrol border-border focus:ring-petrol cursor-pointer flex-shrink-0"
        />

        {/* Avatar */}
        <Avatar name={comment.senderName} />

        {/* Sender Info */}
        <div className="flex-1 min-w-0 text-right">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              {responded ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full bg-success/10 text-success">
                  <CheckCheck className="w-3 h-3" />
                  تم الرد
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-full bg-warning/10 text-warning">
                  <Clock className="w-3 h-3" />
                  انتظار
                </span>
              )}
            </div>
            <div className="text-right">
              <h4 className="font-bold text-sm text-foreground truncate">{comment.senderName}</h4>
              <p className="text-[10px] text-muted-foreground mt-0.5">
                {comment.createdTime && (
                  <span className="me-2">
                    {dtf.format(new Date(comment.createdTime))}
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Comment Text */}
      <div className="px-4 pb-3">
        <div className="text-right sm:rounded-xl sm:border sm:border-border/70 sm:bg-muted/40 sm:px-4 sm:py-3" dir="rtl">
          <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{comment.message}</p>
        </div>
      </div>

      {/* Existing Response */}
      {comment.response && (
        <div className="px-4 pb-3">
          <div className="bg-petrol-tint/50 rounded-xl px-4 py-3 border border-petrol/15 text-right" dir="rtl">
            <div className="flex items-center gap-1.5 mb-2">
              <CheckCircle className="w-3.5 h-3.5 text-petrol" />
              <span className="text-[11px] font-bold text-petrol">ردك</span>
            </div>
            <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{comment.response}</p>
            {comment.respondedAt && (
              <p className="text-[10px] text-muted-foreground mt-2">
                {dtf.format(new Date(comment.respondedAt))}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Actions Footer */}
      <div className="px-4 pb-4 flex items-center justify-between gap-2 border-t border-border pt-3">
        <button
          onClick={handleDelete}
          disabled={deleting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 rounded-lg transition-colors border border-destructive hover:border-destructive"
        >
          <Trash2 className="w-3.5 h-3.5" />
          حذف
        </button>

        {!responded && (
          <button
            onClick={() => setShowReply((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg transition-all border ${
              showReply
                ? "bg-muted text-foreground border-border"
                : "bg-petrol text-on-petrol border-transparent hover:bg-petrol-hover"
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            {showReply ? "إخفاء" : "رد"}
            <ChevronDown className={`w-3 h-3 transition-transform ${showReply ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {/* Inline Reply Box */}
      {showReply && !responded && (
        <div className="px-4 pb-4 border-t border-border pt-3 bg-muted">
          <ReplyBox
            commentId={comment.id}
            onReplySent={() => {
              setShowReply(false);
              onReplySent?.();
            }}
          />
        </div>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────
   Main PostComments Page
──────────────────────────────────────────── */
const PostComments = () => {
  const { t } = useTranslation();
  const { postId } = useParams();
  const { service, companyId } = useCommentService();
  const navigate = useNavigate();

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedComments, setSelectedComments] = useState([]);
  const [filters, setFilters] = useState({ status: "all" });
  const [deletingBulk, setDeletingBulk] = useState(false);

  /* ── Fetch ── */
  const fetchComments = async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await service.getCommentsByPostId(postId, filters);
      if (response.success) {
        setComments(response.data || []);
      }
    } catch (error) {
      toast.error(i18n.t("postComments.msg_1e96", { error: error.message }));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchComments(); }, [postId, filters]);

  /* ── Selection ── */
  const toggleSelect = (id) =>
    setSelectedComments((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );

  const toggleSelectAll = () =>
    setSelectedComments(
      selectedComments.length === comments.length ? [] : comments.map((c) => c.id)
    );

  /* ── Remove one from state ── */
  const removeComment = (id) => {
    setComments((prev) => prev.filter((c) => c.id !== id));
    setSelectedComments((prev) => prev.filter((x) => x !== id));
  };

  /* ── Bulk Delete ── */
  const handleBulkDelete = () => {
    if (selectedComments.length === 0) {
      tToast.warning("postComments.msg_6ebe");
      return;
    }
    toast(
      <div className="text-right" dir="rtl">
        <p className="font-bold text-foreground mb-1">
          حذف {selectedComments.length} تعليق؟
        </p>
        <p className="text-sm text-muted-foreground mb-3">لا يمكن التراجع عن هذا الإجراء</p>
        <div className="flex gap-2 justify-end">
          <button
            onClick={() => toast.dismiss()}
            className="px-3 py-1 text-sm bg-muted rounded-lg hover:bg-muted text-foreground"
          >
            إلغاء
          </button>
          <button
            onClick={async () => {
              toast.dismiss();
              setDeletingBulk(true);
              try {
                const result = await service.bulkDeleteFacebookComments(selectedComments);
                if (result.success) {
                  toast.success(`تم حذف ${selectedComments.length} تعليق`);
                  setComments((prev) => prev.filter((c) => !selectedComments.includes(c.id)));
                  setSelectedComments([]);
                } else {
                  tToast.error("postComments.msg_3297");
                }
              } catch (err) {
                toast.error(i18n.t("postComments.msg_2ae6", { error: err.message }));
              } finally {
                setDeletingBulk(false);
              }
            }}
            className="px-3 py-1 text-sm bg-destructive rounded-lg hover:bg-destructive text-white"
          >
            حذف الكل
          </button>
        </div>
      </div>,
      { duration: 8000 }
    );
  };

  /* ── Stats ── */
  const respondedCount = useMemo(() => comments.filter((c) => c.respondedAt).length, [comments]);
  const pendingCount = comments.length - respondedCount;

  /* ── Filtered view ── */
  const visibleComments = useMemo(() => {
    if (filters.status === "all") return comments;
    if (filters.status === "responded") return comments.filter((c) => c.respondedAt);
    return comments.filter((c) => !c.respondedAt);
  }, [comments, filters.status]);

  /* ────────────── RENDER ────────────── */
  return (
    <div className="min-h-full bg-background" dir="rtl">

      {/* ── Top Bar ── */}
      <div className="bg-card border-b border-border sticky top-0 z-20 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-3 flex items-center gap-3">
          <button
            onClick={() => navigate("/unified-comments")}
            className="p-2 text-muted-foreground hover:text-petrol hover:bg-petrol/5 rounded-xl transition-colors"
            title="رجوع"
            aria-label="رجوع إلى قائمة المنشورات"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">تعليقات المنشور</h1>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{postId}</p>
          </div>
          <button
            onClick={() => navigate(inCompany(`/posts/${postId}/settings`, companyId))}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-petrol border border-petrol/30 rounded-xl hover:bg-petrol/5 transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            الإعدادات
          </button>
          <button
            onClick={() => fetchComments(true)}
            disabled={refreshing}
            aria-label="تحديث التعليقات"
            className="p-2 text-muted-foreground hover:text-petrol hover:bg-petrol/5 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 pb-24 md:pb-6 space-y-5">

        {/* ── Stats Row ── */}
        {!loading && comments.length > 0 && (
          <div className="grid grid-cols-3 rounded-xl border border-border/70 bg-card">
            <div className="border-s border-border/70 px-4 py-3 text-center first:border-s-0">
              <p className="text-xl font-semibold tabular-nums text-foreground">{comments.length}</p>
              <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">إجمالي</p>
            </div>
            <div className="border-s border-border/70 px-4 py-3 text-center">
              <p className="text-xl font-semibold tabular-nums text-success">{respondedCount}</p>
              <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">تم الرد</p>
            </div>
            <div className="border-s border-border/70 px-4 py-3 text-center">
              <p className="text-xl font-semibold tabular-nums text-persimmon">{pendingCount}</p>
              <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">انتظار</p>
            </div>
          </div>
        )}

        {/* ── Filter & Bulk Toolbar ── */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5">
          {/* Filter tabs */}
          <div className="flex items-center gap-1 bg-muted rounded-xl p-1 flex-shrink-0">
            {[
              { val: "all", label: "الكل" },
              { val: "pending", label: "انتظار" },
              { val: "responded", label: "تم الرد" },
            ].map(({ val, label }) => (
              <button
                key={val}
                onClick={() => setFilters((f) => ({ ...f, status: val }))}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  filters.status === val
                    ? "bg-card text-petrol shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Select All */}
          {comments.length > 0 && (
            <label className="flex items-center gap-2 cursor-pointer text-xs text-foreground font-medium select-none">
              <input
                type="checkbox"
                checked={selectedComments.length === comments.length && comments.length > 0}
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded accent-petrol border-border focus:ring-petrol"
              />
              تحديد الكل ({comments.length})
            </label>
          )}

          {/* Bulk Delete */}
          {selectedComments.length > 0 && (
            <button
              onClick={handleBulkDelete}
              disabled={deletingBulk}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-destructive hover:bg-destructive text-white rounded-xl transition-colors shadow-sm"
            >
              <Trash2 className="w-3.5 h-3.5" />
              حذف {selectedComments.length} محدد
            </button>
          )}

          <div className="me-auto hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
            <Filter className="w-3.5 h-3.5" />
            <span>{visibleComments.length} نتيجة</span>
          </div>
        </div>

        {/* ── Comments List ── */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="w-12 h-12 rounded-full border-4 border-petrol/20 border-t-petrol animate-spin" />
            <p className="text-muted-foreground font-medium text-sm">جاري تحميل التعليقات...</p>
          </div>
        ) : visibleComments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="w-16 h-16 rounded-xl bg-muted flex items-center justify-center">
              <MessageSquare className="w-8 h-8 text-muted-foreground" />
            </div>
            <div className="text-center">
              <p className="font-bold text-foreground text-base">
                {filters.status === "all" ? "لا توجد تعليقات بعد" : "لا توجد تعليقات في هذه الفئة"}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {filters.status === "all"
                  ? "ستظهر التعليقات هنا عندما يتفاعل الجمهور مع المنشور"
                  : "جرّب فلتراً مختلفاً"}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {visibleComments.map((comment) => (
              <CommentCard
                key={comment.id}
                comment={comment}
                selected={selectedComments.includes(comment.id)}
                onToggleSelect={() => toggleSelect(comment.id)}
                onDelete={removeComment}
                onReplySent={() => fetchComments(true)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PostComments;
