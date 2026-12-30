import React, { useEffect, useState } from 'react';
import { Copy, GraduationCap, Minus, Square, X } from 'lucide-react';

export function TitleBar({ companyName }: { companyName?: string }) {
  const [version, setVersion] = useState('');
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const bridge = window.maxpOps;
    if (!bridge) return;
    void bridge.getVersion().then(setVersion).catch(() => {});
    void bridge.windowIsMaximized().then(setMaximized).catch(() => {});
  }, []);

  const toggleMaximize = async () => {
    const next = await window.maxpOps?.windowToggleMaximize();
    if (typeof next === 'boolean') setMaximized(next);
  };

  return (
    <header className="flex h-9 shrink-0 select-none items-center justify-between border-b border-petrol-hover bg-petrol px-3 text-white">
      <div
        className="flex h-full flex-1 items-center gap-2"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        <span className="grid h-5 w-5 place-items-center rounded-md bg-white/10">
          <GraduationCap size={13} />
        </span>
        <span className="text-xs font-bold">MaxP Education Ops</span>
        {version && (
          <span className="rounded bg-white/10 px-1.5 py-px font-mono text-[10px] text-white/70">{version}</span>
        )}
        {companyName && <span className="hidden truncate text-[11px] text-white/60 md:inline">— {companyName}</span>}
      </div>

      <div
        className="flex h-full items-center gap-0.5"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          type="button"
          onClick={() => window.maxpOps?.windowMinimize()}
          className="grid h-7 w-7 place-items-center rounded text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="تصغير"
        >
          <Minus size={13} />
        </button>
        <button
          type="button"
          onClick={() => void toggleMaximize()}
          className="grid h-7 w-7 place-items-center rounded text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label={maximized ? 'استعادة الحجم' : 'تكبير'}
        >
          {maximized ? <Copy size={11} className="rotate-180" /> : <Square size={11} />}
        </button>
        <button
          type="button"
          onClick={() => window.maxpOps?.windowClose()}
          className="grid h-7 w-7 place-items-center rounded text-white/70 transition-colors hover:bg-accent hover:text-white"
          aria-label="إخفاء إلى شريط المهام"
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
}
