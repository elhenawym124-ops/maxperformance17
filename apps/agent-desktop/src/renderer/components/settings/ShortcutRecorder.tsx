import React, { useEffect, useState } from 'react';
import { Keyboard, X } from 'lucide-react';
import { cn } from '@/lib/cn';

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);

/** Converts a browser KeyboardEvent into a valid Electron globalShortcut accelerator, or null if incomplete. */
export function eventToAccelerator(event: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  const mods: string[] = [];
  if (event.ctrlKey) mods.push('Control');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');
  if (event.metaKey) mods.push('Super');
  if (!mods.length) return null;

  let key = '';
  if (event.code === 'Space') key = 'Space';
  else if (event.code.startsWith('Key')) key = event.code.slice(3);
  else if (event.code.startsWith('Digit')) key = event.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(event.key)) key = event.key;
  else if (['Tab', 'Enter', 'Backspace', 'Delete', 'Home', 'End'].includes(event.key)) key = event.key;
  else if (event.key.length === 1 && /^[a-z0-9]$/i.test(event.key)) key = event.key.toUpperCase();
  if (!key) return null;

  return `${mods.join('+')}+${key}`;
}

export interface ShortcutRecorderProps {
  value: string;
  onSave: (accelerator: string) => void;
}

/** Press-to-record global shortcut control replacing raw accelerator text entry. */
export const ShortcutRecorder: React.FC<ShortcutRecorderProps> = ({ value, onSave }) => {
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(false);
        return;
      }
      const acc = eventToAccelerator(event);
      if (!acc) return;
      setRecording(false);
      onSave(acc);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onSave, recording]);

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => setRecording((v) => !v)}
        aria-pressed={recording}
        aria-label="تسجيل اختصار النافذة العائمة"
        className={cn(
          'instant-hover inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-[12.5px] cursor-pointer',
          recording
            ? 'border-petrol bg-petrol-tint font-medium text-petrol'
            : 'border-border/70 bg-frame-stage text-foreground hover:border-petrol/40',
        )}
      >
        <Keyboard className="size-3.5" />
        {recording ? (
          <span>اضغط الاختصار المطلوب الآن…</span>
        ) : (
          <kbd dir="ltr" className="font-mono text-[12px]">
            {value}
          </kbd>
        )}
      </button>
      {recording && (
        <button
          type="button"
          onClick={() => setRecording(false)}
          aria-label="إلغاء التسجيل"
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
};
