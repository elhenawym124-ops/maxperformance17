import type { ReactNode } from "react";
import { tiktokPrivacyLabel } from "./publishingUtils";

export interface CreatorInfoState {
  loading: boolean;
  options: string[];
  error: string;
  nickname?: string | null;
  displayName?: string | null;
  commentDisabled?: boolean;
  duetDisabled?: boolean;
  stitchDisabled?: boolean;
  maxVideoPostDurationSec?: number | null;
  directPostAudited?: boolean;
}

export interface TikTokPostSettings {
  mode?: "DRAFT" | "DIRECT";
  privacyLevel: string;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
  adContent: boolean;
  brandOrganic: boolean;
  brandContent: boolean;
}

export const defaultTikTokPostSettings = (): TikTokPostSettings => ({
  privacyLevel: "",
  allowComment: false,
  allowDuet: false,
  allowStitch: false,
  adContent: false,
  brandOrganic: false,
  brandContent: false,
});

export const tiktokPostMode = (
  settings: TikTokPostSettings | undefined,
  info: CreatorInfoState | undefined,
): "DRAFT" | "DIRECT" => {
  if (settings?.mode === "DRAFT" || settings?.mode === "DIRECT") {
    return settings.mode;
  }
  return info?.directPostAudited === true ? "DIRECT" : "DRAFT";
};

