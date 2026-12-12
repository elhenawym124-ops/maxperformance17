/**
 * تصدير فواتير الوكالة: PDF (PDFKit + تشكيل عربي) و Excel (ExcelJS).
 * كل البناء على السيرفر — عشان العربي يطلع سليم في الملفات بدل مشاكل المتصفح.
 */

const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const { shapeArabic } = require('../utils/arabicShaping');

const FONT = path.join(__dirname, '..', 'fonts', 'NotoSansArabic-Regular.ttf');
const CURRENCY = 'ج.م';
/** Statement currency comes from agency settings; the platform default is only a fallback. */
const currencyOf = (value) => String(value || '').trim() || CURRENCY;

const PRICING_LABELS = {
    RETAINER: 'اشتراك شهري ثابت',
    PERCENT_SPEND: 'نسبة من إنفاق الإعلانات',
    PERCENT_SALES: 'نسبة من المبيعات',
    FIXED_ORDER: 'قيمة ثابتة لكل طلب',
    FIXED_ITEM: 'قيمة ثابتة لكل قطعة',
    HYBRID: 'اشتراك ثابت + عمولة أداء',
};

const money = (value) =>
    (Math.round((Number(value) || 0) * 100) / 100).toLocaleString('en-EG', {
        maximumFractionDigits: 2,
    });

const invoiceNumber = (statement, prefix = 'INV') =>
    `${String(prefix || 'INV').trim().toUpperCase() || 'INV'}-${String(statement.month || '').replace('-', '')}-${String(statement.clientId || '')
        .slice(-6)
        .toUpperCase()}`;

const paymentLabel = (statement) => {
    if (statement.paymentStatus === 'paid' || statement.isPaid) return 'مسددة';
    if (statement.paymentStatus === 'partial') return 'مسددة جزئياً';
    return 'بانتظار التحصيل';
};

const EXTRA_CATEGORY_LABELS = {
    LOGO_DESIGN: 'تصميم هوية بصرية',
    VIDEO_REELS: 'فيديو / ريلز',
    LANDING_PAGE: 'صفحة هبوط',
    PHOTOSHOOT: 'تصوير منتجات',
    COPYWRITING: 'نصوص إعلانية',
    EXTERNAL_EXPENSE: 'مصروف خارجي',
    OTHER: 'خدمة إضافية',
};

const serviceLines = (statement) => {
    const lines = [];
    if (Number(statement.baseAgencyFee) > 0) {
        lines.push({
            title: 'أتعاب إدارة الحملات والتسويق',
            details: statement.calculationExplanation || '',
            kind: 'أتعاب أساسية',
            amount: Number(statement.baseAgencyFee) || 0,
        });
    }
    for (const service of Array.isArray(statement.subscribedServices) ? statement.subscribedServices : []) {
        if (!service || service.status === 'paused') continue;
        if (service.billing === 'ONE_TIME') continue;
        lines.push({
            title: service.name || 'خدمة متعاقد عليها',
            details: 'خدمة شهرية متعاقد عليها',
            kind: 'خدمة متعاقد عليها',
            amount: Number(service.price) || 0,
        });
    }
    for (const extra of Array.isArray(statement.extraServices) ? statement.extraServices : []) {
        lines.push({
            title: extra.title || 'بند إضافي',
            details: extra.notes || '',
            kind: EXTRA_CATEGORY_LABELS[extra.category] || extra.category || 'بند إضافي',
            amount: Number(extra.amount) || 0,
        });
    }
    return lines;
};

