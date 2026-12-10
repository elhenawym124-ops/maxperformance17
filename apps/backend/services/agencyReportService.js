/**
 * تقرير أداء العميل (White-label) — PDF على السيرفر.
 *
 * نفس أسلوب فواتير الوكالة: PDFKit + تشكيل عربي + خط Noto، عشان العربي يطلع سليم
 * في الملف بدل مشاكل المتصفح. مفيش أرقام بتتحسب هنا — التقرير بيستقبل أرقام
 * `buildClientStatement` جاهزة، فالشاشة والـPDF والفواتير على نفس المصدر.
 */

const path = require('path');
const PDFDocument = require('pdfkit');
const { shapeArabic } = require('../utils/arabicShaping');

const FONT = path.join(__dirname, '..', 'fonts', 'NotoSansArabic-Regular.ttf');
const DEFAULT_CURRENCY = 'ج.م';
const INK = '#0f3d3e';

const money = (value) =>
    (Math.round((Number(value) || 0) * 100) / 100).toLocaleString('en-EG', {
        maximumFractionDigits: 2,
    });

const num = (value, digits = 0) => (Number(value) || 0).toFixed(digits);

const MONTH_LABELS = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

function monthLabel(month) {
    const [year, m] = String(month || '').split('-');
    const idx = Number(m) - 1;
    if (!year || !MONTH_LABELS[idx]) return String(month || '');
    return `${MONTH_LABELS[idx]} ${year}`;
}

/**
 * @param {object} report
 * @param {{name?:string,phone?:string,email?:string,website?:string,address?:string}} report.brand
 * @param {{name?:string,contactPerson?:string}} report.client
 * @param {string} report.month
 * @param {string} [report.currency]
 * @param {{spend:number,sales:number,orders:number,units?:number,roas:number,cpa:number,aov:number}} report.current
 * @param {Array<{month:string,spend:number,sales:number,orders:number,roas:number}>} report.history
 * @returns {Promise<Buffer>}
 */
