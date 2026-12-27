import { tiktokPrivacyLabel } from "./publishingUtils";

export interface CreatorInfoState {
  loading: boolean;
  options: string[];
  error: string;
}

interface TikTokPrivacyFieldsProps {
  targets: { ref: string; name: string }[];
  states: Record<string, CreatorInfoState>;
  values: Record<string, string>;
  onChange: (ref: string, value: string) => void;
}

const selectClass =
  "mt-1 w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";

export default function TikTokPrivacyFields({
  targets,
  states,
  values,
  onChange,
}: TikTokPrivacyFieldsProps) {
  if (targets.length === 0) return null;

  return (
    <div className="space-y-3 border-t border-border/70 pt-3">
      {targets.map((item) => {
        const info = states[item.ref];
        const selectId = `tiktok-privacy-${item.ref}`;
        return (
          <div key={item.ref}>
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor={selectId}
                className="text-xs font-medium text-foreground"
              >
                خصوصية TikTok
              </label>
              {targets.length > 1 && (
                <span className="truncate text-[11px] text-muted-foreground">
                  {item.name}
                </span>
              )}
            </div>
            {!info || info.loading ? (
              <p className="mt-1 text-[11px] text-muted-foreground">
                جاري تحميل الخيارات…
              </p>
            ) : info.error ? (
              <p className="mt-1 text-[11px] text-destructive">
                {info.error}
              </p>
            ) : (
              <select
                id={selectId}
                value={values[item.ref] || ""}
                onChange={(event) => onChange(item.ref, event.target.value)}
                className={selectClass}
              >
                <option value="">اختر الخصوصية</option>
                {info.options.map((option) => (
                  <option key={option} value={option}>
                    {tiktokPrivacyLabel(option)}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      })}
    </div>
  );
}