/** PDF — كل كشف حساب بيبدأ صفحة جديدة؛ التقسيم متظبط على A4 هامش 34. */
const buildAgencyInvoicesPdf = ({ statements, agencyName, month, currency, invoicePrefix }) =>
    new Promise((resolve, reject) => {
        const cur = currencyOf(currency);
        const doc = new PDFDocument({
            size: 'A4',
            layout: 'portrait',
            margins: { top: 34, bottom: 34, left: 34, right: 34 },
            bufferPages: true,
            info: {
                Title: `كشوف حساب الوكالة - ${month}`,
                Author: agencyName || 'MaxP',
            },
        });

        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.registerFont('Noto', FONT);
        doc.font('Noto');

        const left = 34;
        const right = doc.page.width - 34;
        const width = right - left;
        const pageBottom = doc.page.height - 40;
        const label = (text) => shapeArabic(String(text ?? ''));

        /** أعمدة الجدول من اليمين للشمال: البند ← النوع ← المبلغ. */
        const columns = () => ({
            item: { x: left + 270, width: right - (left + 270) },
            kind: { x: left + 140, width: 125 },
            amount: { x: left, width: 130 },
        });

        const list = Array.isArray(statements) ? statements : [];
        list.forEach((statement, index) => {
            if (index > 0) doc.addPage();

            let y = 36;
            doc.fillColor('#0f3d3e').fontSize(16).text(label(agencyName || 'الوكالة'), left, y, {
                width,
                align: 'center',
            });
            y += 22;
            doc.fillColor('#333333').fontSize(11).text(label('كشف حساب وأتعاب الوكالة'), left, y, {
                width,
                align: 'center',
            });
            y += 17;
            doc.fillColor('#777777').fontSize(8).text(
                label(
                    `فاتورة رقم ${invoiceNumber(statement, invoicePrefix)}  •  شهر ${statement.month}  •  حالة السداد: ${paymentLabel(statement)}`
                ),
                left,
                y,
                { width, align: 'center' }
            );
            y += 16;
            doc.moveTo(left, y).lineTo(right, y).lineWidth(0.8).strokeColor('#c9c9c9').stroke();
            y += 12;

            // بيانات العميل والتعاقد (عمودين)
            const halfWidth = (width - 16) / 2;
            doc.fillColor('#111111').fontSize(9.5).text(
                label(`العميل: ${statement.clientName || ''}`),
                right - halfWidth,
                y,
                { width: halfWidth, height: 14, ellipsis: true, align: 'right' }
            );
            doc.fillColor('#555555').fontSize(8).text(
                label(`نموذج التسعير: ${PRICING_LABELS[statement.pricingModel] || statement.pricingModel || '—'}`),
                left,
                y + 1,
                { width: halfWidth, align: 'right' }
            );
            y += 14;
            const contactBits = [
                statement.contactPerson ? `المسؤول: ${statement.contactPerson}` : null,
                statement.phone ? `الهاتف: ${statement.phone}` : null,
                statement.email ? `البريد: ${statement.email}` : null,
            ].filter(Boolean);
            doc.fillColor('#666666').fontSize(8).text(label(contactBits.join('   •   ') || '—'), left, y, {
                width,
                align: 'right',
            });
            y += 18;

            // ملخص الأداء
            const perf = statement.performance || {};
            const kpis = [
                { title: 'الإنفاق الإعلاني', value: `${money(perf.spend)} ${cur}` },
                { title: 'المبيعات المحققة', value: `${money(perf.sales)} ${cur}` },
                { title: 'ROAS', value: `${money(perf.roas || (perf.spend > 0 ? perf.sales / perf.spend : 0))}x` },
                { title: 'CPA', value: `${money(perf.cpa || (perf.orders > 0 ? perf.spend / perf.orders : 0))} ${cur}` },
            ];
            const boxGap = 8;
            const boxWidth = (width - boxGap * 3) / 4;
            kpis.forEach((kpi, i) => {
                const x = right - boxWidth * (i + 1) - boxGap * i;
                doc.roundedRect(x, y, boxWidth, 38, 5).lineWidth(0.6).strokeColor('#dddddd').stroke();
                doc.fillColor('#777777').fontSize(7).text(label(kpi.title), x + 4, y + 6, {
                    width: boxWidth - 8,
                    align: 'center',
                });
                doc.fillColor('#111111').fontSize(9).text(label(kpi.value), x + 4, y + 20, {
                    width: boxWidth - 8,
                    align: 'center',
                });
            });
            y += 50;

            // جدول البنود
            doc.fillColor('#111111').fontSize(9).text(label('بيان الأتعاب والخدمات'), left, y, {
                width,
                align: 'right',
            });
            y += 14;
            const cols = columns();
            doc.rect(left, y, width, 16).fillColor('#f1f5f4').fill();
            doc.fillColor('#333333').fontSize(7.5);
            doc.text(label('البند'), cols.item.x, y + 4, { width: cols.item.width, align: 'right' });
            doc.text(label('النوع'), cols.kind.x, y + 4, { width: cols.kind.width, align: 'right' });
            doc.text(label('المبلغ'), cols.amount.x, y + 4, { width: cols.amount.width, align: 'right' });
            y += 16;

            const addRow = (row) => {
                const rowHeight = row.details ? 30 : 20;
                if (y + rowHeight > pageBottom - 150) {
                    doc.addPage();
                    y = 50;
                }
                const current = columns();
                doc.fillColor('#111111').fontSize(8).text(label(row.title || ''), current.item.x, y + 4, {
                    width: current.item.width,
                    height: rowHeight - 6,
                    ellipsis: true,
                    align: 'right',
                });
                if (row.details) {
                    doc.fillColor('#8a8a8a').fontSize(6.5).text(label(row.details), current.item.x, y + 15, {
                        width: current.item.width,
                        height: rowHeight - 17,
                        ellipsis: true,
                        align: 'right',
                    });
                }
                doc.fillColor('#555555').fontSize(7).text(label(row.kind || ''), current.kind.x, y + 5, {
                    width: current.kind.width,
                    height: rowHeight - 8,
                    ellipsis: true,
                    align: 'right',
                });
                doc.fillColor('#111111').fontSize(8).text(
                    label(`${money(row.amount)} ${cur}`),
                    current.amount.x,
                    y + 5,
                    { width: current.amount.width, align: 'right' }
                );
                doc.moveTo(left, y + rowHeight).lineTo(right, y + rowHeight).lineWidth(0.4).strokeColor('#ececec').stroke();
                y += rowHeight;
            };
            serviceLines(statement).forEach(addRow);
            y += 10;

            // صندوق الإجماليات
            if (y + 110 > pageBottom) {
                doc.addPage();
                y = 50;
            }
            const boxX = right - 250;
            const boxWidthTotal = 250;
            doc.roundedRect(boxX, y, boxWidthTotal, 100, 6).lineWidth(0.6).strokeColor('#dddddd').stroke();
            let ty = y + 8;
            const totalLine = (title, value, strong) => {
                doc.fillColor(strong ? '#0f3d3e' : '#444444').fontSize(strong ? 9.5 : 8);
                doc.text(label(title), boxX + 90, ty, { width: 150, align: 'right' });
                doc.text(label(value), boxX + 8, ty, { width: 80, align: 'right' });
                ty += strong ? 17 : 14;
            };
            totalLine('أتعاب الوكالة الأساسية', `${money(statement.baseAgencyFee)} ${cur}`);
            if (Number(statement.servicesSum) > 0) {
                totalLine('الخدمات المتعاقد عليها', `${money(statement.servicesSum)} ${cur}`);
            }
            if (Number(statement.extraServicesSum) > 0) {
                totalLine('البنود الإضافية', `${money(statement.extraServicesSum)} ${cur}`);
            }
            totalLine('إجمالي الفاتورة', `${money(statement.totalAmount)} ${cur}`, true);
            totalLine('المسدد', `${money(statement.paidAmount)} ${cur}`);
            totalLine('المتبقي', `${money(statement.remainingAmount)} ${cur}`, true);

            // التوقيع في آخر الصفحة الحالية (يُطبع مرة واحدة لكل فاتورة)
            doc.fillColor('#8a8a8a').fontSize(7).text(
                label(`تاريخ الإصدار: ${new Date().toISOString().slice(0, 10)}  •  توقيع معتمد رقمياً`),
                left,
                doc.page.height - 54,
                { width, align: 'center' }
            );
        });

        if (!list.length) {
            doc.fontSize(12).fillColor('#777777').text(label('لا توجد فواتير لهذا الشهر'), left, 120, {
                width,
                align: 'center',
            });
        }

        doc.end();
    });

