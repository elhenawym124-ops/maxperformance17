import React, { useEffect, useState } from 'react';
import { ExternalLink, FileSpreadsheet, FileText, FolderOpen, Globe, Layers, Loader2, Paperclip, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import type { LocalWorkspaceFile } from '@shared/contract';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';
import { ArtifactsPane, type ExtractedArtifact } from './ArtifactsPane';
import { CsvTablePreview } from './CsvTablePreview';
import { EmbeddedBrowserPane, type BrowserAttachmentPayload } from './EmbeddedBrowserPane';

export type ToolPanelTab = 'browser' | 'artifacts' | 'files';

export interface WorkspaceToolPanelProps {
  tab: ToolPanelTab;
  onTabChange: (tab: ToolPanelTab) => void;
  onClose: () => void;
  artifacts: ExtractedArtifact[];
  serverUrl?: string;
  onAttachBrowser: (payload: BrowserAttachmentPayload) => void;
  onAttachLocalFile: (relativePath: string, content: string) => void;
  onOpenSettings?: (section: 'connections' | 'local-servers') => void;
}

const MIN_WIDTH = 340;
const MAX_WIDTH = 720;
const DEFAULT_WIDTH = 460;
const WIDTH_KEY = 'agent-studio:tool-panel-width:v1';

/**
 * Resizable unified right-side Workspace Tool Panel beside the active chat (Hermes-inspired):
 * hosts the live client-isolated Embedded Browser (+ Annotate & Pin), interactive Artifacts, and Local Workspace Files.
 */
export const WorkspaceToolPanel: React.FC<WorkspaceToolPanelProps> = ({
  tab,
  onTabChange,
  onClose,
  artifacts,
  serverUrl,
  onAttachBrowser,
  onAttachLocalFile,
}) => {
  const [width, setWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH ? saved : DEFAULT_WIDTH;
  });
  const [files, setFiles] = useState<LocalWorkspaceFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [previewFile, setPreviewFile] = useState<{ path: string; content: string; activeSheet?: string } | null>(null);

  const loadFiles = async () => {
    const lw = window.electronAPI?.localWorkspace;
    if (!lw?.listFiles) return;
    setFilesLoading(true);
    try {
      const res = await lw.listFiles();
      if (res.success) setFiles(res.files);
    } finally {
      setFilesLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'files') void loadFiles();
  }, [tab]);

  // Auto-refresh file list when new files arrive in the workspace folder
  useEffect(() => {
    if (tab !== 'files') return;
    const off = window.electronAPI?.localWorkspace?.onFileAdded?.(() => {
      void loadFiles();
    });
    return () => off?.();
  }, [tab]);

  const startResize = (event: React.MouseEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startW = width;
    const onMove = (e: MouseEvent) => {
      // RTL: panel sits on the left (end side); dragging right increases width.
      const next = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(startW + (e.clientX - startX))));
      setWidth(next);
      localStorage.setItem(WIDTH_KEY, String(next));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const openFile = async (file: LocalWorkspaceFile, attach = false) => {
    const res = await bridge().localWorkspace.readFile(file.relativePath);
    if (!res.success) {
      toast.error(res.error || 'تعذر قراءة الملف');
      return;
    }
    if (attach) {
      onAttachLocalFile(file.relativePath, res.content);
      toast.success(`تم إرفاق «${file.name}» للمحادثة`);
    } else {
      setPreviewFile({ path: file.relativePath, content: res.content, activeSheet: res.activeSheet });
    }
  };

  const openInSystem = async (file: LocalWorkspaceFile, mode: 'open' | 'folder') => {
    const opener = window.electronAPI?.localWorkspace?.openFile;
    if (!opener) return;
    const res = await opener(file.relativePath, mode);
    if (!res.success) toast.error(res.error || 'تعذر فتح الملف');
  };

  return (
    <aside
      aria-label="لوحة أدوات مساحة العمل"
      style={{ width: `${width}px` }}
      className="relative flex min-h-0 shrink-0 flex-col border-s border-border/70 bg-frame-sidebar"
    >
      {/* Drag-resize sash */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="تغيير عرض لوحة الأدوات"
        onMouseDown={startResize}
        onDoubleClick={() => {
          setWidth(DEFAULT_WIDTH);
          localStorage.setItem(WIDTH_KEY, String(DEFAULT_WIDTH));
        }}
        className="absolute inset-y-0 start-0 z-30 w-1.5 cursor-col-resize transition-colors hover:bg-petrol/50"
      />

      {/* Unified tab header */}
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border/60 bg-frame-sidebar px-2">
        <div role="tablist" aria-label="أدوات المحادثة" className="flex min-w-0 flex-1 items-center gap-1">
          {(
            [
              { id: 'browser', label: 'المتصفح الحي', icon: Globe },
              { id: 'artifacts', label: artifacts.length ? `المخرجات (${artifacts.length})` : 'المخرجات', icon: Layers },
              { id: 'files', label: 'الملفات', icon: FolderOpen },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTabChange(id)}
              className={cn(
                'instant-hover inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12px] cursor-pointer',
                tab === id
                  ? 'bg-frame-stage font-semibold text-petrol shadow-2xs ring-1 ring-border/70'
                  : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق لوحة الأدوات"
          className="instant-hover inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Tab bodies — Browser stays mounted inside hidden container so live sessions/cookies persist smoothly! */}
      <div className={cn('min-h-0 flex-1 flex-col', tab === 'browser' ? 'flex' : 'hidden')}>
        <EmbeddedBrowserPane visible={tab === 'browser'} serverUrl={serverUrl} onAttachToChat={onAttachBrowser} />
      </div>

      {tab === 'artifacts' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {artifacts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <Layers className="size-8 opacity-40" />
              <p>ستظهر هنا الجداول والتقارير والصور والفيديوهات الناتجة عن المحادثة.</p>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 [&>aside]:w-full [&>aside]:border-s-0">
              <ArtifactsPane artifacts={artifacts} onClose={onClose} />
            </div>
          )}
        </div>
      )}

      {tab === 'files' && (
        <div className="flex min-h-0 flex-1 flex-col bg-frame-stage">
          <div className="flex items-center justify-between border-b border-border/60 px-3 py-2 text-[12px]">
            <span className="font-medium text-foreground">ملفات مجلد العمل المحلي</span>
            <button
              type="button"
              onClick={() => void loadFiles()}
              disabled={filesLoading}
              aria-label="تحديث الملفات"
              className="instant-hover inline-flex items-center gap-1 rounded-md px-2 py-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
            >
              <RefreshCw className={cn('size-3.5', filesLoading && 'animate-spin')} />
              <span>تحديث</span>
            </button>
          </div>
          {filesLoading ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-petrol" />
              <span>جارٍ قراءة المجلد…</span>
            </div>
          ) : files.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <FolderOpen className="size-8 opacity-40" />
              <p>لا توجد ملفات أو لم تختر مجلد عمل محلي من الإعدادات بعد.</p>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {previewFile && (
                <div className="mb-3 overflow-hidden rounded-xl border border-border/70 bg-frame-sidebar">
                  <div className="flex items-center justify-between border-b border-border/60 px-3 py-1.5 text-[11.5px]">
                    <span dir="ltr" className="truncate font-mono text-foreground">
                      {previewFile.path}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onAttachLocalFile(previewFile.path, previewFile.content);
                          toast.success('تم إرفاق الملف للمحادثة');
                        }}
                        className="rounded bg-petrol px-2 py-0.5 text-[11px] font-medium text-on-petrol cursor-pointer"
                      >
                        إرفاق للشات
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewFile(null)}
                        aria-label="إغلاق المعاينة"
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  {/\.(csv|tsv|xlsx)$/i.test(previewFile.path) ? (
                    <CsvTablePreview path={previewFile.activeSheet ? `${previewFile.path} · ${previewFile.activeSheet}` : previewFile.path} content={previewFile.content} />
                  ) : (
                    <pre dir="auto" className="max-h-56 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-foreground">
                      {previewFile.content.slice(0, 4000)}
                    </pre>
                  )}
                </div>
              )}
              <ul className="space-y-1">
                {files.slice(0, 60).map((f) => {
                  const isSheet = /\.(csv|xlsx)$/i.test(f.ext);
                  return (
                    <li
                      key={f.relativePath}
                      className="instant-hover flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-[12.5px] hover:border-border/60 hover:bg-surface-hover/70"
                    >
                      {isSheet ? (
                        <FileSpreadsheet className="size-3.5 shrink-0 text-petrol" />
                      ) : (
                        <FileText className="size-3.5 shrink-0 text-petrol" />
                      )}
                      <button
                        type="button"
                        onClick={() => void openFile(f, false)}
                        className="min-w-0 flex-1 truncate text-start text-foreground cursor-pointer"
                        title={f.relativePath}
                      >
                        {f.relativePath}
                      </button>
                      <span dir="ltr" className="shrink-0 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                        {Math.max(1, Math.round(f.size / 1024))} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => void openInSystem(f, 'open')}
                        aria-label={`فتح ${f.name} في تطبيق النظام`}
                        title="فتح في Excel / النظام"
                        className="instant-hover inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                      >
                        <ExternalLink className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openInSystem(f, 'folder')}
                        aria-label={`إظهار ${f.name} في المجلد`}
                        title="إظهار في المجلد"
                        className="instant-hover inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                      >
                        <FolderOpen className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openFile(f, true)}
                        aria-label={`إرفاق ${f.name}`}
                        title="إرفاق للمحادثة"
                        className="instant-hover inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-petrol-tint hover:text-petrol cursor-pointer"
                      >
                        <Paperclip className="size-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
