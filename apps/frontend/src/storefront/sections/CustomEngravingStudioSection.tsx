import React, { useState } from 'react';

interface CustomEngravingStudioProps {
  settings?: Record<string, unknown>;
}

const ENGRAVING_STYLES = [
  { id: 'classic-serif', label: 'نقش كلاسيكي محفور', fontFamily: 'Georgia, serif' },
  { id: 'arabic-diwani', label: 'خط عربي فاخر', fontFamily: 'Cairo, sans-serif' },
  { id: 'monogram-caps', label: 'مونوجرام حروف بارزة', fontFamily: 'monospace' },
] as const;

const PLACEMENTS = ['ظهر العلبة', 'مشبك السوار', 'لوحة علبة الإهداء'] as const;

const CustomEngravingStudioSection: React.FC<CustomEngravingStudioProps> = ({ settings = {} }) => {
  const title =
    typeof settings.title === 'string' && settings.title.trim()
      ? settings.title.trim()
      : 'استوديو النقش الشخصي المباشر';
  const feeEgp = Number(settings.feeEgp) > 0 ? Number(settings.feeEgp) : 250;

  const [engravingText, setEngravingText] = useState('إهداء خاص • 2026');
  const [styleId, setStyleId] = useState<(typeof ENGRAVING_STYLES)[number]['id']>('arabic-diwani');
  const [placement, setPlacement] = useState<(typeof PLACEMENTS)[number]>('ظهر العلبة');
  const [confirmed, setConfirmed] = useState(false);

  const activeStyle = ENGRAVING_STYLES.find((s) => s.id === styleId) || ENGRAVING_STYLES[0];

  return (
    <section dir="rtl" className="mx-auto my-8 max-w-6xl px-4">
      <div className="grid gap-6 rounded-2xl border border-amber-500/30 bg-slate-950 p-6 text-slate-100 shadow-xl md:grid-cols-2 md:p-8">
        <div className="space-y-4">
          <span className="inline-block rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold tracking-wider text-amber-300">
            BESPOKE ENGRAVING STUDIO
          </span>
          <h2 className="text-2xl font-extrabold text-white">{title}</h2>
          <p className="text-sm text-slate-300">
            اكتب عبارة النقش وشاهد المعاينة الفورية على المعدن قبل تأكيد الطلب (+{feeEgp} ج.م).
          </p>

          <div>
            <label htmlFor="engraving-text-input" className="mb-1.5 block text-xs font-semibold text-slate-300">
              نص النقش (حتى 28 حرفاً)
            </label>
            <input
              id="engraving-text-input"
              type="text"
              maxLength={28}
              value={engravingText}
              onChange={(e) => {
                setEngravingText(e.target.value);
                setConfirmed(false);
              }}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-400"
              placeholder="اكتب الاسم أو التاريخ..."
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {ENGRAVING_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setStyleId(st.id);
                  setConfirmed(false);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  styleId === st.id
                    ? 'border-amber-400 bg-amber-400 text-slate-950'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {PLACEMENTS.map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => {
                  setPlacement(loc);
                  setConfirmed(false);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  placement === loc
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-600'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setConfirmed(true)}
            className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-extrabold text-slate-950 hover:bg-amber-300"
          >
            {confirmed ? 'تم حفظ مواصفات النقش ✓' : 'تأكيد مواصفات النقش'}
          </button>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 p-8 text-center">
          <div className="flex h-48 w-48 flex-col items-center justify-center rounded-full border-4 border-amber-400/50 bg-slate-900/90 p-4 shadow-inner">
            <span className="mb-2 text-[10px] uppercase tracking-widest text-amber-300/80">
              {placement}
            </span>
            <p
              className="break-words text-lg font-bold tracking-wide text-amber-100"
              style={{ fontFamily: activeStyle.fontFamily }}
            >
              {engravingText.trim() || 'معاينة النقش'}
            </p>
            <span className="mt-2 text-[10px] text-slate-400">
              {engravingText.length}/28 حرف
            </span>
          </div>
          {confirmed && (
            <p className="mt-4 text-xs font-semibold text-emerald-300">
              جاهز للتنفيذ: «{engravingText}» ({placement})
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default CustomEngravingStudioSection;
