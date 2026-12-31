import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Send, Globe, CheckSquare, Square, Camera } from 'lucide-react';
import { Shortcut, TabContext } from '../types/extension';
import { ensureScreenshotPermission } from '../services/chrome';
import { buildSlashItems, slashQuery } from './chatUtils';

interface ChatInputProps {
  onSend: (text: string, includeContext: boolean, attachScreenshot: boolean) => void;
  onStop: () => void;
  isBusy: boolean;
  activeTab: TabContext | null;
  includeTabContext: boolean;
  onToggleTabContext: () => void;
  shortcuts: Shortcut[];
  agentPrompts: string[];
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSend,
  onStop,
  isBusy,
  activeTab,
  includeTabContext,
  onToggleTabContext,
  shortcuts,
  agentPrompts,
}) => {
  const [text, setText] = useState('');
  const [attachScreenshot, setAttachScreenshot] = useState(false);
  const [shotDenied, setShotDenied] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const query = slashQuery(text);
  const slashItems = useMemo(
    () => (query === null ? [] : buildSlashItems(shortcuts, agentPrompts, query)),
    [query, shortcuts, agentPrompts]
  );
  const showSlashMenu = query !== null && slashItems.length > 0;

  useEffect(() => {
    setSlashIndex(0);
  }, [query]);

  const handleSubmit = () => {
    if (!text.trim() || isBusy) return;
    onSend(text.trim(), includeTabContext, attachScreenshot);
    setText('');
    setAttachScreenshot(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const pickSlash = (prompt: string) => {
    setText(prompt);
    setSlashIndex(0);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((i) => (i + 1) % slashItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((i) => (i - 1 + slashItems.length) % slashItems.length);
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
        e.preventDefault();
        pickSlash(slashItems[Math.min(slashIndex, slashItems.length - 1)].prompt);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="p-2.5 bg-slate-950 border-t border-white/10 select-none relative">
      {/* "/" shortcuts menu */}
      {showSlashMenu && (
        <div
          className="absolute bottom-full inset-x-2.5 mb-1 max-h-56 overflow-y-auto rounded-xl bg-slate-900 border border-white/10 shadow-2xl shadow-black/50 py-1 z-20"
          data-testid="slash-menu"
        >
          {slashItems.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => pickSlash(item.prompt)}
              onMouseEnter={() => setSlashIndex(idx)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-start transition-colors cursor-pointer ${
                idx === slashIndex ? 'bg-indigo-500/15 text-slate-100' : 'text-slate-300'
              }`}
            >
              <span className="text-[11px] font-medium truncate">{item.label}</span>
              <span className="text-[9px] font-mono text-slate-500 shrink-0">{item.group}</span>
            </button>
          ))}
        </div>
      )}

      {/* Context pill toggle */}
      {activeTab && (
        <div className="flex items-center justify-between mb-1.5 px-1">
          <button
            type="button"
            onClick={onToggleTabContext}
            className={`flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full transition-all duration-150 cursor-pointer ${
              includeTabContext
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'bg-white/5 text-slate-400 border border-white/5 hover:text-slate-200'
            }`}
            title="تضمين محتوى الصفحة المفتوحة (نص + عناصر تفاعلية) ليقرأها الوكيل ويتصرف عليها"
          >
            <Globe className="w-3 h-3" />
            <span className="truncate max-w-[200px]">{activeTab.title}</span>
            {includeTabContext ? (
              <CheckSquare className="w-3 h-3 text-indigo-400" />
            ) : (
              <Square className="w-3 h-3 text-slate-500" />
            )}
          </button>

          <button
            type="button"
            onClick={async () => {
              if (!attachScreenshot) {
                const ok = await ensureScreenshotPermission();
                if (!ok) {
                  setShotDenied(true);
                  return;
                }
              }
              setShotDenied(false);
              setAttachScreenshot((v) => !v);
            }}
            className={`flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full transition-all duration-150 cursor-pointer ${
              attachScreenshot
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-white/5 text-slate-400 border border-white/5 hover:text-slate-200'
            }`}
            title="إرفاق لقطة شاشة للصفحة الحالية مع الرسالة"
            aria-pressed={attachScreenshot}
          >
            <Camera className="w-3 h-3" />
            <span>لقطة</span>
          </button>
        </div>
      )}

      {/* Input box */}
      <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="relative flex items-end gap-1.5">
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="اسأل MaxP Copilot أو اكتب / للاختصارات…"
          rows={1}
          className="w-full resize-none bg-slate-900 text-slate-100 placeholder:text-slate-500 text-xs rounded-xl px-3 py-2 border border-white/10 focus:border-indigo-500/50 focus:ring-1 focus:ring-indigo-500/30 outline-none max-h-24 overflow-y-auto leading-normal"
        />

        {isBusy ? (
          <button
            type="button"
            onClick={onStop}
            className="flex items-center justify-center w-8 h-8 rounded-xl bg-rose-600 hover:bg-rose-500 text-white shrink-0 shadow-md shadow-rose-600/20 transition-all duration-150 active:scale-[0.95] cursor-pointer"
            title="إيقاف التنفيذ"
            aria-label="إيقاف"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!text.trim()}
            className="flex items-center justify-center w-8 h-8 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600 text-white shrink-0 shadow-md shadow-indigo-600/20 transition-all duration-150 active:scale-[0.95] cursor-pointer"
            title="إرسال (Enter)"
            aria-label="إرسال"
          >
            <Send className="w-3.5 h-3.5 -scale-x-100" />
          </button>
        )}
      </form>
      {attachScreenshot && (
        <div className="flex items-center gap-1 mt-1 px-1 text-[9px] text-emerald-300/80 font-mono">
          <Camera className="w-2.5 h-2.5" /> ستُرفق لقطة شاشة مع الرسالة
        </div>
      )}
      {shotDenied && (
        <div className="mt-1 px-1 text-[9px] text-amber-300/90">
          لقطات الشاشة تحتاج إذن «الوصول إلى جميع المواقع» مرة واحدة من إعدادات المتصفح.
        </div>
      )}
    </div>
  );
};
