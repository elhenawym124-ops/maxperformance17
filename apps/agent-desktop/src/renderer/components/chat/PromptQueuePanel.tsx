import React from 'react';
import { CornerDownLeft, ListOrdered, Paperclip, Trash2, X } from 'lucide-react';
import { Tip } from '@/components/ui/tooltip';

export interface QueuedPromptAttachment {
  name: string;
  previewUrl?: string;
}

export interface QueuedPrompt {
  id: string;
  text: string;
  attachments?: QueuedPromptAttachment[];
}

export interface PromptQueuePanelProps {
  items: QueuedPrompt[];
  onSteer: (item: QueuedPrompt) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

/**
 * Hermes-style prompt queue docked cleanly above the composer while a turn is running.
 * Queued items dispatch automatically when the active turn finishes, or can steer immediately.
 */
export const PromptQueuePanel: React.FC<PromptQueuePanelProps> = ({ items, onSteer, onRemove, onClear }) => {
  if (!items.length) return null;

  return (
    <div
      role="region"
      aria-label="طابور الرسائل التالية"
      className="overflow-hidden rounded-xl border border-border/75 bg-frame-sidebar/95 text-[12.5px]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-1.5 text-[11.5px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <ListOrdered className="size-3.5 text-petrol" />
          <span>في الانتظار ({items.length})</span>
        </span>
        <button
          type="button"
          onClick={onClear}
          className="instant-hover inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-surface-hover hover:text-destructive cursor-pointer"
        >
          <Trash2 className="size-3" />
          <span>مسح الكل</span>
        </button>
      </div>
      <ul className="max-h-32 divide-y divide-border/50 overflow-y-auto">
        {items.map((item, idx) => (
          <li key={item.id} className="instant-hover flex items-center gap-2 px-3 py-1.5 hover:bg-surface-hover/50">
            <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-petrol-tint font-mono text-[10px] font-semibold tabular-nums text-petrol">
              {idx + 1}
            </span>
            {item.attachments && item.attachments.length > 0 && (
              <span className="flex shrink-0 items-center gap-1" data-testid="queued-attachment-preview">
                {item.attachments.slice(0, 2).map((att, aIdx) =>
                  att.previewUrl ? (
                    <img
                      key={aIdx}
                      src={att.previewUrl}
                      alt={att.name}
                      className="size-6 rounded border border-border/70 object-cover"
                    />
                  ) : (
                    <span
                      key={aIdx}
                      className="inline-flex size-6 items-center justify-center rounded border border-border/70 bg-frame-stage text-muted-foreground"
                      title={att.name}
                    >
                      <Paperclip className="size-3" />
                    </span>
                  ),
                )}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-foreground">{item.text}</span>
            <Tip label="إيقاف الحالي وتنفيذ هذا التوجيه فورًا" side="top">
              <button
                type="button"
                onClick={() => onSteer(item)}
                aria-label="توجيه فوري"
                className="instant-hover inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-frame-stage px-1.5 text-[11px] font-medium text-petrol hover:border-petrol/40 hover:bg-petrol-tint cursor-pointer"
              >
                <CornerDownLeft className="size-3" />
                <span>توجيه الآن</span>
              </button>
            </Tip>
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label="إزالة من الطابور"
              className="instant-hover inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