/** Excel تفصيلي لفاتورة عميل واحد. */
const buildAgencyInvoiceExcel = async ({ statement, agencyName, currency }) => {
    const cur = currencyOf(currency);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'MaxP';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('فاتورة', { views: [{ rightToLeft: true }] });
    sheet.columns = [
        { key: 'item', width: 42 },
        { key: 'kind', width: 22 },
        { key: 'details', width: 34 },
        { key: 'amount', width: 16 },
    ];

    sheet.mergeCells('A1:D1');
    sheet.getCell('A1').value = agencyName || 'الوكالة';
    sheet.getCell('A1').font = { bold: true, size: 14 };
    sheet.getCell('A1').alignment = { horizontal: 'center' };

    sheet.mergeCells('A2:D2');
    sheet.getCell('A2').value = `كشف حساب ${statement.clientName || ''} — شهر ${statement.month}`;
    sheet.getCell('A2').font = { bold: true, size: 11 };
    sheet.getCell('A2').alignment = { horizontal: 'center' };

    sheet.getRow(4).values = ['البند', 'النوع', 'التفاصيل', 'المبلغ'];
    sheet.getRow(4).font = { bold: true };
    sheet.getRow(4).alignment = { horizontal: 'center' };

    serviceLines(statement).forEach((line) => {
        sheet.addRow([line.title, line.kind, line.details, line.amount]);
    });

    const perf = statement.performance || {};
    sheet.addRow([]);
    sheet.addRow(['إجمالي الفاتورة', '', '', statement.totalAmount]).font = { bold: true };
    sheet.addRow(['المسدد', '', '', statement.paidAmount || 0]);
    sheet.addRow(['المتبقي', '', '', statement.remainingAmount ?? statement.totalAmount]).font = { bold: true };
    sheet.addRow([]);
    sheet.addRow([`الإنفاق الإعلاني: ${money(perf.spend)} ${cur}  •  المبيعات: ${money(perf.sales)} ${cur}`]);
    sheet.addRow([`ROAS: ${money(perf.roas || (perf.spend > 0 ? perf.sales / perf.spend : 0))}x  •  CPA: ${money(perf.cpa)} ${cur}`]);

    sheet.getColumn('amount').numFmt = '#,##0.00';
    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
};

