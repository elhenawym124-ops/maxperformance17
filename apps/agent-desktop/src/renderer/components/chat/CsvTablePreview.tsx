import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Search, Table2, FileCode2 } from 'lucide-react';

/** Lightweight RFC-4180 CSV/TSV parser supporting quoted commas and Arabic UTF-8 BOM. */
export function parseDelimitedTable(raw: string, delimiter = ','): { headers: string[]; rows: string[][] } {
  const clean = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
  }
  if (!rows.length) return { headers: [], rows: [] };
  const [headers, ...body] = rows;
  return { headers, rows: body };
}

/** Interactive searchable & sortable table viewer for local `.csv` / `.tsv` files. */
export const CsvTablePreview: React.FC<{ path: string; content: string }> = ({ path, content }) => {
  const [rawMode, setRawMode] = useState(false);
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const delimiter = path.toLowerCase().endsWith('.tsv') ? '\t' : ',';
  const parsed = useMemo(() => parseDelimitedTable(content, delimiter), [content, delimiter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = q
      ? parsed.rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)))
      : parsed.rows;
    if (sortCol !== null) {
      list = [...list].sort((a, b) => {
        const av = a[sortCol] ?? '';
        const bv = b[sortCol] ?? '';
        const an = Number(av.replace(/,/g, ''));
        const bn = Number(bv.replace(/,/g, ''));
        const cmp = Number.isFinite(an) && Number.isFinite(bn) && av !== '' && bv !== ''
          ? an - bn
          : av.localeCompare(bv, 'ar');
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
  }, [parsed.rows, query, sortAsc, sortCol]);

  const toggleSort = (col: number) => {
    if (sortCol === col) setSortAsc((v) => !v);
    else {
      setSortCol(col);
      setSortAsc(true);
    }
  };

  if (rawMode || parsed.headers.length === 0) {
    return (
      <div className="space-y-1.5 p-2">
        {parsed.headers.length > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setRawMode(false)}
              className="instant-hover inline-flex items-center gap-1 rounded-md border border-border/70 px-2 py-0.5 text-[11px] text-petrol hover:bg-petrol-tint cursor-pointer"
            >
              <Table2 className="size-3" />
              <span>عرض كجدول</span>
            </button>
          </div>
        )}
        <pre dir="auto" className="max-h-56 overflow-auto p-2 font-mono text-[11.5px] leading-relaxed text-foreground">
          {content.slice(0, 4000)}
        </pre>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-2">
      <div className="flex items-center gap-1.5">
        <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-border/70 bg-frame-stage px-2">
          <Search className="size-3 shrink-0 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="تصفية الصفوف…"
            aria-label="تصفية صفوف الجدول"
            className="min-w-0 flex-1 bg-transparent text-[11.5px] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
          {filtered.length}/{parsed.rows.length}
        </span>
        <button
          type="button"
          onClick={() => setRawMode(true)}
          aria-label="عرض النص الخام"
          className="instant-hover inline-flex size-7 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <FileCode2 className="size-3.5" />
        </button>
      </div>

      <div className="max-h-60 overflow-auto rounded-lg border border-border/60 bg-frame-stage">
        <table className="w-full border-collapse text-[11.5px]">
          <thead className="sticky top-0 bg-frame-sidebar">
            <tr className="border-b border-border/70">
              {parsed.headers.map((h, idx) => (
                <th key={idx} className="whitespace-nowrap px-2 py-1.5 text-start font-semibold text-foreground">
                  <button
                    type="button"
                    onClick={() => toggleSort(idx)}
                    className="inline-flex items-center gap-1 hover:text-petrol cursor-pointer"
                  >
                    <span>{h || `#${idx + 1}`}</span>
                    <ArrowUpDown className="size-2.5 opacity-60" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {filtered.slice(0, 80).map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-surface-hover/50">
                {parsed.headers.map((_, cIdx) => (
                  <td key={cIdx} className="max-w-[160px] truncate px-2 py-1 text-foreground/90">
                    {row[cIdx] ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
