import React, { useEffect, useState } from 'react';
import { Copy, Download, ExternalLink, FileDown, SlidersHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, ReportItem } from '@shared/contract';
import { relativeAr } from '@/components/chat';
import AgentChatMessageBody from '@/components/chat/AgentChatMessageBody';
import { momentAr, taskLabel } from '@/components/schedules/timetable';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

/**
 * A report is a page someone else wrote: it is drawn without scripts, links or forms, and may load
 * nothing but the platform's own pictures, so opening it tells no one anything.
 */
export function sealPage(html: string, serverUrl: string, interactive = false): string {
  const scriptRule = interactive ? " script-src 'unsafe-inline';" : '';
  const policy = `default-src 'none';${scriptRule} style-src 'unsafe-inline'; font-src data:; img-src data: ${new URL(serverUrl).origin}`;
  // A link would otherwise replace the report with an error page: new windows are refused quietly instead.
  // Reports are written for a light page, whatever theme the app is in.
  return `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>html{background:white;color:black}</style>${html}`;
}

const titleOf = (item: ReportItem) => item.title ?? taskLabel(item.kind);
/** The first line of a result, without its markup. */
const firstLine = (text: string) => (text.split('\n').find((line) => line.trim()) ?? '').replace(/[*#_`>|]/g, '').trim();

/** What the agents produced on their own: their reports, and what scheduled work came back with. */
export const ReportsView: React.FC<{ agents: AgentRecord[]; serverUrl: string }> = ({ agents, serverUrl }) => {
  const [reports, setReports] = useState<ReportItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [page, setPage] = useState<{ id: string; html?: string; error?: string } | null>(null);
  const [interactive, setInteractive] = useState(false);

  const load = async () => {
    setProblem(null);
    const result = await bridge().reports.list();
    if (result.success) setReports(result.reports);
    else setProblem(result.error);
  };
  useEffect(() => void load(), []);

  const chosen = reports?.find((item) => item.id === chosenId) ?? reports?.[0];
  const pageId = chosen && chosen.text === null ? chosen.id : null;
  useEffect(() => {
    if (!pageId) return;
    let alive = true;
    void bridge()
      .reports.page(pageId)
      .then((result) => alive && setPage(result.success ? { id: pageId, html: result.html } : { id: pageId, error: result.error }));
    return () => {
      alive = false;
    };
  }, [pageId]);

  const shown = page && page.id === pageId ? page : null;
  const agentName = (item: ReportItem) => {
    const agent = agents.find((other) => other.id === item.agentId);
    return agent && agentTitle(agent).name;
  };

  const save = async (item: ReportItem, html: string) => {
    const result = await bridge().os.savePage(titleOf(item), html);
    if (!result.success) toast.error(result.error);
    else if (result.saved) toast.success('تم حفظ التقرير');
  };
  const savePdf = async (item: ReportItem, html: string) => {
    const result = await bridge().os.savePdf(titleOf(item), sealPage(html, serverUrl));
    if (!result.success) toast.error(result.error);
    else if (result.saved) toast.success('تم حفظ التقرير بصيغة PDF');
  };
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success('تم النسخ'),
      () => toast.error('تعذر النسخ'),
    );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <h1 className="text-lg font-semibold text-foreground">التقارير</h1>
      </PageHeader>

      {!chosen ? (
        <div role="status" className="space-y-4 px-5 pt-10 text-[15px] text-muted-foreground">
          <p>{problem ?? (reports ? 'لا توجد تقارير بعد. نتائج المهام المجدولة ستظهر هنا.' : 'جارٍ التحميل…')}</p>
          {problem && (
            <Button size="md" onClick={() => void load()}>
              إعادة المحاولة
            </Button>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <ul className="min-h-0 w-[320px] shrink-0 overflow-y-auto border-e border-border/70 pb-6 max-[1180px]:w-[260px]">
            {reports?.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setChosenId(item.id)}
                  aria-current={item === chosen ? 'true' : undefined}
                  className={cn(
                    'block w-full border-b border-border/60 px-5 py-3 text-start transition-colors cursor-pointer',
                    item === chosen ? 'bg-petrol-tint' : 'hover:bg-surface-hover/60',
                  )}
                >
                  <span className="block truncate text-sm font-medium text-foreground">{titleOf(item)}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{item.summary || (item.text ? firstLine(item.text) : item.kind)}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">
                    {[agentName(item), relativeAr(item.createdAt)].filter(Boolean).join('، ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <article aria-label={titleOf(chosen)} className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-1 border-b border-border/70 py-2 pe-3 ps-5">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-semibold text-foreground">{titleOf(chosen)}</h2>
                <p className="truncate text-[13px] text-muted-foreground">{momentAr(chosen.createdAt)}</p>
              </div>
              {chosen.text !== null ? (
                <Button size="md" variant="ghost" onClick={() => void copy(chosen.text ?? '')}>
                  <Copy />
                  نسخ
                </Button>
              ) : (
                <>
                  <Button
                    size="md"
                    variant={interactive ? 'secondary' : 'ghost'}
                    disabled={!shown?.html}
                    aria-pressed={interactive}
                    title="تفعيل التبويبات والفلاتر والرسوم التفاعلية داخل بيئة معزولة بلا إنترنت"
                    onClick={() => setInteractive((v) => !v)}
                  >
                    <SlidersHorizontal />
                    تفاعلي
                  </Button>
                  <Button size="md" variant="ghost" disabled={!shown?.html} onClick={() => shown?.html && void savePdf(chosen, shown.html)}>
                    <FileDown />
                    حفظ PDF
                  </Button>
                  <Button size="md" variant="ghost" disabled={!shown?.html} onClick={() => shown?.html && void save(chosen, shown.html)}>
                    <Download />
                    حفظ
                  </Button>
                  <Button size="md" variant="ghost" onClick={() => void bridge().os.openExternal(`${serverUrl.replace(/\/+$/, '')}/agent-reports`)}>
                    <ExternalLink />
                    فتح في الموقع
                  </Button>
                </>
              )}
            </div>
            {chosen.text !== null ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
                <div className="mx-auto max-w-[740px] break-words text-[15px] leading-[1.75] text-foreground">
                  <AgentChatMessageBody text={chosen.text} />
                </div>
              </div>
            ) : shown?.html ? (
              <iframe
                key={`${chosen.id}:${interactive ? 'i' : 's'}`}
                title={titleOf(chosen)}
                sandbox={interactive ? 'allow-scripts' : ''}
                srcDoc={sealPage(shown.html, serverUrl, interactive)}
                className="min-h-0 w-full flex-1 border-0"
              />
            ) : (
              <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">
                {shown ? shown.error || 'هذا التقرير فارغ.' : 'جارٍ التحميل…'}
              </p>
            )}
          </article>
        </div>
      )}
    </div>
  );
};
