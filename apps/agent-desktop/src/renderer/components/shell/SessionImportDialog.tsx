import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, FileUp, MessageSquare, Search, Upload } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import {
  buildContinuationPrompt,
  type ImportedConversation,
  parseImportedSessions,
} from '@/lib/sessionImportParser';

export interface SessionImportDialogProps {
  open: boolean;
  onClose: () => void;
  agents: AgentRecord[];
  defaultAgentId?: string | null;
  onContinueInChat: (agentId: string, prompt: string) => void;
}

const SOURCE_LABELS: Record<ImportedConversation['source'], string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  markdown: 'Markdown',
  json: 'JSON',
};

export const SessionImportDialog: React.FC<SessionImportDialogProps> = ({
  open,
  onClose,
  agents,
  defaultAgentId,
  onContinueInChat,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [conversations, setConversations] = useState<ImportedConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [search, setSearch] = useState('');
  const [agentId, setAgentId] = useState<string>(defaultAgentId || agents[0]?.id || '');
  const [note, setNote] = useState('');

  const handleParse = (raw: string, fileName?: string) => {
    const parsed = parseImportedSessions(raw, fileName);
    if (parsed.length === 0) {
      toast.error('لم نتمكن من استخراج محادثات من هذا المحتوى — تأكد من صيغة JSON أو Markdown');
      return;
    }
    setConversations(parsed);
    setSelectedId(parsed[0].id);
    toast.success(`تم استخراج ${parsed.length} محادثة جاهزة للاستكمال`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error('الملف أكبر من 25 ميجابايت — صدّر محادثات أقل أو الصق النص مباشرة');
      return;
    }
    const text = await file.text();
    handleParse(text, file.name);
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => `${c.title} ${c.excerpt}`.toLowerCase().includes(q));
  }, [conversations, search]);

  const current = conversations.find((c) => c.id === selectedId) ?? visible[0] ?? null;
  const resolvedAgentId = agentId || defaultAgentId || agents[0]?.id || '';

  const continueSelected = () => {
    if (!current || !resolvedAgentId) return;
    const prompt = buildContinuationPrompt(current, note);
    onContinueInChat(resolvedAgentId, prompt);
    onClose();
    toast.success(`تم نقل «${current.title}» للوكيل للاستكمال`);
  };

  return (
    <Dialog open={open} onClose={onClose} title="استيراد محادثة من ChatGPT أو Claude أو Markdown" className="max-w-3xl">
      <div className="space-y-4 p-4" data-testid="session-import-dialog">
        {conversations.length === 0 ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-dashed border-border bg-surface-subtle/60 p-5 text-center space-y-2.5">
              <FileUp className="mx-auto size-7 text-petrol" />
              <p className="text-sm font-medium text-foreground">
                ارفع ملف التصدير (`conversations.json` من ChatGPT أو Claude أو ملف `.md` / `.txt`)
              </p>
              <p className="text-[12px] text-muted-foreground">
                التحليل يتم محليًا على جهازك بالكامل، ولن يُرسل إلا المحادثة التي تختار استكمالها مع وكيلك.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.md,.txt,application/json,text/markdown,text/plain"
                className="hidden"
                onChange={(e) => void handleFileChange(e)}
              />
              <Button size="md" onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" />
                اختيار ملف من الجهاز
              </Button>
            </div>

            <div className="space-y-2">
              <label className="block text-[12.5px] font-medium text-foreground">أو الصق نص المحادثة أو JSON هنا مباشرة:</label>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="المستخدم: عايز نخطط لحملة العيد لماركة سوان&#10;المساعد: إليك الخطة المقترحة..."
                aria-label="لصق نص المحادثة للاستيراد"
                className="w-full resize-none rounded-lg border border-border bg-surface p-2.5 text-sm text-foreground outline-none focus:border-petrol"
              />
              <div className="flex justify-end">
                <Button size="sm" disabled={!pasteText.trim()} onClick={() => handleParse(pasteText)}>
                  تحليل النص الملصق
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث داخل المحادثات المستوردة…"
                  aria-label="بحث في المحادثات المستوردة"
                  className="h-8 w-full rounded-lg border border-border bg-surface ps-8 pe-3 text-[12.5px] text-foreground outline-none focus:border-petrol"
                />
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setConversations([]);
                  setSelectedId(null);
                  setPasteText('');
                }}
              >
                اختيار ملف آخر
              </Button>
            </div>

            <div className="grid max-h-[340px] min-h-[240px] gap-3 sm:grid-cols-[240px_1fr]">
              <ul className="space-y-1 overflow-y-auto rounded-xl border border-border/70 bg-surface-subtle/40 p-1.5">
                {visible.map((conv) => {
                  const selected = current?.id === conv.id;
                  return (
                    <li key={conv.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(conv.id)}
                        className={cn(
                          'w-full rounded-lg px-2.5 py-2 text-start transition-colors cursor-pointer',
                          selected ? 'bg-petrol-tint text-petrol font-medium' : 'text-foreground hover:bg-surface-hover',
                        )}
                      >
                        <div className="truncate text-[12.5px]">{conv.title}</div>
                        <div className="mt-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>{SOURCE_LABELS[conv.source]}</span>
                          <span className="font-mono tabular-nums">{conv.messages.length} رسالة</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/70 bg-card">
                {current ? (
                  <>
                    <div className="border-b border-border/60 px-3.5 py-2">
                      <p className="truncate text-sm font-semibold text-foreground">{current.title}</p>
                      <p className="text-[11.5px] text-muted-foreground">
                        المصدر: {SOURCE_LABELS[current.source]} · {current.messages.length} رسالة
                      </p>
                    </div>
                    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-[12.5px]">
                      {current.messages.slice(-8).map((m, idx) => (
                        <div
                          key={idx}
                          className={cn(
                            'rounded-lg px-3 py-2',
                            m.role === 'user' ? 'bg-petrol-tint/50 text-foreground' : 'bg-surface-subtle text-foreground/90',
                          )}
                        >
                          <div className="mb-0.5 text-[10.5px] font-semibold text-muted-foreground">
                            {m.role === 'user' ? 'المستخدم' : 'المساعد السابق'}
                          </div>
                          <p className="line-clamp-4 whitespace-pre-wrap">{m.content}</p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="p-6 text-center text-sm text-muted-foreground">اختر محادثة للمعاينة</p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-foreground">استكمال المحادثة مع الوكيل:</label>
                <select
                  aria-label="الوكيل المستكمل للمحادثة"
                  value={resolvedAgentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm text-foreground outline-none"
                >
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {agentTitle(a).name} — {agentTitle(a).job}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-foreground">ملاحظة أو طلب إضافي (اختياري):</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="مثال: كمّل بناءً على أسعار سوان الحالية"
                  className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button size="md" variant="ghost" onClick={onClose}>
                إلغاء
              </Button>
              <Button size="md" disabled={!current || !resolvedAgentId} onClick={continueSelected}>
                <MessageSquare className="size-4" />
                استكمال المحادثة مع الوكيل
                <ArrowLeft className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
};