const buildClientPerformancePdf = (report = {}) =>
    new Promise((resolve, reject) => {
        const brand = report.brand || {};
        const client = report.client || {};
        const cur = String(report.currency || '').trim() || DEFAULT_CURRENCY;
        const current = report.current || {};
        const history = Array.isArray(report.history) ? report.history : [];

        const doc = new PDFDocument({
            size: 'A4',
            layout: 'portrait',
            margins: { top: 34, bottom: 34, left: 34, right: 34 },
            info: {
                Title: `تقرير أداء ${client.name || ''} - ${report.month || ''}`,
                Author: brand.name || 'MaxP',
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
        const label = (text) => shapeArabic(String(text ?? ''));
        const center = (text, y, size, color) => {
            doc.fillColor(color || '#111111').fontSize(size).text(label(text), left, y, {
                width,
                align: 'center',
            });
        };

        // ── الهيدر ───────────────────────────────────────────────
        let y = 40;
        center(brand.name || 'الوكالة', y, 17, INK);
        y += 24;
        center('تقرير أداء شهري', y, 11, '#333333');
        y += 18;
        center(
            `${client.name || '—'}  •  ${monthLabel(report.month)}  •  تاريخ الإصدار: ${new Date()
                .toISOString()
                .slice(0, 10)}`,
            y,
            8,
            '#777777',
        );
        y += 18;
        doc.moveTo(left, y).lineTo(right, y).lineWidth(0.8).strokeColor('#c9c9c9').stroke();
        y += 18;

        // ── مؤشرات الشهر ─────────────────────────────────────────
        const kpis = [
            { title: 'الإنفاق الإعلاني', value: `${money(current.spend)} ${cur}` },
            { title: 'المبيعات المحققة', value: `${money(current.sales)} ${cur}` },
            { title: 'عدد الطلبات', value: num(current.orders) },
            { title: 'ROAS', value: `${num(current.roas, 2)}x` },
            { title: 'تكلفة الطلب (CPA)', value: `${money(current.cpa)} ${cur}` },
            { title: 'متوسط قيمة الطلب', value: `${money(current.aov)} ${cur}` },
        ];

        const gap = 8;
        const boxWidth = (width - gap * 2) / 3;
        const boxHeight = 46;
        kpis.forEach((kpi, index) => {
            const row = Math.floor(index / 3);
            const col = index % 3;
            const x = right - boxWidth * (col + 1) - gap * col;
            const boxY = y + (boxHeight + gap) * row;
            doc.roundedRect(x, boxY, boxWidth, boxHeight, 5).lineWidth(0.6).strokeColor('#dddddd').stroke();
            doc.fillColor('#777777').fontSize(7).text(label(kpi.title), x + 6, boxY + 8, {
                width: boxWidth - 12,
                align: 'right',
            });
            doc.fillColor('#111111').fontSize(10).text(label(kpi.value), x + 6, boxY + 22, {
                width: boxWidth - 12,
                align: 'right',
            });
        });
        y += boxHeight * 2 + gap + 26;

        // ── آخر ٦ شهور ──────────────────────────────────────────
        doc.fillColor('#111111').fontSize(9).text(label('الأداء خلال آخر ٦ شهور'), left, y, {
            width,
            align: 'right',
        });
        y += 16;

        const cols = {
            month: { x: right - 120, width: 120 },
            spend: { x: right - 250, width: 120 },
            sales: { x: right - 380, width: 120 },
            orders: { x: left + 90, width: 60 },
            roas: { x: left, width: 80 },
        };

        doc.rect(left, y, width, 16).fillColor('#f1f5f4').fill();
        doc.fillColor('#333333').fontSize(7.5);
        doc.text(label('الشهر'), cols.month.x, y + 4, { width: cols.month.width, align: 'right' });
        doc.text(label('الإنفاق'), cols.spend.x, y + 4, { width: cols.spend.width, align: 'right' });
        doc.text(label('المبيعات'), cols.sales.x, y + 4, { width: cols.sales.width, align: 'right' });
        doc.text(label('طلبات'), cols.orders.x, y + 4, { width: cols.orders.width, align: 'right' });
        doc.text(label('ROAS'), cols.roas.x, y + 4, { width: cols.roas.width, align: 'right' });
        y += 16;

        const rows = history.length
            ? history
            : [{ month: report.month, spend: current.spend, sales: current.sales, orders: current.orders, roas: current.roas }];

        rows.forEach((row) => {
            if (y > doc.page.height - 110) {
                doc.addPage();
                y = 50;
            }
            doc.fillColor('#111111').fontSize(8);
            doc.text(label(monthLabel(row.month)), cols.month.x, y + 5, { width: cols.month.width, align: 'right' });
            doc.text(label(money(row.spend)), cols.spend.x, y + 5, { width: cols.spend.width, align: 'right' });
            doc.text(label(money(row.sales)), cols.sales.x, y + 5, { width: cols.sales.width, align: 'right' });
            doc.text(label(num(row.orders)), cols.orders.x, y + 5, { width: cols.orders.width, align: 'right' });
            doc.text(label(`${num(row.roas, 2)}x`), cols.roas.x, y + 5, { width: cols.roas.width, align: 'right' });
            doc.moveTo(left, y + 20).lineTo(right, y + 20).lineWidth(0.4).strokeColor('#ececec').stroke();
            y += 20;
        });

        // ── الفوتر ──────────────────────────────────────────────
        const contact = [brand.phone, brand.email, brand.website, brand.address].filter(Boolean).join('  •  ');
        doc.fillColor('#8a8a8a').fontSize(7).text(label(contact || ''), left, doc.page.height - 56, {
            width,
            align: 'center',
        });
        doc.fillColor('#b0b0b0').fontSize(6.5).text(
            label('تقرير آلي مبني على بيانات الحملات المسجلة على المنصة'),
            left,
            doc.page.height - 44,
            { width, align: 'center' },
        );

        doc.end();
    });

module.exports = {
    buildClientPerformancePdf,
    monthLabel,
    DEFAULT_CURRENCY,
};
