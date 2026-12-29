import { barcodeSvg } from './barcode';
import type { KitchenTicket, PaymentMethod, Receipt, ReturnSlip, ServiceType, Shift, Station } from './contract';
import { money } from './money';

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'كاش',
  CARD: 'فيزا',
  WALLET: 'محفظة',
  INSTAPAY: 'إنستاباي',
};
export const SERVICE_LABEL: Record<ServiceType, string> = { DINE_IN: 'صالة', TAKEAWAY: 'تيك أواي', DELIVERY: 'دليفري' };
const methodLabel = (method: string) => METHOD_LABEL[method as PaymentMethod] ?? method;

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });

/** What thermal heads really print on each roll; the rest is margin the paper does not take. */
export const PRINTABLE_MM = { 80: 72, 58: 48 } as const;

/** Black on white, no greys: a thermal head has only one colour. Semibold, as regular strokes are a single dot wide there. */
function page(width: 80 | 58, body: string): string {
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
@page{margin:0}
*{margin:0;padding:0;box-sizing:border-box}
body{width:${PRINTABLE_MM[width]}mm;margin:0 auto;padding:2mm 0 6mm;color:#000;background:#fff;
font:600 ${width === 80 ? 13 : 11}px/1.45 "Segoe UI",Tahoma,Arial,sans-serif}
.c{text-align:center}.b{font-weight:700}h1{font-size:1.45em}.pre{white-space:pre-line}
.r{display:flex;justify-content:space-between;gap:2mm}
.r>:last-child{white-space:nowrap}.n{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
svg{display:block;margin:3mm auto 0}.i{margin:1mm 0;break-inside:avoid;overflow-wrap:anywhere}.t{font-size:1.3em;font-weight:700}
.big{font-size:2em;font-weight:700;line-height:1.2}.x{border:2px solid #000;padding:1mm}.k{font-size:1.35em;font-weight:700}
hr{border:0;border-top:1px dashed #000;margin:2mm 0}
</style></head><body>${body}</body></html>`;
}

const row = (label: string, value: string, className = '') =>
  `<div class="r ${className}"><span>${label}</span><span class="n">${value}</span></div>`;

export function receiptHtml(receipt: Receipt, width: 80 | 58): string {
  const lines = receipt.lines.map((line) =>
    `<div class="i"><div>${escapeHtml(line.name)}</div>${(line.modifiers ?? []).map((name) => `<div>+ ${escapeHtml(name)}</div>`).join('')}${row(`<span class="n">${line.qty} × ${money(line.price)}</span>`, money(line.qty * line.price))}</div>`);
  const taxLabel = receipt.pricesIncludeTax ? `شامل ضريبة ${receipt.taxRate}%` : `ضريبة ${receipt.taxRate}%`;
  const split = receipt.payments.length > 1;
  return page(width, [
    `<h1 class="c">${escapeHtml(receipt.company)}</h1>`,
    receipt.header ? `<div class="c pre">${escapeHtml(receipt.header)}</div>` : '',
    receipt.unpaid ? '<div class="c b">شيك غير مدفوع</div>' : '',
    receipt.orderNo ? `<div class="c big n">${escapeHtml(receipt.orderNo)}</div>` : '',
    receipt.serviceType ? `<div class="c b">${escapeHtml(receipt.serviceType === 'DINE_IN' ? receipt.tableName ?? '' : SERVICE_LABEL[receipt.serviceType])}</div>` : '',
    '<hr>',
    receipt.unpaid ? '' : row('فاتورة', escapeHtml(receipt.receiptNumber), 'b'),
    row('التاريخ', dateTime(receipt.soldAt)),
    row('الكاشير', escapeHtml(receipt.cashier)),
    ...[receipt.customer?.name, receipt.customer?.phone, receipt.customer?.address].map((value) => (value ? `<div>${escapeHtml(value)}</div>` : '')),
    '<hr>', ...lines, '<hr>',
    receipt.discount || receipt.serviceCharge || (receipt.tax && !receipt.pricesIncludeTax) ? row('المجموع', money(receipt.subtotal)) : '',
    receipt.discount ? row('خصم', `-${money(receipt.discount)}`) : '',
    receipt.serviceCharge ? row('خدمة', money(receipt.serviceCharge)) : '',
    receipt.tax ? row(taxLabel, money(receipt.tax)) : '',
    row('الإجمالي', money(receipt.total), 't'),
    ...(split || (receipt.payments[0] && receipt.payments[0].method !== 'CASH')
      ? receipt.payments.map((payment) => row(methodLabel(payment.method), money(payment.amount))) : []),
    receipt.credit ? row('رصيد استبدال', money(receipt.credit)) : '',
    receipt.cashReceived != null ? row('المدفوع', money(receipt.cashReceived)) : '',
    receipt.cashReceived != null ? row('الباقي', money(receipt.change), 'b') : '',
    receipt.footer ? `<hr><div class="c pre">${escapeHtml(receipt.footer)}</div>` : '',
    receipt.unpaid ? '' : barcodeSvg(receipt.receiptNumber, PRINTABLE_MM[width]),
  ].join(''));
}

export function returnHtml(slip: ReturnSlip, width: 80 | 58): string {
  return page(width, [
    `<h1 class="c">${escapeHtml(slip.company)}</h1><div class="c b">${slip.exchange ? 'استبدال' : 'مرتجع'}</div><hr>`,
    row('فاتورة', escapeHtml(slip.receiptNumber), 'b'),
    row('التاريخ', dateTime(slip.at)),
    row('الكاشير', escapeHtml(slip.cashier)),
    '<hr>',
    ...slip.lines.map((line) => `<div class="i">${line.qty} × ${escapeHtml(line.name)}</div>`),
    '<hr>',
    row(slip.exchange ? 'رصيد استبدال' : `رُد ${METHOD_LABEL[slip.method]}`, money(slip.amount), 't'),
    slip.reason ? `<div>${escapeHtml(slip.reason)}</div>` : '',
  ].join(''));
}

export function ticketHtml(ticket: KitchenTicket, width: 80 | 58, station: string): string {
  const cancelled = ticket.kind === 'VOID';
  return page(width, [
    cancelled ? '<div class="c big x">إلغاء</div>' : '',
    ticket.copy ? '<div class="c k x">نسخة مكررة</div>' : '',
    `<div class="c big">${escapeHtml(ticket.serviceType === 'DINE_IN' ? ticket.tableName ?? '' : SERVICE_LABEL[ticket.serviceType])}</div>`,
    ticket.orderNo ? `<div class="c k n">${escapeHtml(ticket.orderNo)}</div>` : '',
    ticket.customerName ? `<div class="c">${escapeHtml(ticket.customerName)}</div>` : '',
    row(escapeHtml([station, ticket.by].filter(Boolean).join(' · ')), new Date(ticket.at).toLocaleTimeString('en-GB', { timeStyle: 'short' })),
    '<hr>',
    ...ticket.lines.map((line) => [
      `<div class="i"><div class="k">${line.qty} × ${escapeHtml(line.name)}</div>`,
      ...line.modifiers.map((name) => `<div class="b">+ ${escapeHtml(name)}</div>`),
      line.notes ? `<div class="b">* ${escapeHtml(line.notes)}</div>` : '',
      '</div>',
    ].join('')),
  ].join(''));
}

/** Each line goes to the station that names its category, else to the one for everything else, else to the first. */
export function splitTicket(ticket: KitchenTicket, stations: Station[]): { station: Station; ticket: KitchenTicket }[] {
  const rest = stations.find((station) => !station.categoryIds.length) ?? stations[0];
  const target = (categoryId: string | null) =>
    stations.find((station) => categoryId !== null && station.categoryIds.includes(categoryId)) ?? rest;
  return stations
    .map((station) => ({ station, ticket: { ...ticket, lines: ticket.lines.filter((line) => target(line.categoryId) === station) } }))
    .filter((part) => part.ticket.lines.length > 0);
}

export function shiftHtml(shift: Shift, company: string, width: 80 | 58): string {
  const { totals } = shift;
  const methods = (title: string, amounts: Partial<Record<string, number>>) =>
    Object.entries(amounts).map(([method, value]) => row(`${title} ${methodLabel(method)}`, money(value ?? 0)));
  return page(width, [
    `<h1 class="c">${escapeHtml(company)}</h1><div class="c b">تقرير الوردية</div><hr>`,
    row('الكاشير', escapeHtml(shift.cashierName)),
    row('من', dateTime(shift.openedAt)),
    shift.closedAt ? row('إلى', dateTime(shift.closedAt)) : '',
    '<hr>',
    ...(totals ? [
      row('عدد الفواتير', String(totals.salesCount)),
      row('المبيعات', money(totals.salesTotal), 'b'),
      totals.discountTotal ? row('الخصومات', money(totals.discountTotal)) : '',
      ...methods('مبيعات', totals.payments),
      ...methods('مرتجع', totals.refunds),
      totals.cashIn ? row('كاش داخل', money(totals.cashIn)) : '',
      totals.cashOut ? row('كاش خارج', money(totals.cashOut)) : '',
      '<hr>',
    ] : []),
    row('رصيد البداية', money(shift.openingCash)),
    shift.expectedCash != null ? row('المفروض في الدرج', money(shift.expectedCash)) : '',
    shift.countedCash != null ? row('المعدود', money(shift.countedCash)) : '',
    shift.difference != null ? row(differenceLabel(shift.difference), money(Math.abs(shift.difference)), 't') : '',
  ].join(''));
}

export const differenceLabel = (difference: number): string =>
  (difference < 0 ? 'عجز' : difference > 0 ? 'زيادة' : 'الفرق');
