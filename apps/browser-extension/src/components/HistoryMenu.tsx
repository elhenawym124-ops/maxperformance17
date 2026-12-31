import React from 'react';
import { History, MessageSquare, Loader2 } from 'lucide-react';
import { ChatSession } from '../types/extension';

interface HistoryMenuProps {
  sessions: ChatSession[];
  currentId: string | null;
  loading: boolean;
  onOpen: (id: string) => void;
  onNewChat: () => void;
}

const when = (s: ChatSession) => {
  const raw = s.updatedAt || s.createdAt;
  const d = raw ? new Date(raw) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';
};

export const HistoryMenu: React.FC<HistoryMenuProps> = ({ sessions, currentId, loading, onOpen, onNewChat }) => (
  <div
    className="absolute top-[46px] inset-x-2 z-30 rounded-xl bg-slate-900 border border-white/10 shadow-2xl shadow-black/60 overflow-hidden"
    data-testid="history-menu"
  >
    <button
      type="button"
      onClick={onNewChat}
      className="w-full flex items-center gap-2 px-3 py-2 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-500/10 border-b border-white/5 transition-colors cursor-pointer"
    >
      <History className="w-3.5 h-3.5" />
      محادثة جديدة
    </button>

    <div className="max-h-72 overflow-y-auto py-1">
      {loading && (
        <div className="flex items-center gap-2 px-3 py-3 text-[10px] text-slate-500">
          <Loader2 className="w-3 h-3 animate-spin" /> جارِ تحميل السجل…
        </div>
      )}
      {!loading && sessions.length === 0 && (
        <div className="px-3 py-3 text-[10px] text-slate-500">لا توجد محادثات محفوظة بعد.</div>
      )}
      {sessions.map((s) => {
        const generic = !s.title || s.title === 'جلسة جديدة';
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onOpen(s.id)}
            className={`w-full flex items-start gap-2 px-3 py-2 text-start transition-colors cursor-pointer ${
              s.id === currentId ? 'bg-indigo-500/10' : 'hover:bg-white/5'
            }`}
            data-testid="history-item"
          >
            <MessageSquare className="w-3.5 h-3.5 mt-0.5 text-slate-500 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] text-slate-200 truncate">
                {generic ? 'محادثة' : s.title}
              </span>
              <span className="block text-[9px] font-mono text-slate-500">
                {when(s)}
                {s.messageCount ? ` · ${s.messageCount} رسالة` : ''}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  </div>
);
