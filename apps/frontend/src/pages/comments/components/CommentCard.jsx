import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  User,
  CheckCircle,
  CheckCheck,
  Clock,
  Trash2,
  Send,
  ChevronDown,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";
import { useCommentService } from "../useCommentService";
import CommentReplyBox from "./CommentReplyBox";

const dtf = new Intl.DateTimeFormat("ar-EG", { dateStyle: "short", timeStyle: "short" });

function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
}

function Avatar({ name }) {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-petrol-tint text-xs font-semibold text-petrol">
      {initials(name) || <User className="h-4 w-4" />}
    </div>
  );
}

function CommentCard({ comment, selected, onToggleSelect, onDelete, onUpdate }) {
  const { t } = useTranslation();
  const { service } = useCommentService();
  const [showReply, setShowReply] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [comment.attachmentUrl]);

  const responded = !!comment.respondedAt;
  const reason = comment.filterReason;
  const canToggleHidden = reason !== "removed" && !reason?.startsWith("delete:");

  const filterLabel = () => {
    if (reason === "removed") return t("postComments.filterRemoved");
    if (reason?.startsWith("delete:")) {
      return t("postComments.filterDeleted", { word: reason.slice("delete:".length).trim() });
    }
    if (reason?.startsWith("hide:")) {
      return t("postComments.filterHiddenAuto", { word: reason.slice("hide:".length).trim() });
    }
    return t("postComments.filterHidden");
  };

  const replyTitle = () => {
    if (comment.repliedBy === "ai") return t("postComments.byAi");
    if (comment.repliedBy === "fixed") return t("postComments.byFixed");
    if (comment.repliedBy === "staff") return t("postComments.byStaff");
    if (comment.repliedBy === "facebook") return t("postComments.byFacebook");
    return t("postComments.replyDefault");
  };

  const deleteNow = async () => {
    setDeleting(true);
    try {
      const result = await service.deleteFacebookComment(comment.id);
      if (result?.success === false) {
        toast.error(result?.error || t("postComments.deleteError"));
        return;
      }
      toast.success(t("postComments.deletedOne"));
      onDelete?.(comment.id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const confirmDelete = () => {
    if (deleting) return;
    toast(
      <div className="text-start" dir="rtl">
        <p className="mb-1 font-bold text-foreground">{t("postComments.deleteConfirmTitle")}</p>
        <p className="mb-3 text-sm text-muted-foreground">{t("postComments.deleteConfirmNote")}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => toast.dismiss()}
            className="h-9 rounded-lg bg-muted px-3 text-sm text-foreground"
          >
            {t("postComments.cancel")}
          </button>
          <button
            type="button"
            onClick={() => {
              toast.dismiss();
              deleteNow();
            }}
            className="h-9 rounded-lg border border-border/70 px-3 text-sm font-bold text-destructive"
          >
            {t("postComments.delete")}
          </button>
        </div>
      </div>,
      { duration: 8000 }
    );
  };

  const toggleHidden = async () => {
    if (toggling) return;
    setToggling(true);
    try {
      const result = await service.setCommentHidden(comment.id, !comment.isFiltered);
      if (result?.data) onUpdate?.(result.data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setToggling(false);
    }
  };

  return (
    <div
      className={`border-b border-border/70 last:border-b-0 ${
        selected ? "bg-petrol-tint" : ""
      } ${deleting ? "opacity-50" : ""}`}
    >
      <div className="flex items-start gap-2 px-3 pb-2 pt-3 sm:px-4">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="mt-1.5 h-4 w-4 shrink-0 cursor-pointer rounded border-border/70 accent-petrol"
        />
        <Avatar name={comment.senderName} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-foreground">
              {comment.senderName}
            </span>
            {comment.isFiltered ? (
              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                {filterLabel()}
              </span>
            ) : responded ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-success">
                <CheckCheck className="h-3 w-3" />
                {t("postComments.statusReplied")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-bold text-warning">
                <Clock className="h-3 w-3" />
                {t("postComments.statusPending")}
              </span>
            )}
            {comment.parentId && (
              <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                {t("postComments.replyInComment")}
              </span>
            )}
          </div>
          {comment.createdTime && (
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {dtf.format(new Date(comment.createdTime))}
            </p>
          )}
        </div>
      </div>

      <div className="px-3 pb-3 sm:px-4">
        {comment.message ? (
          <p className="whitespace-pre-wrap break-words text-sm text-foreground">
            {comment.message}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t("postComments.picture")}</p>
        )}
        {comment.attachmentUrl &&
          (imgFailed ? (
            <a
              href={comment.attachmentUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-xs font-bold text-petrol underline"
            >
              {t("postComments.openAttachment")}
            </a>
          ) : (
            <a href={comment.attachmentUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block">
              <img
                src={comment.attachmentUrl}
                alt={t("postComments.attachment")}
                loading="lazy"
                onError={() => setImgFailed(true)}
                className="max-h-40 max-w-full rounded-lg border border-border/70 object-cover"
              />
            </a>
          ))}
      </div>

      {comment.response && (
        <div className="border-t border-border/70 px-3 py-3 sm:px-4">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-petrol">
            <CheckCircle className="h-3.5 w-3.5" />
            {replyTitle()}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
            {comment.response}
          </p>
          {comment.respondedAt && (
            <p className="mt-1 text-[10px] text-muted-foreground">
              {dtf.format(new Date(comment.respondedAt))}
            </p>
          )}
        </div>
      )}

      {comment.replyError && (
        <div className="border-t border-border/70 px-3 py-2 sm:px-4">
          <p
            role={responded ? undefined : "alert"}
            className={`text-xs ${responded ? "text-warning" : "text-destructive"}`}
          >
            {comment.replyError}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-2 sm:px-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={confirmDelete}
            disabled={deleting}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-medium text-destructive transition-colors hover:bg-muted"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("postComments.delete")}
          </button>
          {canToggleHidden && (
            <button
              type="button"
              onClick={toggleHidden}
              disabled={toggling}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              {comment.isFiltered ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {comment.isFiltered ? t("postComments.show") : t("postComments.hide")}
            </button>
          )}
        </div>

        {!responded && !comment.isFiltered && (
          <button
            type="button"
            onClick={() => setShowReply((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
              showReply ? "border border-border/70 bg-muted text-foreground" : "bg-petrol text-on-petrol"
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            {showReply ? t("postComments.cancel") : t("postComments.reply")}
            <ChevronDown
              className={`h-3 w-3 transition-transform ${showReply ? "rotate-180" : ""}`}
            />
          </button>
        )}
      </div>

      {showReply && !responded && !comment.isFiltered && (
        <div className="border-t border-border/70 px-3 py-3 sm:px-4">
          <CommentReplyBox commentId={comment.id} onUpdated={onUpdate} />
        </div>
      )}
    </div>
  );
}

export default CommentCard;
