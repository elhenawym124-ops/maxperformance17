import type {
  PlatformBlock,
  PlatformKey,
  PublishTarget,
} from "../../services/socialPublishingService";
import { platformLabel, targetKey } from "./publishingUtils";

interface TargetsPickerProps {
  blocks: PlatformBlock[];
  loading: boolean;
  selectedKeys: string[];
  onToggle: (platform: PlatformKey, target: PublishTarget, checked: boolean) => void;
}

export default function TargetsPicker({
  blocks,
  loading,
  selectedKeys,
  onToggle,
}: TargetsPickerProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-foreground">قنوات النشر</span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {selectedKeys.length}
        </span>
      </div>

      {loading && (
        <p className="mt-2 text-xs text-muted-foreground">جاري تحميل القنوات…</p>
      )}

      {!loading && blocks.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">لا توجد قنوات متاحة</p>
      )}

      {!loading && blocks.length > 0 && (
        <div className="mt-1 max-h-72 overflow-y-auto">
          {blocks.map((block, blockIndex) => (
            <div
              key={block.platform}
              className={blockIndex > 0 ? "border-t border-border/70 pt-2" : "pt-1"}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  {platformLabel(block.platform)}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {block.targets.length}
                </span>
              </div>

              {!block.available && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {block.reason || "غير متاح"}
                </p>
              )}

              {block.available && block.targets.length === 0 && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  لا توجد وجهات
                </p>
              )}

              {block.available &&
                block.targets.map((target) => {
                  const key = targetKey(block.platform, target.ref);
                  const checked = selectedKeys.includes(key);
                  return (
                    <label
                      key={key}
                      className="flex min-h-10 cursor-pointer items-center gap-2 py-1"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          onToggle(block.platform, target, event.target.checked)
                        }
                        className="h-4 w-4 shrink-0 rounded border-border accent-petrol"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs text-foreground">
                          {target.name}
                        </span>
                        {target.detail && (
                          <span
                            dir="ltr"
                            className="block truncate text-end font-mono text-[10px] text-muted-foreground"
                          >
                            {target.detail}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
