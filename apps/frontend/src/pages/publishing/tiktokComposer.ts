import {
  tiktokPostMode,
  type CreatorInfoState,
  type TikTokPostSettings,
} from "./TikTokPostFields";
import type {
  SocialPostTargetInput,
  TikTokPublishOptions,
} from "../../services/socialPublishingService";

export interface TikTokComposerEntry {
  ref: string;
  name: string;
  info?: CreatorInfoState;
  settings: TikTokPostSettings;
  mode: "DRAFT" | "DIRECT";
}

export function getTikTokEntries(
  targets: { ref: string; name: string }[],
  infoByRef: Record<string, CreatorInfoState>,
  settingsFor: (ref: string) => TikTokPostSettings,
): TikTokComposerEntry[] {
  return targets.map((item) => {
    const settings = settingsFor(item.ref);
    const info = infoByRef[item.ref];
    return {
      ref: item.ref,
      name: item.name,
      info,
      settings,
      mode: tiktokPostMode(settings, info),
    };
  });
}

export function getTikTokBlockReason(
  entries: TikTokComposerEntry[],
  videoDurationSec: number | null,
): string {
  if (entries.length === 0) return "";
  if (entries.some((entry) => !entry.info || entry.info.loading)) {
    return "جاري تحميل إعدادات TikTok";
  }
  if (entries.some((entry) => Boolean(entry.info?.error))) {
    return "تعذر تحميل إعدادات TikTok";
  }
  const overLimit = entries.find((entry) => {
    const max = entry.info?.maxVideoPostDurationSec;
    return (
      typeof max === "number" &&
      typeof videoDurationSec === "number" &&
      videoDurationSec > max
    );
  });
  if (overLimit) {
    const max = overLimit.info?.maxVideoPostDurationSec as number;
    return `مدة الفيديو تتجاوز حد TikTok (${Math.round(max)} ثانية)`;
  }
  const direct = entries.filter((entry) => entry.mode === "DIRECT");
  if (direct.some((entry) => !(entry.settings.privacyLevel || "").trim())) {
    return "اختر خصوصية منشور TikTok";
  }
  if (
    direct.some(
      (entry) =>
        entry.settings.adContent &&
        !entry.settings.brandOrganic &&
        !entry.settings.brandContent,
    )
  ) {
    return "اختر نوع المحتوى الإعلاني";
  }
  return "";
}

const emptyOptions: TikTokPublishOptions = {
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  brandOrganic: false,
  brandContent: false,
};

export function buildTikTokTarget(entry: TikTokComposerEntry): SocialPostTargetInput {
  if (entry.mode === "DRAFT") {
    return {
      platform: "TIKTOK",
      ref: entry.ref,
      name: entry.name,
      publishOptions: { ...emptyOptions, mode: "DRAFT" },
    };
  }
  return {
    platform: "TIKTOK",
    ref: entry.ref,
    name: entry.name,
    privacyLevel: entry.settings.privacyLevel,
    brandedContent: entry.settings.adContent,
    publishOptions: {
      mode: "DIRECT",
      allowComment: entry.settings.allowComment,
      allowDuet: entry.settings.allowDuet,
      allowStitch: entry.settings.allowStitch,
      brandOrganic: entry.settings.brandOrganic,
      brandContent: entry.settings.brandContent,
    },
  };
}
