import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  createPost,
  type PlatformBlock,
  type PlatformKey,
} from "../../services/socialPublishingService";
import {
  defaultScheduleValue,
  extractErrorMessage,
  findVideoUrl,
  targetKey,
} from "./publishingUtils";
import ComposerFooter from "./ComposerFooter";
import ComposerFormFields from "./ComposerFormFields";
import {
  buildTikTokTarget,
  getTikTokBlockReason,
  getTikTokEntries,
} from "./tiktokComposer";
import { useTikTokPostSettings } from "./useTikTokPostSettings";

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

  const selectedTikTok = selected.filter(
    (item) => item.platform === "TIKTOK",
  );
  const selectedTikTokKey = selectedTikTok.map((item) => item.ref).join("|");
  const videoUrl = findVideoUrl(mediaUrls);
  const {
    creatorInfoByRef,
    settingsByRef,
    setSettingsByRef,
    settingsFor,
    removeSettings,
    resetSettings,
    videoDurationSec,
    setVideoDurationSec,
  } = useTikTokPostSettings(selectedTikTokKey);

  const initialMediaKey = initialMedia.join("|");

  useEffect(() => {
    setVideoDurationSec(null);
  }, [videoUrl]);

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
  const tiktokEntries = getTikTokEntries(
    selectedTikTok,
    creatorInfoByRef,
    settingsFor,
  );
  const directTikTok = tiktokEntries.filter((entry) => entry.mode === "DIRECT");
  const tiktokHasPaid = directTikTok.some(
    (entry) => entry.settings.brandContent,
  );
  const tiktokBlockReason = getTikTokBlockReason(
    tiktokEntries,
    videoDurationSec,
  );
  const contentHint = !hasContent
    ? "أضف نص المنشور أو مرفقاً"
    : selected.length === 0
      ? "اختر قناة نشر واحدة على الأقل"
      : "";
  const hint =
    contentHint ||
    tiktokBlockReason ||
    (scheduleEnabled && !scheduledAt ? "حدد موعد الجدولة" : "");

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
      removeSettings(target.ref);
    }
  };

  const resetForm = () => {
    setBody("");
    setLinkUrl("");
    setMediaUrls([]);
    setSelected([]);
    resetSettings();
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
    if (tiktokBlockReason) {
      setError(tiktokBlockReason);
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
        targets: selected.map((item) => {
          if (item.platform !== "TIKTOK") {
            return {
              platform: item.platform,
              ref: item.ref,
              name: item.name,
            };
          }
          const entry = tiktokEntries.find((candidate) => candidate.ref === item.ref);
          return entry
            ? buildTikTokTarget(entry)
            : { platform: item.platform, ref: item.ref, name: item.name };
        }),
      });

      const allTikTokDrafts =
        tiktokEntries.length > 0 &&
        tiktokEntries.every((entry) => entry.mode === "DRAFT");
      if (mode === "now") {
        toast.success(
          allTikTokDrafts
            ? "تم إرسال المسودة، كمّل من تطبيق تيك توك"
            : tiktokEntries.length > 0
              ? "تم إرسال المنشور للنشر — ظهور الفيديو على TikTok قد يستغرق دقايق"
              : "تم إرسال المنشور للنشر",
        );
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
      <ComposerFormFields
        body={body}
        onBodyChange={setBody}
        linkUrl={linkUrl}
        onLinkUrlChange={setLinkUrl}
        mediaUrls={mediaUrls}
        onMediaUrlsChange={setMediaUrls}
        blocks={blocks}
        targetsLoading={targetsLoading}
        selected={selected}
        onToggleTarget={toggleTarget}
        selectedTikTok={selectedTikTok}
        creatorInfoByRef={creatorInfoByRef}
        settingsByRef={settingsByRef}
        onTikTokChange={(ref, next) =>
          setSettingsByRef((prev) => ({ ...prev, [ref]: next }))
        }
        videoUrl={videoUrl}
        onVideoDuration={setVideoDurationSec}
        scheduleEnabled={scheduleEnabled}
        onScheduleEnabledChange={setScheduleEnabled}
        scheduledAt={scheduledAt}
        onScheduledAtChange={setScheduledAt}
      />
      <ComposerFooter
        showConsent={directTikTok.length > 0}
        paidConsent={tiktokHasPaid}
        showHint={showHint}
        error={error}
        hint={hint}
        submitting={submitting}
        disabled={disabled}
        scheduleEnabled={scheduleEnabled}
        onSubmit={(mode) => void submit(mode)}
      />
    </section>
  );
}
