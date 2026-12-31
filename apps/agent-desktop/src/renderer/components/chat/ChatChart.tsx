import React, { useState } from 'react';
import { BarChart3, PieChart, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ChartKind = 'bar' | 'line' | 'donut';

export interface ChartDatum {
  label: string;
  value: number;
}

export interface ChatChartSpec {
  title?: string;
  kind?: ChartKind;
  unit?: string;
  data: ChartDatum[];
}

const SERIES_VARS = ['var(--petrol)', 'var(--persimmon)', 'var(--info)', 'var(--success)', 'var(--warning)', 'var(--face-5)'];

/** Parses a formatted currency/percent/Arabic-digit cell into a finite number, or null if non-numeric. */
export function parseNumericCell(raw: string): number | null {
  if (!raw) return null;
  const western = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const cleaned = western
    .replace(/,/g, '')
    .replace(/(?:ج\.م|جم|جنيه|ر\.س|ريال|د\.إ|EGP|SAR|USD|AED|\$|%)/gi, '')
    .trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/** Extracts a plottable series from a Markdown table when it has a label column and >= 2 numeric rows. */
export function extractChartFromTable(head: string[], rows: string[][]): ChatChartSpec | null {
  if (head.length < 2 || rows.length < 2) return null;
  for (let col = 1; col < head.length; col += 1) {
    const parsed: ChartDatum[] = [];
    for (const row of rows.slice(0, 12)) {
      const label = (row[0] ?? '').replace(/[*_`]/g, '').trim();
      const val = parseNumericCell(row[col] ?? '');
      if (label && val !== null) parsed.push({ label, value: val });
    }
    if (parsed.length >= 2 && parsed.some((d) => d.value !== 0)) {
      return {
        title: head[col]?.replace(/[*_`]/g, '').trim() || undefined,
        kind: 'bar',
        data: parsed,
      };
    }
  }
  return null;
}

const formatNum = (n: number): string =>
  Math.abs(n) >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : String(Number(n.toFixed(2)));

/** Interactive token-styled SVG Bar / Line / Donut chart for agent replies and numeric tables. */
export const ChatChart: React.FC<{ spec: ChatChartSpec }> = ({ spec }) => {
  const [kind, setKind] = useState<ChartKind>(spec.kind ?? 'bar');
  const [hovered, setHovered] = useState<number | null>(null);

  const items = spec.data.filter((d) => Number.isFinite(d.value)).slice(0, 12);
  if (items.length < 2) return null;

  const maxVal = Math.max(...items.map((d) => Math.abs(d.value)), 1);
  const totalPos = items.reduce((s, d) => s + Math.max(0, d.value), 0) || 1;
  const active = hovered !== null ? items[hovered] : null;

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-border/70 bg-frame-sidebar/60 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12.5px]">
          {spec.title && <span className="font-semibold text-foreground">{spec.title}</span>}
          {active && (
            <span className="rounded-md bg-petrol-tint px-2 py-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-petrol">
              {active.label}: {formatNum(active.value)}
              {spec.unit ? ` ${spec.unit}` : ''}
            </span>
          )}
        </div>
        <div role="group" aria-label="نوع الرسم البياني" className="inline-flex items-center rounded-lg border border-border/60 bg-frame-stage p-0.5">
          {(
            [
              { id: 'bar', label: 'أعمدة', icon: BarChart3 },
              { id: 'line', label: 'خطي', icon: TrendingUp },
              { id: 'donut', label: 'دائري', icon: PieChart },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
              className={cn(
                'instant-hover inline-flex size-6 items-center justify-center rounded-md cursor-pointer',
                kind === id ? 'bg-petrol-tint text-petrol' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="size-3.5" />
            </button>
          ))}
        </div>
      </div>

      {kind === 'bar' && (
        <svg viewBox="0 0 480 180" role="img" aria-label={spec.title || 'رسم بياني بالأعمدة'} className="w-full max-w-[540px] select-none">
          <line x1={16} y1={144} x2={464} y2={144} stroke="var(--border)" strokeWidth={1} />
          {items.map((d, i) => {
            const slot = 448 / items.length;
            const barW = Math.min(36, Math.max(12, slot * 0.56));
            const h = Math.max(4, (Math.max(0, d.value) / maxVal) * 116);
            const x = 16 + i * slot + (slot - barW) / 2;
            const y = 144 - h;
            const isHov = hovered === i;
            return (
              <g
                key={`${d.label}-${i}`}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={4}
                  fill={i % 2 === 0 ? 'var(--petrol)' : 'var(--persimmon)'}
                  opacity={hovered === null || isHov ? 0.92 : 0.45}
                />
                <text x={x + barW / 2} y={y - 5} textAnchor="middle" fill="var(--muted-foreground)" fontSize={9.5}>
                  {formatNum(d.value)}
                </text>
                <text x={x + barW / 2} y={162} textAnchor="middle" fill="var(--foreground)" fontSize={10}>
                  {d.label.length > 9 ? `${d.label.slice(0, 8)}…` : d.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}

      {kind === 'line' && (() => {
        const pts = items.map((d, i) => ({
          x: 28 + (i / Math.max(1, items.length - 1)) * 424,
          y: 140 - (Math.max(0, d.value) / maxVal) * 112,
          d,
        }));
        const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <svg viewBox="0 0 480 180" role="img" aria-label={spec.title || 'رسم بياني خطي'} className="w-full max-w-[540px] select-none">
            <line x1={16} y1={144} x2={464} y2={144} stroke="var(--border)" strokeWidth={1} />
            <polyline fill="none" stroke="var(--petrol)" strokeWidth={2.5} strokeLinejoin="round" points={poly} />
            {pts.map((p, i) => (
              <g
                key={`${p.d.label}-${i}`}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hovered === i ? 5.5 : 3.8}
                  fill="var(--persimmon)"
                  stroke="var(--frame-stage)"
                  strokeWidth={1.5}
                />
                <text x={p.x} y={162} textAnchor="middle" fill="var(--foreground)" fontSize={10}>
                  {p.d.label.length > 9 ? `${p.d.label.slice(0, 8)}…` : p.d.label}
                </text>
              </g>
            ))}
          </svg>
        );
      })()}

      {kind === 'donut' && (() => {
        const radius = 52;
        const circumference = 2 * Math.PI * radius;
        let offset = 0;
        return (
          <div className="flex flex-wrap items-center gap-5 py-1">
            <svg viewBox="0 0 140 140" role="img" aria-label={spec.title || 'رسم بياني دائري'} className="size-36 shrink-0 -rotate-90">
              {items.map((d, i) => {
                const frac = Math.max(0, d.value) / totalPos;
                const dash = frac * circumference;
                const segOffset = offset;
                offset += dash;
                return (
                  <circle
                    key={`${d.label}-${i}`}
                    cx={70}
                    cy={70}
                    r={radius}
                    fill="none"
                    stroke={SERIES_VARS[i % SERIES_VARS.length]}
                    strokeWidth={hovered === i ? 20 : 16}
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-segOffset}
                    opacity={hovered === null || hovered === i ? 0.94 : 0.45}
                    onMouseEnter={() => setHovered(i)}
                    onMouseLeave={() => setHovered(null)}
                    className="cursor-pointer transition-all"
                  />
                );
              })}
            </svg>
            <ul className="min-w-0 flex-1 space-y-1 text-[12px]">
              {items.map((d, i) => (
                <li
                  key={`${d.label}-${i}`}
                  onMouseEnter={() => setHovered(i)}
                  onMouseLeave={() => setHovered(null)}
                  className="flex items-center gap-2 rounded px-1.5 py-0.5 hover:bg-surface-hover cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: SERIES_VARS[i % SERIES_VARS.length] }}
                  />
                  <span className="min-w-0 flex-1 truncate text-foreground">{d.label}</span>
                  <span dir="ltr" className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
                    {formatNum(d.value)} ({Math.round((Math.max(0, d.value) / totalPos) * 100)}%)
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })()}
    </div>
  );
};
