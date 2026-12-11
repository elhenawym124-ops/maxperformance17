import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock, Loader2, Save, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export interface ChannelPolicy {
  channel: string | null;
  replyDelaySeconds: number;
  humanPauseMinutes: number;
  followUpMinutes: number;
  workingHoursEnabled: boolean;
  workingHours: Record<string, { enabled: boolean; start: string | null; end: string | null } | string> | null;
  timezone: string;
  isOpenNow?: boolean;
  /** API flag: the channel overrides the default reply timing. */
  isCustom?: boolean;
}

export const POLICY_DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
export const POLICY_TIMEZONE_FALLBACK = "Africa/Cairo";

export function readDayWindow(workingHours: ChannelPolicy["workingHours"]) {
  if (!workingHours) return { days: [] as string[], start: "09:00", end: "18:00", timezone: POLICY_TIMEZONE_FALLBACK };
  const days = POLICY_DAYS.filter((day) => {
    const entry = workingHours[day];
    return Boolean(entry && typeof entry === "object" && entry.enabled);
  });
  const firstWindow = POLICY_DAYS.map((day) => workingHours[day]).find(
    (entry) => entry && typeof entry === "object" && entry.start && entry.end
  ) as { start?: string; end?: string } | undefined;
  const storedTimezone = typeof workingHours["timezone"] === "string" && workingHours["timezone"].trim()
    ? workingHours["timezone"]
    : POLICY_TIMEZONE_FALLBACK;
  return {
    days,
    start: firstWindow?.start || "09:00",
    end: firstWindow?.end || "18:00",
    timezone: storedTimezone,
  };
}

export function buildWorkingHours(days: string[], start: string, end: string, timezone: string) {
  const payload: Record<string, unknown> = { timezone: timezone || POLICY_TIMEZONE_FALLBACK };
  POLICY_DAYS.forEach((day) => {
    payload[day] = { enabled: days.includes(day), start, end };
  });
  return payload as ChannelPolicy["workingHours"];
}

interface ChannelSettingsDialogProps {
  open: boolean;
  channelLabel: string;
  policy: ChannelPolicy | null;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    replyDelaySeconds: number;
    humanPauseMinutes: number;
    followUpMinutes: number;
    workingHoursEnabled: boolean;
    workingHours: ChannelPolicy["workingHours"];
  }) => void;
}

