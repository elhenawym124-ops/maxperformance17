import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Dialog } from './Dialog';

export interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  /** Extra words matched on, e.g. the English role id. */
  keywords?: string;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: PaletteItem[];
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
}

/** Ctrl+K launcher: jump to an agent or a session, start a new chat, open settings. */
export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose, items }) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return items;
    return items.filter((item) => normalize(`${item.label} ${item.keywords || ''} ${item.hint || ''}`).includes(q));
  }, [items, query]);

  useEffect(() => setCursor(0), [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setCursor((index) => Math.min(index + 1, filtered.length - 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setCursor((index) => Math.max(index - 1, 0));
      } else if (event.key === 'Enter' && filtered[cursor]) {
        event.preventDefault();
        filtered[cursor].run();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, filtered, cursor, onClose]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const groups = useMemo(() => {
    const order: string[] = [];
    const byGroup = new Map<string, PaletteItem[]>();
    for (const item of filtered) {
      if (!byGroup.has(item.group)) {
        byGroup.set(item.group, []);
        order.push(item.group);
      }
      byGroup.get(item.group)!.push(item);
    }
    return order.map((group) => ({ group, items: byGroup.get(group)! }));
  }, [filtered]);

  let flatIndex = -1;

  return (
    <Dialog open={open} onClose={onClose} title="البحث والأوامر" hideHeader className="max-w-xl">
      <div className="flex h-11 items-center gap-2 border-b border-border/70 px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ابحث عن وكيل أو محادثة، أو اكتب أمرًا…"
          aria-label="البحث والأوامر"
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <kbd className="rounded border border-border/70 bg-surface-subtle px-1.5 font-mono text-[10px] text-muted-foreground">Esc</kbd>
      </div>
      <div ref={listRef} className="max-h-80 overflow-y-auto p-1.5">
        {filtered.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">لا نتائج.</p>
        ) : (
          groups.map((entry) => (
            <div key={entry.group} className="pb-1">
              <p className="px-2 py-1 text-[10px] font-semibold text-muted-foreground">{entry.group}</p>
              <ul role="listbox" aria-label={entry.group}>
                {entry.items.map((item) => {
                  flatIndex += 1;
                  const index = flatIndex;
                  const active = index === cursor;
                  return (
                    <li key={item.id} role="option" aria-selected={active}>
                      <button
                        type="button"
                        data-index={index}
                        onMouseEnter={() => setCursor(index)}
                        onClick={() => {
                          item.run();
                          onClose();
                        }}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs transition-colors cursor-pointer',
                          active ? 'bg-primary/10 text-primary' : 'text-foreground',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.hint && <span className="shrink-0 text-[10px] text-muted-foreground">{item.hint}</span>}
                        {active && <CornerDownLeft className="size-3 shrink-0" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </Dialog>
  );
};
