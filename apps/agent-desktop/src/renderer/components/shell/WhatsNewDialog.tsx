import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { getReleaseNotesForVersion, type ReleaseHighlight } from '@/lib/releaseNotes';
import { cn } from '@/lib/cn';

interface WhatsNewDialogProps {
  open: boolean;
  version: string;
  onClose: () => void;
}

const TAG_STYLES: Record<ReleaseHighlight['tag'], string> = {
  جديد: 'bg-petrol-tint text-petrol border-petrol/20',
  سرعة: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  أمان: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  تحسين: 'bg-surface-subtle text-muted-foreground border-border/70',
};

/** Automatic "What's New" modal displayed once after every update and reopenable from Settings. */
export const WhatsNewDialog: React.FC<WhatsNewDialogProps> = ({ open, version, onClose }) => {
  const [showPrevious, setShowPrevious] = useState(false);
  const { current, previous } = getReleaseNotesForVersion(version);

  return (
    <Dialog open={open} onClose={onClose} title={`ما الجديد في الإصدار v${current.version}`} className="max-w-lg">
      <div className="max-h-[76vh] space-y-4 overflow-y-auto px-5 py-4">
        <div className="rounded-xl border border-petrol/25 bg-petrol-tint/60 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-petrol px-2.5 py-0.5 font-mono text-[11px] font-semibold text-on-petrol">
              <Sparkles className="size-3" />
              v{current.version}
            </span>
            <span className="text-[12px] text-muted-foreground">{current.date}</span>
          </div>
          <p className="mt-2 text-[14px] font-semibold text-foreground">{current.title}</p>
        </div>

        <ul className="space-y-2.5">
          {current.highlights.map((item) => (
            <li key={item.title} className="rounded-xl border border-border/70 bg-surface p-3">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold',
                    TAG_STYLES[item.tag],
                  )}
                >
                  {item.tag}
                </span>
                <h3 className="text-[13.5px] font-semibold text-foreground">{item.title}</h3>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{item.description}</p>
            </li>
          ))}
        </ul>

        {previous.length > 0 && (
          <div className="border-t border-border/60 pt-3">
            <button
              type="button"
              onClick={() => setShowPrevious((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[12.5px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
            >
              <span>سجل الإصدارات السابقة ({previous.length})</span>
              {showPrevious ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            </button>
            {showPrevious && (
              <div className="mt-2 space-y-2.5">
                {previous.map((rel) => (
                  <div key={rel.version} className="rounded-xl border border-border/60 bg-surface-subtle p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-semibold text-foreground">v{rel.version}</span>
                      <span className="text-[11px] text-muted-foreground">{rel.date}</span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] font-medium text-foreground">{rel.title}</p>
                    <ul className="mt-1.5 list-disc space-y-1 ps-4 text-[12px] text-muted-foreground">
                      {rel.highlights.map((h) => (
                        <li key={h.title}>{h.title}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end border-t border-border/60 pt-3">
          <Button size="md" onClick={onClose}>
            <Check className="size-4" />
            رائع، ابدأ العمل
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
