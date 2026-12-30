import React, { useState } from 'react';
import { X, ShieldCheck, Zap } from 'lucide-react';
import { ApprovalMode, ExtensionSettings, Shortcut } from '../types/extension';
import { normalizeDomainPattern } from '../background/allowlist';

const label = 'block text-[10px] font-medium text-slate-400 mb-1';

/** Approval mode + agent actions toggle + the sites the assistant may read/act on. */
export const AgentControls: React.FC<{
  settings: ExtensionSettings;
  onChange: (patch: Partial<ExtensionSettings>) => void;
}> = ({ settings, onChange }) => {
  const [siteInput, setSiteInput] = useState('');

  const addSite = () => {
    const domain = normalizeDomainPattern(siteInput);
    if (!domain) return;
    if (!settings.agentSites.includes(domain)) onChange({ agentSites: [...settings.agentSites, domain] });
    setSiteInput('');
  };

  return (
    <div className="space-y-3">
      <div>
        <label className={label}>موافقة التنفيذ على الصفحات</label>
        <select
          value={settings.approvalMode}
          onChange={(e) => onChange({ approvalMode: e.target.value as ApprovalMode })}
          className="w-full bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-500 cursor-pointer"
          aria-label="موافقة التنفيذ"
        >
          <option value="ask" className="bg-slate-900">اسألني قبل كل فعل (موصى به)</option>
          <option value="auto" className="bg-slate-900">نفّذ تلقائيًا بدون سؤال</option>
        </select>
        <label className="flex items-center gap-2 mt-2 text-[10px] text-slate-400 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.agentActionsEnabled}
            onChange={(e) => onChange({ agentActionsEnabled: e.target.checked })}
            className="accent-indigo-500"
          />
          <Zap className="w-3 h-3" />
          السماح للوكيل طلب أفعال على الصفحة (ضغط / كتابة / تنقّل)
        </label>
      </div>

      <div>
        <label className={`${label} flex items-center gap-1`}>
          <ShieldCheck className="w-3 h-3 text-slate-500" />
          المواقع المسموح للمساعد بالوصول إليها
        </label>
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {settings.agentSites.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1 ps-2 pe-1 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300"
            >
              {s}
              <button
                type="button"
                onClick={() => onChange({ agentSites: settings.agentSites.filter((x) => x !== s) })}
                className="p-0.5 rounded-full text-slate-500 hover:text-rose-300 cursor-pointer"
                title={`إزالة ${s}`}
                aria-label={`إزالة ${s}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={siteInput}
            onChange={(e) => setSiteInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSite();
              }
            }}
            placeholder="example.com"
            className="flex-1 min-w-0 bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-slate-200 outline-none focus:border-indigo-500"
            aria-label="موقع جديد"
          />
          <button
            type="button"
            onClick={addSite}
            disabled={!normalizeDomainPattern(siteInput)}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-slate-300 text-[10px] font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-default"
          >
            إضافة
          </button>
        </div>
      </div>
    </div>
  );
};

/** "/" shortcuts CRUD (saved prompts). */
export const ShortcutManager: React.FC<{
  shortcuts: Shortcut[];
  onChange: (next: Shortcut[]) => void;
}> = ({ shortcuts, onChange }) => {
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');

  const add = () => {
    const n = name.trim();
    const p = prompt.trim();
    if (!n || !p) return;
    onChange([...shortcuts, { id: `sc_${Date.now()}`, name: n, prompt: p }]);
    setName('');
    setPrompt('');
  };

  return (
    <div>
      <label className={label}>اختصارات «/»</label>
      <div className="space-y-1 mb-1.5">
        {shortcuts.map((s) => (
          <div key={s.id} className="flex items-center gap-2 px-2 py-1 rounded-lg bg-white/5 border border-white/5">
            <span className="text-[11px] font-semibold text-indigo-300 shrink-0">/{s.name}</span>
            <span className="flex-1 min-w-0 text-[10px] text-slate-400 truncate">{s.prompt}</span>
            <button
              type="button"
              onClick={() => onChange(shortcuts.filter((x) => x.id !== s.id))}
              className="p-0.5 rounded text-slate-500 hover:text-rose-300 cursor-pointer"
              title="حذف"
              aria-label={`حذف ${s.name}`}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
      <div className="space-y-1.5">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اسم الاختصار (مثال: تلخيص)"
          className="w-full bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 outline-none focus:border-indigo-500"
          aria-label="اسم الاختصار"
        />
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="النص الذي سيُرسل"
          rows={2}
          className="w-full resize-none bg-slate-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 outline-none focus:border-indigo-500"
          aria-label="نص الاختصار"
        />
        <button
          type="button"
          onClick={add}
          disabled={!name.trim() || !prompt.trim()}
          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-slate-300 text-[10px] font-semibold transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-default"
        >
          حفظ الاختصار
        </button>
      </div>
    </div>
  );
};