/** Excel ملخّص لكل فواتير الشهر. */
const buildAgencyInvoicesExcel = async ({ statements, agencyName, month, currency }) => {
    const cur = currencyOf(currency);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'MaxP';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(`فواتير ${month}`, { views: [{ rightToLeft: true }] });
    sheet.columns = [
        { header: 'العميل', key: 'client', width: 30 },
        { header: 'نموذج التسعير', key: 'model', width: 24 },
        { header: 'الإنفاق الإعلاني', key: 'spend', width: 16 },
        { header: 'المبيعات', key: 'sales', width: 16 },
        { header: 'أتعاب أساسية', key: 'base', width: 16 },
        { header: 'خدمات متعاقد عليها', key: 'services', width: 18 },
        { header: 'بنود إضافية', key: 'extras', width: 16 },
        { header: 'الإجمالي', key: 'total', width: 16 },
        { header: 'المسدد', key: 'paid', width: 16 },
        { header: 'المتبقي', key: 'remaining', width: 16 },
        { header: 'حالة السداد', key: 'status', width: 16 },
    ];
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { horizontal: 'center' };

    const totals = { spend: 0, sales: 0, base: 0, services: 0, extras: 0, total: 0, paid: 0, remaining: 0 };
    for (const statement of statements) {
        const perf = statement.performance || {};
        sheet.addRow({
            client: statement.clientName || '',
            model: PRICING_LABELS[statement.pricingModel] || statement.pricingModel || '',
            spend: perf.spend || 0,
            sales: perf.sales || 0,
            base: statement.baseAgencyFee || 0,
            services: statement.servicesSum || 0,
            extras: statement.extraServicesSum || 0,
            total: statement.totalAmount || 0,
            paid: statement.paidAmount || 0,
            remaining: statement.remainingAmount ?? statement.totalAmount ?? 0,
            status: paymentLabel(statement),
        });
        totals.spend += perf.spend || 0;
        totals.sales += perf.sales || 0;
        totals.base += statement.baseAgencyFee || 0;
        totals.services += statement.servicesSum || 0;
        totals.extras += statement.extraServicesSum || 0;
        totals.total += statement.totalAmount || 0;
        totals.paid += statement.paidAmount || 0;
        totals.remaining += statement.remainingAmount ?? statement.totalAmount ?? 0;
    }

    const totalRow = sheet.addRow({
        client: `الإجمالي — ${agencyName || ''} (${month})`,
        model: '',
        ...totals,
        status: '',
    });
    totalRow.font = { bold: true };

    ['spend', 'sales', 'base', 'services', 'extras', 'total', 'paid', 'remaining'].forEach((key) => {
        sheet.getColumn(key).numFmt = '#,##0.00';
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
};

module.exports = {
    buildAgencyInvoicesPdf,
    buildAgencyInvoiceExcel,
    buildAgencyInvoicesExcel,
    invoiceNumber,
    CURRENCY,
};
