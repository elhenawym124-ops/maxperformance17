const escapeHtml = (value) =>
  String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const buildQrImg = (raw) => {
  const value = String(raw || '').trim();
  if (!value) return '';
  const src = /^https?:\/\//i.test(value)
    ? value
    : (value.startsWith('data:image') ? value : `data:image/png;base64,${value}`);
  return `<img class="qr" src="${escapeHtml(src)}" alt="QR" />`;
};

function generateMegaWaybillHTML(data = {}) {
  const {
    orderNumber,
    trackingNumber,
    externalShipmentId,
    orderDate,
    receiverName,
    receiverPhone,
    receiverPhone2,
    receiverAddress,
    receiverCity,
    receiverState,
    contents,
    amountToCollect,
    notes,
    qrCode,
    sectorStoreName,
    companyName,
    isExchange,
  } = data;

  const codValue = Number(amountToCollect || 0);
  const formattedCod = `${codValue.toFixed(2)} ج.م`;

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>بوليصة ميجا - ${escapeHtml(orderNumber || trackingNumber || '')}</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 18px; background: #f5f5f5; color: #0f172a; }
.waybill { max-width: 760px; margin: 0 auto; background: #fff; padding: 24px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,.08); }
.header { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 3px solid #b91c1c; padding-bottom: 14px; margin-bottom: 18px; }
.header h1 { color: #b91c1c; font-size: 24px; }
.header .exchange-tag { display: inline-block; margin-inline-start: 8px; padding: 2px 10px; border: 2px solid #b91c1c; border-radius: 6px; background: #fef2f2; color: #991b1b; font-size: 16px; font-weight: 800; vertical-align: middle; }
.header .sub { color: #64748b; font-size: 12px; margin-top: 3px; }
.awb-box { text-align: center; border: 2px dashed #b91c1c; border-radius: 8px; padding: 8px 14px; }
.awb-box .label { font-size: 10px; color: #64748b; font-weight: 700; }
.awb-box .code { font-family: Consolas, monospace; font-size: 19px; font-weight: 800; color: #b91c1c; letter-spacing: .5px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px; }
.card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
.card h3 { font-size: 12px; color: #b91c1c; margin-bottom: 7px; }
.row { display: flex; gap: 6px; font-size: 12px; padding: 3px 0; }
.row .k { color: #64748b; font-weight: 700; min-width: 68px; }
.row .v { flex: 1; word-break: break-word; }
.cod { background: #fef2f2; border-color: #fecaca; }
.cod .v { font-family: Consolas, monospace; font-size: 18px; font-weight: 800; color: #991b1b; }
.contents { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 12px; line-height: 1.6; }
.notes { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; font-size: 12px; line-height: 1.6; }
.qr-wrap { text-align: center; margin: 10px 0; }
.qr { width: 130px; height: 130px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px; background: #fff; }
.print-btn { display: block; width: 200px; margin: 20px auto 0; padding: 11px 22px; background: #b91c1c; color: #fff; border: none; border-radius: 6px; font-size: 14px; font-weight: 700; cursor: pointer; }
@media print { body { background: #fff; padding: 0; } .waybill { box-shadow: none; padding: 8px; } .print-btn { display: none; } }
</style></head>
<body>
<div class="waybill">
  <div class="header">
    <div>
      <h1>بوليصة شحن — ميجا (Mega)${isExchange ? `<span class="exchange-tag">استبدال</span>` : ''}</h1>
      <div class="sub">${escapeHtml(companyName || 'MaxP Shipping')}${sectorStoreName ? ` • ${escapeHtml(sectorStoreName)}` : ''}</div>
    </div>
    <div class="awb-box">
      <div class="label">رقم البوليصة (AWB)</div>
      <div class="code">${escapeHtml(trackingNumber || '—')}</div>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <h3>بيانات المستلم</h3>
      <div class="row"><span class="k">الاسم:</span><span class="v">${escapeHtml(receiverName || 'غير محدد')}</span></div>
      <div class="row"><span class="k">الهاتف:</span><span class="v" dir="ltr">${escapeHtml(receiverPhone || 'غير محدد')}</span></div>
      ${receiverPhone2 ? `<div class="row"><span class="k">هاتف بديل:</span><span class="v" dir="ltr">${escapeHtml(receiverPhone2)}</span></div>` : ''}
      <div class="row"><span class="k">العنوان:</span><span class="v">${escapeHtml(receiverAddress || 'غير محدد')}</span></div>
      <div class="row"><span class="k">المحافظة:</span><span class="v">${escapeHtml(receiverState || receiverCity || 'غير محدد')}</span></div>
    </div>

    <div class="card cod">
      <h3>بيانات الشحنة</h3>
      <div class="row"><span class="k">رقم الطلب:</span><span class="v" dir="ltr">${escapeHtml(orderNumber || 'غير محدد')}</span></div>
      ${externalShipmentId ? `<div class="row"><span class="k">كود ميجا:</span><span class="v" dir="ltr">${escapeHtml(externalShipmentId)}</span></div>` : ''}
      <div class="row"><span class="k">التاريخ:</span><span class="v">${orderDate ? escapeHtml(new Date(orderDate).toLocaleDateString('ar-EG')) : escapeHtml(new Date().toLocaleDateString('ar-EG'))}</span></div>
      <div class="row"><span class="k">التحصيل (COD):</span><span class="v">${formattedCod}</span></div>
    </div>
  </div>

  ${qrCode ? `<div class="qr-wrap">${buildQrImg(qrCode)}</div>` : ''}

  <div class="contents"><strong>محتويات الشحنة:</strong> ${escapeHtml(contents || 'منتجات متنوعة')}</div>
  ${notes ? `<div class="notes"><strong>ملاحظات:</strong> ${escapeHtml(notes)}</div>` : ''}

  <button class="print-btn" onclick="window.print()">طباعة البوليصة</button>
</div>
</body></html>`;
}

module.exports = { generateMegaWaybillHTML };
