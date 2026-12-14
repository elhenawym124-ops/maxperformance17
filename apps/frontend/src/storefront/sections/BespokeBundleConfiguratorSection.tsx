import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

interface BespokeBundleConfiguratorProps {
  settings?: Record<string, unknown>;
}

const CASE_OPTIONS = [
  { id: 'steel', label: 'فولاذ 316L مصقول', delta: 0 },
  { id: 'obsidian', label: 'تيتانيوم أوبسيديان داكن', delta: 2400 },
  { id: 'champagne', label: 'طلاء ذهب شامبين 18K', delta: 3800 },
] as const;

const STRAP_OPTIONS = [
  { id: 'fkm', label: 'مطاط FKM رياضي', delta: 0 },
  { id: 'alligator', label: 'جلد تمساح إيطالي', delta: 1250 },
  { id: 'bracelet', label: 'سوار فولاذي متكامل', delta: 1900 },
] as const;

const BOX_OPTIONS = [
  { id: 'standard', label: 'علبة الأتيليه القياسية', delta: 0 },
  { id: 'vault', label: 'خزنة سفر جلدية + أداة تبديل', delta: 950 },
] as const;

const BespokeBundleConfiguratorSection: React.FC<BespokeBundleConfiguratorProps> = ({
  settings = {},
}) => {
  const title =
    typeof settings.title === 'string' && settings.title.trim()
      ? settings.title.trim()
      : 'مُكوّن الباقة المخصصة وحاسبة السعر الفوري';
  const basePrice = Number(settings.basePrice) > 0 ? Number(settings.basePrice) : 18500;

  const [caseId, setCaseId] = useState<(typeof CASE_OPTIONS)[number]['id']>('steel');
  const [strapId, setStrapId] = useState<(typeof STRAP_OPTIONS)[number]['id']>('alligator');
  const [boxId, setBoxId] = useState<(typeof BOX_OPTIONS)[number]['id']>('standard');

  const totalPrice = useMemo(() => {
    const c = CASE_OPTIONS.find((x) => x.id === caseId)?.delta ?? 0;
    const s = STRAP_OPTIONS.find((x) => x.id === strapId)?.delta ?? 0;
    const b = BOX_OPTIONS.find((x) => x.id === boxId)?.delta ?? 0;
    return basePrice + c + s + b;
  }, [basePrice, caseId, strapId, boxId]);

  return (
    <section dir="rtl" className="mx-auto my-8 max-w-6xl px-4">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm md:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-xs font-extrabold uppercase tracking-widest text-amber-700">
              INTERACTIVE CONFIGURATOR
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-foreground">{title}</h2>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-50 px-4 py-2 text-end">
            <div className="text-xs text-muted-foreground">السعر التقديري الفوري</div>
            <div className="text-2xl font-extrabold text-slate-900">
              {totalPrice.toLocaleString('en-US')} ج.م
            </div>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <div className="space-y-2 rounded-xl border border-border p-4">
            <h3 className="text-sm font-bold">1. خامة العلبة</h3>
            {CASE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCaseId(opt.id)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold ${
                  caseId === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-border bg-background text-foreground'
                }`}
              >
                <span>{opt.label}</span>
                <span>{opt.delta > 0 ? `+${opt.delta}` : 'مشمول'}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-xl border border-border p-4">
            <h3 className="text-sm font-bold">2. السوار الأساسي</h3>
            {STRAP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStrapId(opt.id)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold ${
                  strapId === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-border bg-background text-foreground'
                }`}
              >
                <span>{opt.label}</span>
                <span>{opt.delta > 0 ? `+${opt.delta}` : 'مشمول'}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-xl border border-border p-4">
            <h3 className="text-sm font-bold">3. التغليف والحماية</h3>
            {BOX_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBoxId(opt.id)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold ${
                  boxId === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-border bg-background text-foreground'
                }`}
              >
                <span>{opt.label}</span>
                <span>{opt.delta > 0 ? `+${opt.delta}` : 'مشمول'}</span>
              </button>
            ))}

            <Link
              to="/shop"
              className="mt-3 block w-full rounded-xl bg-amber-600 py-2.5 text-center text-xs font-extrabold text-white hover:bg-amber-500"
            >
              تصفح القطع المتاحة للشراء
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

export default BespokeBundleConfiguratorSection;
