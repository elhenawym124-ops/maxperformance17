import React, { useState } from 'react';
import { Brain, Gauge, Pin, Wrench, X } from 'lucide-react';
import type { AgentTurnTelemetry } from '@shared/contract';
import { cn } from '@/lib/cn';

export interface PinnedContextItem {
  id: string;
  label: string;
  excerpt: string;
  pinnedAt: string;
}

const MAX_PINS_PER_SESSION = 4;
const MAX_PIN_EXCERPT_CHARS = 320;

const pinKey = (scope: string) => `agent-studio:context-pins:${scope}`;

export function loadPinnedContext(scope: string): PinnedContextItem[] {
  try {
    const raw = localStorage.getItem(pinKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PinnedContextItem[]).slice(0, MAX_PINS_PER_SESSION) : [];
  } catch {
    return [];
  }
}

export function savePinnedContext(scope: string, items: PinnedContextItem[]): void {
  try {
    if (items.length === 0) localStorage.removeItem(pinKey(scope));
    else localStorage.setItem(pinKey(scope), JSON.stringify(items.slice(0, MAX_PINS_PER_SESSION)));
  } catch {
    // ignore quota errors
  }
}

export function togglePinnedContextItem(
  scope: string,
  item: { id: string; text: string; author?: string },
): { items: PinnedContextItem[]; pinned: boolean } {
  const cur = loadPinnedContext(scope);
  if (cur.some((p) => p.id === item.id)) {
    const next = cur.filter((p) => p.id !== item.id);
    savePinnedContext(scope, next);
    return { items: next, pinned: false };
  }
  const cleanText = item.text.replace(/\s+/g, ' ').trim();
  const excerpt = cleanText.slice(0, MAX_PIN_EXCERPT_CHARS);
  const label = cleanText.slice(0, 42) + (cleanText.length > 42 ? '…' : '');
  const next: PinnedContextItem[] = [
    ...cur.slice(-(MAX_PINS_PER_SESSION - 1)),
    {
      id: item.id,
      label: label || item.author || 'سياق مثبّت',
      excerpt,
      pinnedAt: new Date().toISOString(),
    },
  ];
  savePinnedContext(scope, next);
  return { items: next, pinned: true };
}

export function prependPinnedContextBlock(pins: PinnedContextItem[], userText: string): string {
  if (pins.length === 0) return userText;
  const lines = pins.map((p, i) => `${i + 1}. ${p.excerpt}`);
  return `[سياق مثبّت من التاجر — لا يُلخَّص ولا يُتجاهل]:\n${lines.join('\n')}\n\n${userText}`;
}

export interface ContextStatusStripProps {
  pins: PinnedContextItem[];
  telemetry?: AgentTurnTelemetry | null;
  onUnpin: (id: string) => void;
  onClearPins: () => void;
}

export const ContextStatusStrip: React.FC<ContextStatusStripProps> = ({
  pins,
  telemetry,
  onUnpin,
  onClearPins,
}) => {
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const promptTokens = typeof telemetry?.promptTokens === 'number' ? telemetry.promptTokens : null;
  const tokenBudget = typeof telemetry?.tokenBudget === 'number' && telemetry.tokenBudget > 0 ? telemetry.tokenBudget : null;
  const usagePct =
    promptTokens !== null && tokenBudget !== null ? Math.min(100, Math.round((promptTokens / tokenBudget) * 100)) : null;
  const cachePct =
    typeof telemetry?.cacheHitRatio === 'number' ? Math.round(telemetry.cacheHitRatio * 100) : null;

  if (pins.length === 0 && promptTokens === null) return null;

  return (
    <div data-testid="context-status-strip" className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
        {pins.map((p) => (
          <span
            key={p.id}
            title={p.excerpt}
            className="inline-flex max-w-[230px] items-center gap-1 rounded-full border border-petrol/30 bg-petrol-tint/60 ps-2 pe-1 py-0.5 text-petrol"
          >
            <Pin className="size-3 shrink-0" />
            <span className="truncate">{p.label}</span>
            <button
              type="button"
              onClick={() => onUnpin(p.id)}
              aria-label={`إلغاء تثبيت ${p.label}`}
              className="rounded-full p-0.5 hover:bg-petrol/15 cursor-pointer"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        {pins.length > 1 && (
          <button
            type="button"
            onClick={onClearPins}
            className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
          >
            مسح المثبّت
          </button>
        )}

        {promptTokens !== null && (
          <button
            type="button"
            onClick={() => setBreakdownOpen((v) => !v)}
            aria-expanded={breakdownOpen}
            data-testid="context-breakdown-toggle"
            className={cn(
              'ms-auto inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors cursor-pointer',
              usagePct !== null && usagePct >= 80
                ? 'border-persimmon/40 bg-persimmon/10 text-persimmon'
                : 'border-border/70 bg-surface-subtle text-muted-foreground hover:text-foreground',
            )}
          >
            <Gauge className="size-3" />
            <span>
              السياق {promptTokens.toLocaleString('en-US')}
              {usagePct !== null ? ` (${usagePct}%)` : ''}
            </span>
          </button>
        )}
      </div>

      {breakdownOpen && telemetry && (
        <div
          data-testid="context-breakdown-panel"
          className="rounded-xl border border-border/70 bg-card p-3 text-[12px] space-y-2 shadow-2xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">توزيع نافذة السياق الحالية</span>
            {tokenBudget !== null && (
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                الحد الأقصى: {tokenBudget.toLocaleString('en-US')} توكن
              </span>
            )}
          </div>
          {usagePct !== null && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className={cn('h-full rounded-full', usagePct >= 80 ? 'bg-persimmon' : 'bg-petrol')}
                style={{ width: `${usagePct}%` }}
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11.5px]">
            <div className="rounded-lg bg-surface-subtle/60 px-2.5 py-1.5">
              <div className="text-muted-foreground">المدخلات</div>
              <div className="font-mono font-medium tabular-nums text-foreground">
                {(telemetry.promptTokens ?? 0).toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-lg bg-surface-subtle/60 px-2.5 py-1.5">
              <div className="text-muted-foreground">توفير الكاش</div>
              <div className="font-mono font-medium tabular-nums text-petrol">
                {cachePct !== null ? `${cachePct}%` : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-surface-subtle/60 px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-muted-foreground">
                <Wrench className="size-3" />
                الأدوات
              </div>
              <div className="font-mono font-medium tabular-nums text-foreground">
                {telemetry.offeredToolCount ?? telemetry.toolCount ?? 0}
              </div>
            </div>
            <div className="rounded-lg bg-surface-subtle/60 px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-muted-foreground">
                <Brain className="size-3" />
                ذاكرة / مثبّت
              </div>
              <div className="font-mono font-medium tabular-nums text-foreground">
                {telemetry.memoryRecalledCount ?? 0} / {pins.length}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
