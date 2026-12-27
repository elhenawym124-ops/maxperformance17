import type { PlatformBlock, PlatformKey } from "../../services/socialPublishingService";
import MediaField from "./MediaField";
import ScheduleFields from "./ScheduleFields";
import TikTokPostFields, {
  type CreatorInfoState,
  type TikTokPostSettings,
} from "./TikTokPostFields";
import TargetsPicker from "./TargetsPicker";
import { defaultScheduleValue, targetKey } from "./publishingUtils";

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";

interface SelectedTarget {
  platform: PlatformKey;
  ref: string;
  name: string;
}

interface ComposerFormFieldsProps {
  body: string;
  onBodyChange: (value: string) => void;
  linkUrl: string;
  onLinkUrlChange: (value: string) => void;
  mediaUrls: string[];
  onMediaUrlsChange: (urls: string[]) => void;
  blocks: PlatformBlock[];
  targetsLoading: boolean;
  selected: SelectedTarget[];
  onToggleTarget: (
    platform: PlatformKey,
    target: { ref: string; name: string },
    checked: boolean,
  ) => void;
  selectedTikTok: { ref: string; name: string }[];
  creatorInfoByRef: Record<string, CreatorInfoState>;
  settingsByRef: Record<string, TikTokPostSettings>;
  onTikTokChange: (ref: string, next: TikTokPostSettings) => void;
  videoUrl: string | null;
  onVideoDuration: (seconds: number) => void;
  scheduleEnabled: boolean;
  onScheduleEnabledChange: (enabled: boolean) => void;
  scheduledAt: string;
  onScheduledAtChange: (value: string) => void;
}

export default function ComposerFormFields({
  body,
  onBodyChange,
  linkUrl,
  onLinkUrlChange,
  mediaUrls,
  onMediaUrlsChange,
  blocks,
  targetsLoading,
  selected,
  onToggleTarget,
  selectedTikTok,
  creatorInfoByRef,
  settingsByRef,
  onTikTokChange,
  videoUrl,
  onVideoDuration,
  scheduleEnabled,
  onScheduleEnabledChange,
  scheduledAt,
  onScheduledAtChange,
}: ComposerFormFieldsProps) {
  return (
    <div className="grid lg:grid-cols-[1.6fr_1fr]">
      <div className="space-y-3 px-4 py-4 sm:px-5">
        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="publishing-body" className="text-xs font-medium text-foreground">
              نص المنشور
            </label>
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {body.length}
            </span>
          </div>
          <textarea
            id="publishing-body"
            value={body}
            onChange={(event) => onBodyChange(event.target.value)}
            rows={4}
            placeholder="اكتب نص المنشور"
            className={`mt-1 resize-y ${fieldClass}`}
          />
        </div>

        <div>
          <label htmlFor="publishing-link" className="text-xs font-medium text-foreground">
            رابط
          </label>
          <input
            id="publishing-link"
            type="url"
            dir="ltr"
            value={linkUrl}
            onChange={(event) => onLinkUrlChange(event.target.value)}
            placeholder="https://"
            className={`mt-1 text-start font-mono ${fieldClass}`}
          />
        </div>

        <MediaField urls={mediaUrls} onChange={onMediaUrlsChange} />
      </div>

      <div className="space-y-4 border-t border-border/70 px-4 py-4 sm:px-5 lg:border-s lg:border-t-0">
        <TargetsPicker
          blocks={blocks}
          loading={targetsLoading}
          selectedKeys={selected.map((item) => targetKey(item.platform, item.ref))}
          onToggle={onToggleTarget}
        />
        <TikTokPostFields
          targets={selectedTikTok}
          states={creatorInfoByRef}
          values={settingsByRef}
          onChange={onTikTokChange}
          videoUrl={videoUrl}
          onVideoDuration={onVideoDuration}
        />
        <div className="border-t border-border/70 pt-3">
          <ScheduleFields
            enabled={scheduleEnabled}
            onEnabledChange={onScheduleEnabledChange}
            value={scheduledAt}
            onValueChange={onScheduledAtChange}
            minValue={defaultScheduleValue()}
            invalid={scheduleEnabled && !scheduledAt}
          />
        </div>
      </div>
    </div>
  );
}
