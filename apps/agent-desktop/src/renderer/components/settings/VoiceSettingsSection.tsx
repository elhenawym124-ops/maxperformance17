import React, { useEffect, useState } from 'react';
import { Mic, Plus, Sparkles, Volume2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import type { AppState } from '@/hooks/useAppState';

const SAMPLE_TERMS = ['بوسطة', 'أرامكس', 'إنستاباي', 'فودافون كاش', 'كاش أون ديليفري', 'ميتا أدز', 'ROAS', 'سوان'];

export const VoiceSettingsSection: React.FC<{ app: AppState }> = ({ app }) => {
  const [vocab, setVocab] = useState(app.settings.voiceCustomVocabulary ?? '');

  useEffect(() => {
    setVocab(app.settings.voiceCustomVocabulary ?? '');
  }, [app.settings.voiceCustomVocabulary]);

  const saveVocab = async (next: string) => {
    const clean = next.trim().slice(0, 400);
    setVocab(clean);
    await app.updateSettings({ voiceCustomVocabulary: clean });
    toast.success('تم حفظ قاموس الإملاء الصوتي');
  };

  const appendTerm = (term: string) => {
    const parts = vocab
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.includes(term)) return;
    const next = [...parts, term].join('، ');
    setVocab(next);
    void app.updateSettings({ voiceCustomVocabulary: next });
  };

  const rate = app.settings.voiceSpeechRate ?? 1;
  const maxSec = app.settings.voiceMaxRecordingSeconds ?? 180;

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <Mic className="mt-0.5 size-4 shrink-0 text-petrol" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">قاموس مصطلحات الإملاء المخصص (STT)</h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">
              أضف أسماء منتجاتك، البراند، شركات الشحن، أو الاختصارات التي تستخدمها يوميًا ليُفرّغها الإملاء الصوتي بدقة 100% (حتى 400 حرف).
            </p>
          </div>
        </div>

        <textarea
          rows={3}
          maxLength={400}
          value={vocab}
          onChange={(e) => setVocab(e.target.value)}
          placeholder="مثال: سوان، بوسطة، أرامكس، شوزات حريمي، كاش أون ديليفري، ROAS…"
          aria-label="قاموس مصطلحات الإملاء الصوتي"
          className="w-full resize-none rounded-lg border border-border bg-surface p-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Sparkles className="size-3 text-petrol" />
            إضافة سريعة:
          </span>
          {SAMPLE_TERMS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => appendTerm(term)}
              className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface px-2 py-0.5 text-[11.5px] text-muted-foreground hover:border-petrol/40 hover:text-foreground cursor-pointer"
            >
              <Plus className="size-3" />
              {term}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
            {vocab.length} / 400 حرف
          </span>
          <Button size="sm" onClick={() => void saveVocab(vocab)}>
            حفظ القاموس
          </Button>
        </div>
      </section>

      <section className="rounded-xl border border-border/70 bg-card px-4 py-1">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
          <div className="min-w-0">
            <div className="text-sm text-foreground">الحد الأقصى لمدة التسجيل الصوتي</div>
            <p className="text-[12px] text-muted-foreground">يتوقف التسجيل تلقائيًا ويبدأ التفريغ عند بلوغ الحد</p>
          </div>
          <select
            aria-label="الحد الأقصى لمدة التسجيل الصوتي"
            value={maxSec}
            onChange={(e) => void app.updateSettings({ voiceMaxRecordingSeconds: Number(e.target.value) })}
            className="h-8 rounded-lg border border-border bg-surface px-2.5 font-mono text-[12px] tabular-nums text-foreground outline-none cursor-pointer"
          >
            <option value={60}>60 ثانية</option>
            <option value={120}>120 ثانية</option>
            <option value={180}>180 ثانية</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm text-foreground">
              <Volume2 className="size-3.5 text-petrol" />
              قراءة ردود الوكيل صوتيًا تلقائيًا في وضع الصوت
            </div>
            <p className="text-[12px] text-muted-foreground">تتوقف القراءة فورًا عند بدء الكتابة أو الإملاء (Barge-in)</p>
          </div>
          <Switch
            checked={Boolean(app.settings.voiceAutoRead)}
            onCheckedChange={(checked) => void app.updateSettings({ voiceAutoRead: checked })}
            ariaLabel="قراءة ردود الوكيل صوتيًا تلقائيًا"
          />
        </div>

        <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
          <div className="min-w-0">
            <div className="text-sm text-foreground">سرعة القراءة الصوتية</div>
            <p className="text-[12px] text-muted-foreground">التحكم بسرعة نطق الوكيل أثناء القراءة الصوتية</p>
          </div>
          <span className="flex items-center gap-2.5">
            <input
              type="range"
              min={0.8}
              max={1.4}
              step={0.1}
              aria-label="سرعة القراءة الصوتية"
              value={rate}
              onChange={(e) => void app.updateSettings({ voiceSpeechRate: Number(e.target.value) })}
              className="w-28 accent-petrol cursor-pointer"
            />
            <span className="w-10 text-end font-mono text-[12px] tabular-nums text-muted-foreground">
              {rate.toFixed(1)}x
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <div className="text-sm text-foreground">تفضيل الردود الصوتية المختصرة</div>
            <p className="text-[12px] text-muted-foreground">إجابات مركّزة ومباشرة مناسبة للاستماع أثناء العمل</p>
          </div>
          <Switch
            checked={Boolean(app.settings.voiceConciseReplies)}
            onCheckedChange={(checked) => void app.updateSettings({ voiceConciseReplies: checked })}
            ariaLabel="تفضيل الردود الصوتية المختصرة"
          />
        </div>
      </section>
    </div>
  );
};