function ToggleRow({
  checked,
  disabled = false,
  onChange,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex min-h-9 items-center gap-2 text-xs ${
        disabled
          ? "cursor-not-allowed text-muted-foreground opacity-60"
          : "cursor-pointer text-foreground"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 shrink-0 rounded border-border accent-petrol disabled:cursor-not-allowed"
      />
      {children}
    </label>
  );
}

interface TikTokPostFieldsProps {
  targets: { ref: string; name: string }[];
  states: Record<string, CreatorInfoState>;
  values: Record<string, TikTokPostSettings>;
  onChange: (ref: string, next: TikTokPostSettings) => void;
  videoUrl?: string | null;
  onVideoDuration?: (seconds: number) => void;
}

const selectClass =
  "mt-1 w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";

const modeClass = (active: boolean) =>
  `flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors ${
    active
      ? "border-petrol bg-petrol/10 text-petrol"
      : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
  }`;

export default function TikTokPostFields({
  targets,
  states,
  values,
  onChange,
  videoUrl,
  onVideoDuration,
}: TikTokPostFieldsProps) {
  if (targets.length === 0) return null;

  return (
    <div className="space-y-4 border-t border-border/70 pt-3">
      {targets.map((item) => {
        const info = states[item.ref];
        const current = values[item.ref] || defaultTikTokPostSettings();
        const selectId = `tiktok-privacy-${item.ref}`;
        const accountName = info?.nickname || info?.displayName || item.name || item.ref;
        const mode = tiktokPostMode(current, info);
        const isDraft = mode === "DRAFT";
        const paidDisabled = current.privacyLevel === "SELF_ONLY";
        const notAudited = !isDraft && info?.directPostAudited !== true;
        const update = (patch: Partial<TikTokPostSettings>) =>
          onChange(item.ref, { ...current, ...patch });

        return (
          <div key={item.ref} className="space-y-2 border-t border-border/70 pt-3 first:border-t-0 first:pt-0">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-foreground">الحساب</span>
              <span className="min-w-0 truncate text-xs text-muted-foreground">{accountName}</span>
            </div>

            {!info || info.loading ? (
              <p className="text-[11px] text-muted-foreground">جاري تحميل الإعدادات…</p>
            ) : info.error ? (
              <p className="text-[11px] text-destructive">{info.error}</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-1" role="radiogroup" aria-label="طريقة النشر">
                  <label className={modeClass(isDraft)}>
                    <input
                      type="radio"
                      name={`tiktok-mode-${item.ref}`}
                      checked={isDraft}
                      onChange={() => update({ mode: "DRAFT" })}
                      className="h-3.5 w-3.5 accent-petrol"
                    />
                    مسودة في تيك توك
                  </label>
                  <label className={modeClass(!isDraft)}>
                    <input
                      type="radio"
                      name={`tiktok-mode-${item.ref}`}
                      checked={!isDraft}
                      onChange={() => update({ mode: "DIRECT" })}
                      className="h-3.5 w-3.5 accent-petrol"
                    />
                    نشر مباشر
                  </label>
                </div>

                {isDraft ? (
                  <p className="text-[11px] text-muted-foreground">
                    هيوصلك إشعار في تطبيق تيك توك تكمّل منه النشر وتكتب الوصف
                  </p>
                ) : (
                  <>
                    {notAudited && (
                      <p className="text-[11px] text-muted-foreground">
                        للحسابات الخاصة وبخصوصية "أنا فقط" بس، لحد موافقة TikTok
                      </p>
                    )}
                    <div>
                      <label htmlFor={selectId} className="block text-xs font-medium text-foreground">
                        خصوصية TikTok
                      </label>
                      <select
                        id={selectId}
                        value={current.privacyLevel}
                        onChange={(event) => {
                          const privacyLevel = event.target.value;
                          update({
                            privacyLevel,
                            ...(privacyLevel === "SELF_ONLY" ? { brandContent: false } : {}),
                          });
                        }}
                        className={selectClass}
                      >
                        <option value="">اختر الخصوصية</option>
                        {info.options.map((option) => (
                          <option
                            key={option}
                            value={option}
                            disabled={option === "SELF_ONLY" && current.brandContent}
                          >
                            {tiktokPrivacyLabel(option)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <ToggleRow
                        checked={current.allowComment}
                        disabled={Boolean(info.commentDisabled)}
                        onChange={(checked) => update({ allowComment: checked })}
                      >
                        السماح بالتعليقات
                      </ToggleRow>
                      <ToggleRow
                        checked={current.allowDuet}
                        disabled={Boolean(info.duetDisabled)}
                        onChange={(checked) => update({ allowDuet: checked })}
                      >
                        Duet
                      </ToggleRow>
                      <ToggleRow
                        checked={current.allowStitch}
                        disabled={Boolean(info.stitchDisabled)}
                        onChange={(checked) => update({ allowStitch: checked })}
                      >
                        Stitch
                      </ToggleRow>
                    </div>

                    <div className="space-y-1 border-t border-border/70 pt-2">
                      <ToggleRow
                        checked={current.adContent}
                        onChange={(checked) =>
                          update(
                            checked
                              ? { adContent: true }
                              : { adContent: false, brandOrganic: false, brandContent: false },
                          )
                        }
                      >
                        محتوى إعلاني
                      </ToggleRow>
                      {current.adContent && (
                        <div className="ps-5">
                          <ToggleRow
                            checked={current.brandOrganic}
                            onChange={(checked) => update({ brandOrganic: checked })}
                          >
                            <span className="leading-4">
                              <span className="block">علامتي التجارية</span>
                              <span className="block text-[10px] text-muted-foreground">
                                يظهر على الفيديو: {current.brandContent ? "شراكة مدفوعة" : "محتوى ترويجي"}
                              </span>
                            </span>
                          </ToggleRow>
                          <ToggleRow
                            checked={current.brandContent}
                            disabled={paidDisabled}
                            onChange={(checked) => update({ brandContent: checked })}
                          >
                            <span className="leading-4">
                              <span className="block">محتوى مدفوع</span>
                              <span className="block text-[10px] text-muted-foreground">
                                يظهر على الفيديو: شراكة مدفوعة
                              </span>
                            </span>
                          </ToggleRow>
                          {(paidDisabled || current.brandContent) && (
                            <p className="text-[10px] text-muted-foreground">
                              المحتوى المدفوع غير متاح مع خصوصية "أنا فقط"
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        );
      })}

      {videoUrl && (
        <div className="border-t border-border/70 pt-3">
          <video
            controls
            preload="metadata"
            src={videoUrl}
            onLoadedMetadata={(event) => onVideoDuration?.(event.currentTarget.duration)}
            className="mx-auto max-h-72 max-w-full rounded-md border border-border/70 bg-muted/40"
          />
        </div>
      )}
    </div>
  );
}
