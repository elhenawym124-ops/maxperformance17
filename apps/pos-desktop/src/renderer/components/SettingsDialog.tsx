import { useEffect, useState, type FormEvent } from 'react';
import type { Bootstrap, DeviceSettings, PosSettings, Receipt, Station } from '../../shared/contract';
import { Trash2 } from 'lucide-react';
import { parseAmount } from '../../shared/money';
import { call, messageOf } from '../lib/bridge';
import { AmountField, Button, Dialog, ErrorText, inputClass, Toggle } from './ui';

const sample = (company: string, settings: PosSettings): Receipt => ({
  company, header: settings.receiptHeader, footer: settings.receiptFooter, receiptNumber: 'TEST', soldAt: new Date().toISOString(),
  cashier: 'تجربة', lines: [{ name: 'منتج تجريبي', qty: 2, price: 50 }], subtotal: 100, discount: 0, serviceCharge: 0, tax: 0, taxRate: 0,
  pricesIncludeTax: false, total: 100, payments: [{ method: 'CASH', amount: 100 }], cashReceived: 100, change: 0,
});

/** Where kitchen tickets come out. None: the receipt printer. */
function Stations({ stations, printers, categories, onChange, onAdd }: {
  stations: Station[]; printers: string[]; categories: { id: string; name: string }[];
  onChange: (index: number, next: Partial<Station> | null) => void; onAdd: () => void;
}) {
  return (
    <div className="space-y-3 border-t pt-3">
      <h3 className="text-sm font-semibold">طابعات المطبخ</h3>
      {stations.map((station, index) => (
        <div key={index} role="group" aria-label={station.name} className="space-y-2 border-b pb-3">
          <div className="flex gap-2">
            <input aria-label="اسم القسم" maxLength={30} className={inputClass} defaultValue={station.name}
              onBlur={(event) => event.target.value !== station.name && onChange(index, { name: event.target.value.trim() })} />
            <Button variant="outline" className="shrink-0 px-3 font-mono" aria-label="عرض ورق القسم" onClick={() => onChange(index, { paperWidth: station.paperWidth === 80 ? 58 : 80 })}>{station.paperWidth}</Button>
            <Button variant="outline" className="shrink-0 px-3" aria-label={`حذف ${station.name}`} onClick={() => onChange(index, null)}><Trash2 className="size-4" /></Button>
          </div>
          <select aria-label="طابعة القسم" className={inputClass} value={station.printerName ?? ''} onChange={(event) => onChange(index, { printerName: event.target.value || null })}>
            <option value="">بدون طابعة</option>
            {printers.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <Toggle label="الكلام بيطلع مقطوع من الطرف" checked={Boolean(station.narrow)} onChange={(narrow) => onChange(index, { narrow })} />
          <div className="flex flex-wrap gap-1">
            <Button variant={station.categoryIds.length ? 'outline' : 'primary'} aria-pressed={!station.categoryIds.length} className="h-8 px-3 text-[13px]" onClick={() => onChange(index, { categoryIds: [] })}>كل الباقي</Button>
            {categories.map(({ id, name }) => {
              const on = station.categoryIds.includes(id);
              return (
                <Button key={id} variant={on ? 'primary' : 'outline'} aria-pressed={on} className="h-8 px-3 text-[13px]"
                  onClick={() => onChange(index, { categoryIds: on ? station.categoryIds.filter((row) => row !== id) : [...station.categoryIds, id] })}>{name}</Button>
              );
            })}
          </div>
        </div>
      ))}
      <Button variant="outline" className="w-full" onClick={onAdd}>إضافة قسم</Button>
    </div>
  );
}

export function SettingsDialog({ boot, device, categories, onDevice, onSettings, onClose }: {
  boot: Bootstrap; device: DeviceSettings; categories: { id: string; name: string }[]; onDevice: (device: DeviceSettings) => void; onSettings: (settings: PosSettings) => void; onClose: () => void;
}) {
  const [printers, setPrinters] = useState<string[]>([]);
  const [draft, setDraft] = useState(boot.settings);
  const [tax, setTax] = useState(String(boot.settings.taxRate));
  const [maxDiscount, setMaxDiscount] = useState(String(boot.settings.maxCashierDiscountPercent));
  const cafe = boot.mode === 'CAFE';
  const [service, setService] = useState(String(boot.settings.serviceChargeRate));
  const [tables, setTables] = useState(boot.settings.tableNames.join('\n'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call(window.cashier.printers()).then(setPrinters, () => {});
  }, []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };
  const saveDevice = (patch: Partial<DeviceSettings>) => void run(async () => onDevice(await call(window.cashier.saveDevice(patch))));
  const patch = (next: Partial<PosSettings>) => setDraft((current) => ({ ...current, ...next }));

  const save = (event: FormEvent) => {
    event.preventDefault();
    const taxRate = parseAmount(tax);
    const maxCashierDiscountPercent = parseAmount(maxDiscount);
    const serviceChargeRate = parseAmount(service);
    const tableNames = tables.split('\n').map((name) => name.trim()).filter(Boolean);
    if (!(taxRate <= 100) || !(maxCashierDiscountPercent <= 100) || !(serviceChargeRate <= 100)) return setError('النسبة لازم تكون من 0 إلى 100');
    void run(async () => {
      onSettings(await call(window.cashier.saveSettings({ ...draft, taxRate, maxCashierDiscountPercent, serviceChargeRate, tableNames })));
      onClose();
    });
  };
  const saveStation = (index: number, next: Partial<Station> | null) => saveDevice({
    stations: device.stations.flatMap((station, at) => (at !== index ? [station] : next ? [{ ...station, ...next }] : [])),
  });
  // A printer that was unplugged still shows as the chosen one.
  const known = [device.printerName, ...device.stations.map((station) => station.printerName)].filter((name): name is string => Boolean(name));
  const names = [...new Set([...known, ...printers])];

  return (
    <Dialog title="الإعدادات" wide={boot.canManage} onClose={busy ? undefined : onClose}>
      <ErrorText>{error}</ErrorText>
      <div className={boot.canManage ? 'grid grid-cols-2 gap-6' : ''}>
        <section aria-label="الجهاز ده" className="space-y-3">
          <h3 className="text-sm font-semibold">الجهاز ده</h3>
          <label className="block"><span className="mb-1 block text-[13px] font-medium">الطابعة</span>
            <select className={inputClass} value={device.printerName ?? ''} onChange={(event) => saveDevice({ printerName: event.target.value || null })}>
              <option value="">بدون طابعة</option>
              {names.map((name) => <option key={name} value={name}>{name}</option>)}
            </select></label>
          <div role="group" aria-label="عرض الورق" className="grid grid-cols-2 gap-2">
            {([80, 58] as const).map((width) => (
              <Button key={width} variant={device.paperWidth === width ? 'primary' : 'outline'} aria-pressed={device.paperWidth === width}
                onClick={() => saveDevice({ paperWidth: width })}><span className="font-mono">{width}</span> مم</Button>
            ))}
          </div>
          <Toggle label="الكلام بيطلع مقطوع من الطرف" checked={device.narrow} onChange={(narrow) => saveDevice({ narrow })} />
          <Toggle label="طباعة بعد كل بيعة" checked={device.autoPrint} onChange={(autoPrint) => saveDevice({ autoPrint })} />
          <Toggle label="فتح الدرج مع الكاش" checked={device.openDrawer} onChange={(openDrawer) => saveDevice({ openDrawer })} />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" disabled={busy || !device.printerName}
              onClick={() => void run(async () => void await call(window.cashier.printReceipt(sample(boot.company.name, draft))))}>تجربة الطباعة</Button>
            <Button variant="outline" className="flex-1" disabled={busy || !device.printerName}
              onClick={() => void run(async () => void await call(window.cashier.openDrawer()))}>تجربة الدرج</Button>
          </div>
          {cafe && <Stations stations={device.stations} printers={names} categories={categories} onChange={saveStation}
            onAdd={() => saveDevice({ stations: [...device.stations, { name: device.stations.length ? 'البار' : 'المطبخ', printerName: device.printerName, paperWidth: device.paperWidth, narrow: device.narrow, categoryIds: [] }] })} />}
        </section>
        {boot.canManage && (
          <form onSubmit={save} aria-label="الشركة" className="space-y-3">
            <h3 className="text-sm font-semibold">الشركة</h3>
            <div className="grid grid-cols-2 gap-3">
              <AmountField label="الضريبة %" value={tax} onChange={(event) => setTax(event.target.value)} />
              <AmountField label="أقصى خصم للكاشير %" value={maxDiscount} onChange={(event) => setMaxDiscount(event.target.value)} />
            </div>
            {cafe && (
              <>
                <AmountField label="خدمة الصالة %" value={service} onChange={(event) => setService(event.target.value)} />
                <label className="block"><span className="mb-1 block text-[13px] font-medium">الطاولات (كل طاولة في سطر)</span>
                  <textarea rows={4} className={`${inputClass} h-auto py-2`} value={tables} onChange={(event) => setTables(event.target.value)} /></label>
              </>
            )}
            <Toggle label="الأسعار شاملة الضريبة" checked={draft.pricesIncludeTax} onChange={(pricesIncludeTax) => patch({ pricesIncludeTax })} />
            <Toggle label="البيع بعد نفاد المخزون" checked={draft.allowNegativeStock} onChange={(allowNegativeStock) => patch({ allowNegativeStock })} />
            <Toggle label="البيع من غير نت" checked={draft.allowOfflineSales} onChange={(allowOfflineSales) => patch({ allowOfflineSales })} />
            <Toggle label="الكاشير يقدر يلغي ويرجّع" checked={draft.cashierCanReturn} onChange={(cashierCanReturn) => patch({ cashierCanReturn })} />
            <label className="block"><span className="mb-1 block text-[13px] font-medium">خزنة كاش الورديات</span>
              <select className={inputClass} value={draft.treasuryAccountId ?? ''} onChange={(event) => patch({ treasuryAccountId: event.target.value || null })}>
                <option value="">بدون ترحيل</option>
                {boot.treasuryAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
              </select></label>
            {([['receiptHeader', 'أعلى الإيصال'], ['receiptFooter', 'أسفل الإيصال']] as const).map(([key, label]) => (
              <label key={key} className="block"><span className="mb-1 block text-[13px] font-medium">{label}</span>
                <textarea rows={2} maxLength={500} className={`${inputClass} h-auto py-2`} value={draft[key] ?? ''} onChange={(event) => patch({ [key]: event.target.value })} /></label>
            ))}
            <Button type="submit" className="w-full" disabled={busy}>حفظ</Button>
          </form>
        )}
      </div>
    </Dialog>
  );
}
