import { useEffect, useRef, useState } from "react";
import { CalendarClock, Send } from "lucide-react";
import { toast } from "sonner";
import {
  createPost,
  getTikTokCreatorInfo,
  type PlatformBlock,
  type PlatformKey,
} from "../../services/socialPublishingService";
import {
  defaultScheduleValue,
  extractErrorMessage,
  targetKey,
} from "./publishingUtils";
import MediaField from "./MediaField";
import ScheduleFields from "./ScheduleFields";
import TikTokPrivacyFields, {
  type CreatorInfoState,
} from "./TikTokPrivacyFields";
import TargetsPicker from "./TargetsPicker";

interface SelectedTarget {
  platform: PlatformKey;
  ref: string;
  name: string;
}

interface ComposerCardProps {
  blocks: PlatformBlock[];
  targetsLoading: boolean;
  initialPlatform?: PlatformKey | null;
  initialMedia?: string[];
  initialBody?: string;
  onCreated: () => void;
}

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";

export default function ComposerCard({
  blocks,
  targetsLoading,
  initialPlatform = null,
  initialMedia = [],
  initialBody = "",
  onCreated,
}: ComposerCardProps) {
  const [body, setBody] = useState(initialBody);
  const [linkUrl, setLinkUrl] = useState("");
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [selected, setSelected] = useState<SelectedTarget[]>([]);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledAt, setScheduledAt] = useState(defaultScheduleValue());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [creatorInfoByRef, setCreatorInfoByRef] = useState<
    Record<string, CreatorInfoState>
  >({});
  const [privacyByRef, setPrivacyByRef] = useState<Record<string, string>>({});
  const requestedTikTokRefs = useRef(new Set<string>());
  const mountedRef = useRef(true);

  const selectedTikTok = selected.filter(
    (item) => item.platform === "TIKTOK",
  );
  const selectedTikTokKey = selectedTikTok.map((item) => item.ref).join("|");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedTikTokKey) return;
    selectedTikTokKey.split("|").forEach((ref) => {
      if (!ref || requestedTikTokRefs.current.has(ref)) return;
      requestedTikTokRefs.current.add(ref);
      setCreatorInfoByRef((prev) => ({
        ...prev,
        [ref]: { loading: true, options: [], error: "" },
      }));
      getTikTokCreatorInfo(ref)
        .then((info) => {
          if (!mountedRef.current) return;
          setCreatorInfoByRef((prev) => ({
            ...prev,
            [ref]: {
              loading: false,
              options: Array.isArray(info?.privacyLevelOptions)
                ? info.privacyLevelOptions
                : [],
              error: "",
            },
          }));
        })
        .catch((err) => {
          if (!mountedRef.current) return;
          requestedTikTokRefs.current.delete(ref);
          setCreatorInfoByRef((prev) => ({
            ...prev,
            [ref]: {
              loading: false,
              options: [],
              error: extractErrorMessage(err),
            },
          }));
        });
    });
  }, [selectedTikTokKey]);

  const initialMediaKey = initialMedia.join("|");

  useEffect(() => {
    if (!initialMediaKey) return;
    const urls = initialMediaKey.split("|").filter(Boolean);
    setMediaUrls((prev) => (prev.length ? prev : urls));
  }, [initialMediaKey]);

  useEffect(() => {
    if (initialBody) setBody(initialBody);
  }, [initialBody]);

  useEffect(() => {
    if (!initialPlatform || targetsLoading) return;
    const block = blocks.find(
      (item) =>
        item.platform === initialPlatform &&
        item.available &&
        item.targets.length > 0,
    );
    if (!block) return;
    const first = block.targets[0];
    if (!first) return;
    setSelected((prev) =>
      prev.length
        ? prev
        : [{ platform: block.platform, ref: first.ref, name: first.name }],
    );
  }, [blocks, initialPlatform, targetsLoading]);

  const hasContent = body.trim().length > 0 || mediaUrls.length > 0;
  const tiktokNeedsPrivacy = selected.some(
    (item) =>
      item.platform === "TIKTOK" && !(privacyByRef[item.ref] || "").trim(),
  );

  const hint = !hasContent
    ? "أضف نص المنشور أو مرفقاً"
    : selected.length === 0
      ? "اختر قناة نشر واحدة على الأقل"
      : tiktokNeedsPrivacy
        ? "اختر خصوصية منشور TikTok"
        : scheduleEnabled && !scheduledAt
          ? "حدد موعد الجدولة"
          : "";

  const disabled = Boolean(hint) || submitting;
  const showHint = Boolean(hint) && (attempted || hasContent || selected.length > 0);

  const toggleTarget = (
    platform: PlatformKey,
    target: { ref: string; name: string },
    checked: boolean,
  ) => {
    const key = targetKey(platform, target.ref);
    setSelected((prev) =>
      checked
        ? [
            ...prev.filter(
              (item) => targetKey(item.platform, item.ref) !== key,
            ),
            { platform, ref: target.ref, name: target.name },
          ]
        : prev.filter((item) => targetKey(item.platform, item.ref) !== key),
    );
    if (platform === "TIKTOK" && !checked) {
      setPrivacyByRef((prev) => {
        if (!(target.ref in prev)) return prev;
        const next = { ...prev };
        delete next[target.ref];
        return next;
      });
    }
  };

  const resetForm = () => {
    setBody("");
    setLinkUrl("");
    setMediaUrls([]);
    setSelected([]);
    setPrivacyByRef({});
    setScheduleEnabled(false);
    setScheduledAt(defaultScheduleValue());
    setError("");
    setAttempted(false);
  };

  const submit = async (mode: "now" | "schedule" | "draft") => {
    setAttempted(true);
    if (mode === "schedule" && !scheduleEnabled) {
      setScheduleEnabled(true);
      setError("فعّل الجدولة وحدد الموعد");
      return;
    }
    if (!hasContent) {
      setError("أضف نص المنشور أو مرفقاً");
      return;
    }
    if (selected.length === 0) {
      setError("اختر قناة نشر واحدة على الأقل");
      return;
    }
    if (tiktokNeedsPrivacy) {
      setError("اختر خصوصية منشور TikTok");
      return;
    }

    let scheduledIso: string | null = null;
    if (mode === "schedule") {
      const date = new Date(scheduledAt);
      if (!scheduledAt || Number.isNaN(date.getTime())) {
        setError("حدد موعد جدولة صحيح");
        return;
      }
      scheduledIso = date.toISOString();
    }

    setSubmitting(true);
    setError("");
    try {
      await createPost({
        body: body.trim(),
        linkUrl: linkUrl.trim() ? linkUrl.trim() : null,
        mediaUrls,
        scheduledAt: scheduledIso,
        status: mode === "draft" ? "DRAFT" : undefined,
        targets: selected.map((item) => ({
          platform: item.platform,
          ref: item.ref,
          name: item.name,
          ...(item.platform === "TIKTOK"
            ? { privacyLevel: privacyByRef[item.ref] }
            : {}),
        })),
      });

      if (mode === "now") {
        toast.success("تم إرسال المنشور للنشر");
      } else if (mode === "draft") {
        toast.success("تم حفظ المسودة");
      } else {
        toast.success("تم جدولة المنشور");
      }

      resetForm();
      onCreated();
    } catch (err) {
      setError(extractErrorMessage(err));
      toast.error(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="border-t border-border/70">
      <div className="grid lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-3 px-4 py-4 sm:px-5">
          <div>
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="publishing-body"
                className="text-xs font-medium text-foreground"
              >
                نص المنشور
              </label>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {body.length}
              </span>
            </div>
            <textarea
              id="publishing-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={4}
              placeholder="اكتب نص المنشور"
              className={`mt-1 resize-y ${fieldClass}`}
            />
          </div>

          <div>
            <label
              htmlFor="publishing-link"
              className="text-xs font-medium text-foreground"
            >
              رابط
            </label>
            <input
              id="publishing-link"
              type="url"
              dir="ltr"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://"
              className={`mt-1 text-start font-mono ${fieldClass}`}
            />
          </div>

          <MediaField urls={mediaUrls} onChange={setMediaUrls} />
        </div>

        <div className="space-y-4 border-t border-border/70 px-4 py-4 sm:px-5 lg:border-s lg:border-t-0">
          <TargetsPicker
            blocks={blocks}
            loading={targetsLoading}
            selectedKeys={selected.map((item) =>
              targetKey(item.platform, item.ref),
            )}
            onToggle={toggleTarget}
          />
          <TikTokPrivacyFields
            targets={selectedTikTok}
            states={creatorInfoByRef}
            values={privacyByRef}
            onChange={(ref, value) =>
              setPrivacyByRef((prev) => ({ ...prev, [ref]: value }))
            }
          />
          <div className="border-t border-border/70 pt-3">
            <ScheduleFields
              enabled={scheduleEnabled}
              onEnabledChange={setScheduleEnabled}
              value={scheduledAt}
              onValueChange={setScheduledAt}
              minValue={defaultScheduleValue()}
              invalid={scheduleEnabled && !scheduledAt}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-border/70 px-4 py-3 sm:px-5">
        {(showHint || error) && (
          <p
            className={`mb-2 text-[11px] ${error ? "text-destructive" : "text-muted-foreground"}`}
          >
            {error || hint}
          </p>
        )}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => void submit("draft")}
            disabled={submitting}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-border/70 bg-card px-4 text-xs font-medium text-foreground transition-colors active:scale-[0.97] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            حفظ كمسودة
          </button>
          <button
            type="button"
            onClick={() => void submit("now")}
            disabled={disabled}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-petrol px-4 text-xs font-semibold text-on-petrol transition-colors active:scale-[0.97] hover:bg-petrol-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? "جاري الإرسال…" : "نشر الآن"}
          </button>
          <button
            type="button"
            onClick={() => void submit("schedule")}
            disabled={disabled || !scheduleEnabled}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-border/70 bg-card px-4 text-xs font-medium text-foreground transition-colors active:scale-[0.97] hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />
            جدولة
          </button>
        </div>
      </div>
    </section>
  );
}
