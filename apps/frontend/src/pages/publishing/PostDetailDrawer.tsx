import { useEffect, useState } from "react";
import { Film, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import {
  updatePost,
  type SocialPost,
} from "../../services/socialPublishingService";
import {
  extractErrorMessage,
  formatDateTime,
  platformLabel,
  postStatusLabel,
  targetStatusLabel,
} from "./publishingUtils";
import { PostStatusPill, TargetStatusPill } from "./StatusPill";

interface PostDetailDrawerProps {
  post: SocialPost;
  onClose: () => void;
  onUpdated?: (post: SocialPost) => void;
}

const VIDEO_PATTERN = /\.(mp4|webm|mov|m4v)(\?|$)/i;
const EDITABLE = ["DRAFT", "SCHEDULED", "FAILED", "CANCELLED"];

const toLocalInput = (value: string | null): string => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-petrol focus:ring-1 focus:ring-petrol";

export default function PostDetailDrawer({
  post,
  onClose,
  onUpdated,
}: PostDetailDrawerProps) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(post.body);
  const [scheduledAt, setScheduledAt] = useState(toLocalInput(post.scheduledAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editable = EDITABLE.includes(post.status);

  useEffect(() => {
    setBody(post.body);
    setScheduledAt(toLocalInput(post.scheduledAt));
  }, [post]);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await updatePost(post.id, {
        body: body.trim(),
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
      });
      onUpdated?.(updated);
      setEditing(false);
      toast.success("تم تحديث المنشور");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تفاصيل المنشور"
      className="fixed inset-0 z-50"
    >
      <button
        type="button"
        aria-label="إغلاق"
        onClick={onClose}
        className="absolute inset-0 bg-foreground/30"
      />
      <div className="absolute inset-y-0 end-0 flex w-full max-w-md flex-col border-s border-border/70 bg-card">
        <header className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <PostStatusPill status={post.status} label={postStatusLabel(post)} />
              <span className="text-[11px] text-muted-foreground">
                <span className="font-mono tabular-nums">
                  {post.targets.length}
                </span>{" "}
                وجهة
              </span>
            </div>
            <p
              dir="ltr"
              className="mt-1 truncate text-start font-mono text-[10px] text-muted-foreground"
            >
              {post.id}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {editable && !editing && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex min-h-9 items-center gap-1 rounded border border-border/70 px-2 text-[10px] font-medium text-foreground hover:bg-muted"
              >
                <Pencil className="h-3 w-3" />
                تعديل
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-border/70 text-muted-foreground transition-colors active:scale-[0.97] hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="space-y-2 border-b border-border/70 px-4 py-3">
            {editing ? (
              <div className="space-y-2">
                <textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  rows={4}
                  className={`resize-y ${fieldClass}`}
                  placeholder="نص المنشور"
                />
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-foreground" htmlFor="post-schedule">
                    موعد الجدولة (اتركه فارغاً للمسودة)
                  </label>
                  <input
                    id="post-schedule"
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(event) => setScheduledAt(event.target.value)}
                    className={fieldClass}
                  />
                </div>
                {error && <p className="text-[11px] text-destructive">{error}</p>}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void save()}
                    disabled={saving}
                    className="inline-flex min-h-9 items-center rounded bg-petrol px-3 text-[11px] font-semibold text-on-petrol hover:bg-petrol-hover disabled:opacity-50"
                  >
                    {saving ? "جاري الحفظ…" : "حفظ"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setBody(post.body);
                      setScheduledAt(toLocalInput(post.scheduledAt));
                      setError("");
                    }}
                    className="inline-flex min-h-9 items-center rounded border border-border/70 px-3 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <p className="whitespace-pre-wrap text-xs text-foreground">
                {post.body || "بدون نص"}
              </p>
            )}

            {post.linkUrl && (
              <a
                href={post.linkUrl}
                target="_blank"
                rel="noreferrer"
                dir="ltr"
                className="block truncate text-start font-mono text-[11px] text-petrol underline"
              >
                {post.linkUrl}
              </a>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span>
                الجدولة:{" "}
                <span className="text-foreground">
                  {formatDateTime(post.scheduledAt)}
                </span>
              </span>
              <span>
                النشر:{" "}
                <span className="text-foreground">
                  {formatDateTime(post.publishedAt)}
                </span>
              </span>
            </div>

            {post.mediaUrls.length > 0 && (
              <div className="flex gap-2 overflow-x-auto scrollbar-none">
                {post.mediaUrls.map((url, index) => (
                  <div
                    key={`${url}-${index}`}
                    className="h-14 w-14 shrink-0 overflow-hidden rounded border border-border/70 bg-muted/40"
                  >
                    {VIDEO_PATTERN.test(url) ? (
                      <div className="flex h-full w-full items-center justify-center">
                        <Film className="h-4 w-4 text-muted-foreground" />
                      </div>
                    ) : (
                      <img
                        src={url}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {post.targets.map((target) => (
            <div
              key={target.id}
              className="border-b border-border/70 px-4 py-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs text-foreground">
                    {platformLabel(target.platform)}
                    {target.targetName ? ` · ${target.targetName}` : ""}
                  </p>
                  <p
                    dir="ltr"
                    className="truncate text-start font-mono text-[10px] text-muted-foreground"
                  >
                    {target.targetRef}
                  </p>
                </div>
                <TargetStatusPill
                  status={target.status}
                  label={targetStatusLabel(target)}
                />
              </div>

              {target.errorMessage && (
                <p className="mt-1 break-words text-[11px] text-destructive">
                  {target.errorMessage}
                </p>
              )}

              <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                <span>
                  محاولات{" "}
                  <span className="font-mono tabular-nums">
                    {target.attempts}
                  </span>
                </span>
                {target.publishedAt && (
                  <span>{formatDateTime(target.publishedAt)}</span>
                )}
                {target.permalink && (
                  <a
                    href={target.permalink}
                    target="_blank"
                    rel="noreferrer"
                    dir="ltr"
                    className="font-mono text-petrol underline"
                  >
                    permalink
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
