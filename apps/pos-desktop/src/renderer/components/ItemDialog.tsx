import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { ModifierGroup, Product, Variant } from '../../shared/contract';
import { money } from '../../shared/money';
import { priceOf } from '../lib/cart';
import { choiceProblem, type Choice } from '../lib/order';
import { Button, Dialog, ErrorText, Field } from './ui';

/** Size, extras and notes for one item. */
export function ItemDialog({ product, groups, scanned, initial, onDone, onClose }: {
  product: Product; groups: ModifierGroup[]; scanned: Variant | null; initial?: Choice; onDone: (choice: Choice) => void; onClose: () => void;
}) {
  const [variantId, setVariantId] = useState(scanned?.id ?? (product.variants.length === 1 ? product.variants[0].id : null));
  const [chosen, setChosen] = useState(() => new Set(initial
    ? initial.modifiers.map((row) => row.id)
    : groups.flatMap((group) => group.options.filter((option) => option.isDefault).slice(0, group.selectionType === 'SINGLE' ? 1 : undefined).map((option) => option.id))));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [qty, setQty] = useState(initial?.qty ?? 1);
  const [error, setError] = useState('');

  const variant = product.variants.find((row) => row.id === variantId) ?? null;
  const modifiers = groups.flatMap((group) => group.options).filter((option) => chosen.has(option.id));
  const price = priceOf(product, variant) + modifiers.reduce((sum, row) => sum + row.additionalPrice, 0);

  const toggle = (group: ModifierGroup, id: string) => {
    const next = new Set(chosen);
    const on = next.has(id);
    if (group.selectionType === 'SINGLE') group.options.forEach((option) => next.delete(option.id));
    if (on) next.delete(id);
    else next.add(id);
    setChosen(next);
    setError('');
  };
  const done = () => {
    const problem = product.variants.length && !variant ? 'اختار الحجم' : choiceProblem(groups, chosen);
    if (problem) return setError(problem);
    onDone({ variant, notes: notes.trim(), qty, modifiers: modifiers.map(({ id, name, additionalPrice }) => ({ id, name, additionalPrice })) });
  };

  const option = (key: string, name: string, extra: string, on: boolean, onClick: () => void) => (
    <Button key={key} variant={on ? 'primary' : 'outline'} aria-pressed={on} className="h-12 justify-between! px-3" onClick={onClick}>
      <span className="truncate">{name}</span><span className="font-mono text-xs opacity-80" dir="ltr">{extra}</span>
    </Button>
  );
  return (
    <Dialog title={product.name} wide onClose={onClose}>
      <div className="space-y-5">
        <ErrorText>{error}</ErrorText>
        {product.variants.length > 0 && (
          <section aria-label="الحجم" className="grid grid-cols-3 gap-2">
            {product.variants.map((row) => option(row.id, row.name, money(priceOf(product, row)), row.id === variantId, () => setVariantId(row.id)))}
          </section>
        )}
        {groups.map((group) => (
          <section key={group.id} aria-label={group.name}>
            <h3 className="mb-2 text-sm font-semibold">{group.name}{group.isRequired && <span className="text-persimmon-ink"> *</span>}</h3>
            <div className="grid grid-cols-3 gap-2">
              {group.options.map((row) => option(row.id, row.name, row.additionalPrice ? `+${money(row.additionalPrice)}` : '', chosen.has(row.id), () => toggle(group, row.id)))}
            </div>
          </section>
        ))}
        <Field label="ملاحظات" maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} />
        <div className="flex items-center gap-3">
          <Button variant="outline" className="size-12 px-0" aria-label="نقص الكمية" disabled={qty < 2} onClick={() => setQty(qty - 1)}><Minus className="size-4" /></Button>
          <span className="w-8 text-center font-mono text-lg">{qty}</span>
          <Button variant="outline" className="size-12 px-0" aria-label="زود الكمية" onClick={() => setQty(qty + 1)}><Plus className="size-4" /></Button>
          <Button className="h-12 flex-1" autoFocus onClick={done}>{initial ? 'تعديل' : 'إضافة'}<span className="font-mono">{money(price * qty)}</span></Button>
        </div>
      </div>
    </Dialog>
  );
}