export default function ChannelSettingsDialog({
  open,
  channelLabel,
  policy,
  saving,
  onClose,
  onSave,
}: ChannelSettingsDialogProps) {
  const { t } = useTranslation();
  const [delay, setDelay] = useState(0);
  const [pause, setPause] = useState(0);
  const [followUp, setFollowUp] = useState(0);
  const [hoursEnabled, setHoursEnabled] = useState(false);
  const [days, setDays] = useState<string[]>([]);
  const [window_, setWindow] = useState({ start: "09:00", end: "18:00" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !policy) return;
    // Older/partial policy rows omit fields - never hand `undefined` to the
    // controlled inputs, it flips them to uncontrolled mid-session.
    setDelay(policy.replyDelaySeconds ?? 0);
    setPause(policy.humanPauseMinutes ?? 0);
    setFollowUp(policy.followUpMinutes ?? 0);
    setHoursEnabled(Boolean(policy.workingHoursEnabled));
    const window = readDayWindow(policy.workingHours);
    setDays(window.days);
    setWindow({ start: window.start, end: window.end });
    setError(null);
  }, [open, policy]);

  const clamp = (value: string, max: number) => {
    const next = Number(value);
    return Math.min(Math.max(Number.isFinite(next) ? Math.round(next) : 0, 0), max);
  };

  const toggleDay = (day: string) => {
    setDays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day]));
  };

  const handleSave = () => {
    if (hoursEnabled && days.length === 0) {
      setError(t("aiHub.channelRouting.pickOneDay", "اختر يوم واحد على الأقل"));
      return;
    }
    setError(null);
    onSave({
      replyDelaySeconds: delay,
      humanPauseMinutes: pause,
      followUpMinutes: followUp,
      workingHoursEnabled: hoursEnabled,
      workingHours: buildWorkingHours(days, window_.start, window_.end, policy?.timezone || POLICY_TIMEZONE_FALLBACK),
    });
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Timer className="size-4 text-primary" />
            {channelLabel}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="channel-reply-delay" className="text-xs font-medium text-muted-foreground">
                {t("aiHub.channelRouting.replyDelay", "تأخير الرد")}
              </label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="channel-reply-delay"
                  type="number"
                  min={0}
                  max={120}
                  inputMode="numeric"
                  value={delay}
                  onChange={(event) => setDelay(clamp(event.target.value, 120))}
                  className="h-9 tabular-nums"
                />
                <span className="text-xs text-muted-foreground whitespace-nowrap">{t("aiHub.channelRouting.seconds", "ثانية")}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="channel-human-pause" className="text-xs font-medium text-muted-foreground">
                {t("aiHub.channelRouting.humanPause", "التوقف بعد رد بشري")}
              </label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="channel-human-pause"
                  type="number"
                  min={0}
                  max={10080}
                  inputMode="numeric"
                  value={pause}
                  onChange={(event) => setPause(clamp(event.target.value, 10080))}
                  className="h-9 tabular-nums"
                />
                <span className="text-xs text-muted-foreground whitespace-nowrap">{t("aiHub.channelRouting.minutes", "دقيقة")}</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="channel-follow-up" className="text-xs font-medium text-muted-foreground">
              {t("aiHub.channelRouting.followUp", "رجوع الوكيل لو محدش رد")}
            </label>
            <div className="flex items-center gap-1.5">
              <Input
                id="channel-follow-up"
                type="number"
                min={0}
                max={1440}
                inputMode="numeric"
                value={followUp}
                onChange={(event) => setFollowUp(clamp(event.target.value, 1440))}
                className="h-9 w-24 tabular-nums"
              />
              <span className="text-xs text-muted-foreground whitespace-nowrap">{t("aiHub.channelRouting.minutes", "دقيقة")}</span>
              {followUp === 0 && (
                <span className="text-[11px] text-muted-foreground">
                  {t("aiHub.channelRouting.followUpOff", "ما يرجعش قبل نهاية التوقف")}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-3 border-t border-border/70 pt-3">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-medium">
                <Clock className="size-4 text-muted-foreground" />
                {t("aiHub.channelRouting.workingHours", "الرد في ساعات العمل فقط")}
              </span>
              <Switch
                id="channel-working-hours"
                checked={hoursEnabled}
                onCheckedChange={(checked) => {
                  setHoursEnabled(checked);
                  if (checked && days.length === 0) setDays([...POLICY_DAYS]);
                }}
              />
            </div>
            {hoursEnabled && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {POLICY_DAYS.map((day) => {
                    const active = days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDay(day)}
                        className={`h-7 rounded-md border px-2.5 text-xs font-medium transition active:scale-[0.97] ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {t(`aiHub.channelRouting.days.${day}`)}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{t("aiHub.channelRouting.from", "من")}</span>
                  <Input
                    type="time"
                    dir="ltr"
                    value={window_.start}
                    onChange={(event) => setWindow((prev) => ({ ...prev, start: event.target.value }))}
                    className="w-[120px] font-mono tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">{t("aiHub.channelRouting.to", "إلى")}</span>
                  <Input
                    type="time"
                    dir="ltr"
                    value={window_.end}
                    onChange={(event) => setWindow((prev) => ({ ...prev, end: event.target.value }))}
                    className="w-[120px] font-mono tabular-nums"
                  />
                </div>
              </>
            )}
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
            {t("common.cancel", "إلغاء")}
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {t("aiHub.channelRouting.save", "حفظ")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
