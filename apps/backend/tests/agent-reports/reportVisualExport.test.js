const express = require('express');
const request = require('supertest');
const fs = require('fs');
const path = require('path');

const mockPrisma = {
  company: {
    findUnique: jest.fn(),
  },
  agentReport: {
    findFirst: jest.fn(),
  },
  whatsAppSession: {
    findFirst: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

const mockCreateNotification = jest.fn().mockResolvedValue({ id: 'notif-1' });
jest.mock('../../services/notificationService', () => ({
  createNotification: (...args) => mockCreateNotification(...args),
}));

const mockSendImage = jest.fn().mockResolvedValue({ key: { id: 'wa-img-1' } });
const mockSendDocument = jest.fn().mockResolvedValue({ key: { id: 'wa-doc-1' } });
jest.mock('../../services/whatsapp', () => ({
  WhatsAppMessageHandler: {
    sendImage: (...args) => mockSendImage(...args),
    sendDocument: (...args) => mockSendDocument(...args),
  },
}));

let mockUser = {
  id: 'user-1',
  companyId: 'company-swan',
  role: 'COMPANY_ADMIN',
  name: 'Swan Admin',
};

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    if (!mockUser) return res.status(401).json({ success: false });
    req.user = { ...mockUser };
    next();
  },
  requireCompanyAccess: (req, res, next) => next(),
}));

jest.mock('../../middleware/checkAppAccess', () => {
  const checkAppAccess = () => (req, res, next) => next();
  checkAppAccess.checkAppAccess = checkAppAccess;
  return checkAppAccess;
});

jest.mock('../../middleware/performanceOptimization', () => ({
  cacheMiddleware: () => (req, res, next) => next(),
}));

jest.mock('../../controller/reportsController', () => ({
  getReports: (req, res) => res.json({ success: true }),
  getAllReports: (req, res) => res.json({ success: true }),
  getSalesReport: (req, res) => res.json({ success: true }),
  getCustomersReport: (req, res) => res.json({ success: true }),
  getConversationsReport: (req, res) => res.json({ success: true }),
  getProductsReport: (req, res) => res.json({ success: true }),
  getPerformanceReport: (req, res) => res.json({ success: true }),
  getModeratorsReport: (req, res) => res.json({ success: true }),
  getDetailedOrderReport: (req, res) => res.json({ success: true }),
  getOrderStatusAnalytics: (req, res) => res.json({ success: true }),
  getDetailedInventoryReport: (req, res) => res.json({ success: true }),
  getProfitLossReport: (req, res) => res.json({ success: true }),
}));

jest.mock('../../controller/productDeliveryReturnsController', () => ({
  getProductDeliveryReturnsReport: (req, res) => res.json({ success: true }),
}));

const {
  parseMarkdownReportToSpec,
  extractReportSpecFromAgentReport,
  renderReportVisualPng,
  renderReportVisualPdf,
} = require('../../services/agentReports/reportVisualExportService');
const agentReportsRoutes = require('../../routes/agentReportsRoutes');
const reportsRoutes = require('../../routes/reportsRoutes');
const internalRoutes = require('../../routes/internalCapabilitiesRoutes');

const app = express();
app.use(express.json());
app.use('/api/v1/agent-reports', agentReportsRoutes);
app.use('/api/v1/reports', reportsRoutes);
app.use('/api/v1/internal', internalRoutes);

const SAMPLE_WEEKLY_MARKDOWN = `# تقرير سوان الأسبوعي
الفترة: 16 – 22 ديسمبر 2026

\`\`\`maxp-card
{
  "title": "ملخص الأسبوع",
  "subtitle": "16 - 22 ديسمبر 2026",
  "metrics": [
    { "label": "إجمالي المبيعات", "value": "184,500 ج.م", "delta": "+14%" },
    { "label": "عدد الأوردرات", "value": "245", "delta": "+9%" },
    { "label": "ROAS الفعلي", "value": "4.3x", "delta": "+0.5x" }
  ]
}
\`\`\`

## جدول الأهداف مقابل الفعلي
| المؤشر | المستهدف | الفعلي | النسبة |
| --- | --- | --- | --- |
| المبيعات | 160,000 ج.م | 184,500 ج.م | 115% |
| الأوردرات | 220 | 245 | 111% |

## جدول ملخص أداء يومي
| اليوم | الإنفاق | المبيعات | ROAS |
| --- | --- | --- | --- |
| 2026-12-16 | 6,000 ج.م | 25,000 ج.م | 4.17x |
| 2026-12-17 | 6,200 ج.م | 27,100 ج.م | 4.37x |

## جدول حالات الأوردرات اليومية
| اليوم | مؤكد | تم التوصيل | ملغي |
| --- | --- | --- | --- |
| 2026-12-16 | 32 | 28 | 2 |
| 2026-12-17 | 38 | 31 | 3 |
`;

describe('Report Visual Export Service & Routes (esc_bbde1682c386)', () => {
  const createdFiles = [];

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.AI_SERVICE_TOKEN = 'test-service-secret';
    mockUser = {
      id: 'user-1',
      companyId: 'company-swan',
      role: 'COMPANY_ADMIN',
      name: 'Swan Admin',
    };
    mockPrisma.company.findUnique.mockResolvedValue({
      id: 'company-swan',
      name: 'Swan',
      currency: 'ج.م',
      timezone: 'Africa/Cairo',
      phone: '201000000000',
    });
  });

  afterAll(() => {
    for (const p of createdFiles) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {}
    }
    const testDir = path.resolve(__dirname, '../../uploads/reports/company-swan');
    try {
      if (fs.existsSync(testDir)) fs.rmSync(testDir, { recursive: true, force: true });
    } catch {}
  });

  test('parseMarkdownReportToSpec extracts title, period, KPIs, and all 3 tables', () => {
    const spec = parseMarkdownReportToSpec(SAMPLE_WEEKLY_MARKDOWN, {
      companyName: 'Swan',
      currency: 'ج.م',
      timezone: 'Africa/Cairo',
    });

    expect(spec.title).toBe('تقرير سوان الأسبوعي');
    expect(spec.periodLabel).toContain('16');
    expect(spec.companyName).toBe('Swan');
    expect(spec.kpis).toHaveLength(3);
    expect(spec.kpis[0].label).toBe('إجمالي المبيعات');
    expect(spec.tables).toHaveLength(3);
    expect(spec.tables.map((t) => t.title)).toEqual([
      'جدول الأهداف مقابل الفعلي',
      'جدول ملخص أداء يومي',
      'جدول حالات الأوردرات اليومية',
    ]);
  });

  test('renderReportVisualPng produces valid PNG bytes and renderReportVisualPdf produces valid PDF bytes', async () => {
    const spec = parseMarkdownReportToSpec(SAMPLE_WEEKLY_MARKDOWN, { companyName: 'Swan' });
    const pngBuf = await renderReportVisualPng(spec);
    expect(Buffer.isBuffer(pngBuf)).toBe(true);
    expect(pngBuf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);

    // Build a long multi-table spec to exercise multi-page PDF pagination
    const bigSpec = {
      ...spec,
      tables: [
        ...spec.tables,
        {
          title: 'جدول تفصيلي طويل',
          columns: ['اليوم', 'الحملة', 'الإنفاق', 'العائد', 'القرار'],
          rows: Array.from({ length: 45 }, (_, i) => [
            `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
            `حملة سوان أحذية شتوية #${i + 1}`,
            `${(i + 1) * 250} ج.م`,
            `${(i + 1) * 1100} ج.م`,
            i % 3 === 0 ? 'SCALE' : i % 3 === 1 ? 'WATCH' : 'KILL',
          ]),
        },
      ],
    };
    const pdfBuf = await renderReportVisualPdf(bigSpec);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  test('extractReportSpecFromAgentReport falls back to HTML tables when metrics.tables is absent', () => {
    const spec = extractReportSpecFromAgentReport(
      {
        title: 'تقرير HTML',
        html: '<table><tr><th>المنتج</th><th>المبيعات</th></tr><tr><td>بوت حريمي</td><td>12,000 ج.م</td></tr></table>',
        metrics: { period: '2026-12-20', kpis: [{ key: 'rev', label: 'الإيراد', value: 12000, unit: 'ج.م' }] },
      },
      { name: 'Swan', currency: 'ج.م', timezone: 'Africa/Cairo' },
    );
    expect(spec.kpis).toHaveLength(1);
    expect(spec.tables).toHaveLength(1);
    expect(spec.tables[0].columns).toEqual(['المنتج', 'المبيعات']);
  });

  test('GET /api/v1/agent-reports/reports/:id/export supports png and pdf and rejects all', async () => {
    mockPrisma.agentReport.findFirst.mockResolvedValue({
      id: 'rep-1',
      companyId: 'company-swan',
      slug: 'weekly-swan',
      title: 'تقرير سوان الأسبوعي',
      periodLabel: '16-22 Dec',
      summary: 'أداء قوي هذا الأسبوع',
      html: '<div></div>',
      metrics: {
        period: '16-22 Dec',
        kpis: [{ key: 'sales', label: 'المبيعات', value: '184,500', unit: 'ج.م' }],
        items: [{ id: '1', title: 'بوت جلد', severity: 'high', tags: ['best'] }],
        sources: [{ name: 'Meta', status: 'ok' }],
      },
      type: { id: 't1', slug: 'weekly', name: 'تقرير أسبوعي' },
    });

    const pngRes = await request(app).get('/api/v1/agent-reports/reports/rep-1/export?format=png');
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers['content-type']).toContain('image/png');
    expect(pngRes.body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);

    const pdfRes = await request(app).get('/api/v1/agent-reports/reports/rep-1/export?format=pdf');
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const allRes = await request(app).get('/api/v1/agent-reports/reports/all/export?format=png');
    expect(allRes.status).toBe(400);
  });

  test('POST /api/v1/reports/export-visual renders and persists files + shares to inbox', async () => {
    const res = await request(app)
      .post('/api/v1/reports/export-visual')
      .send({
        markdown: SAMPLE_WEEKLY_MARKDOWN,
        format: 'both',
        shareToInbox: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.pngRelativeUrl).toMatch(/^\/uploads\/reports\/company-swan\/.+\.png$/);
    expect(res.body.data.pdfRelativeUrl).toMatch(/^\/uploads\/reports\/company-swan\/.+\.pdf$/);
    expect(res.body.data.sharedInbox).toBe(true);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);

    const diskPng = path.resolve(__dirname, '../..', res.body.data.pngRelativeUrl.replace(/^\//, ''));
    const diskPdf = path.resolve(__dirname, '../..', res.body.data.pdfRelativeUrl.replace(/^\//, ''));
    createdFiles.push(diskPng, diskPdf);
    expect(fs.existsSync(diskPng)).toBe(true);
    expect(fs.existsSync(diskPdf)).toBe(true);
  });

  test('POST /api/v1/internal/reports/export-visual enforces service token and supports WhatsApp delivery', async () => {
    const unauth = await request(app)
      .post('/api/v1/internal/reports/export-visual')
      .send({ companyId: 'company-swan', markdown: SAMPLE_WEEKLY_MARKDOWN });
    expect(unauth.status).toBe(401);

    mockPrisma.whatsAppSession.findFirst.mockResolvedValue({
      id: 'wa-sess-1',
      companyId: 'company-swan',
      status: 'CONNECTED',
    });

    const okRes = await request(app)
      .post('/api/v1/internal/reports/export-visual')
      .set('Authorization', 'Bearer test-service-secret')
      .send({
        companyId: 'company-swan',
        title: 'تقرير سوان الأسبوعي',
        periodLabel: '16–22 ديسمبر 2026',
        kpis: [{ label: 'المبيعات', value: '184,500 ج.م', delta: '+14%' }],
        tables: [
          {
            title: 'الأهداف مقابل الفعلي',
            columns: ['المؤشر', 'المستهدف', 'الفعلي'],
            rows: [['المبيعات', '160,000 ج.م', '184,500 ج.م']],
          },
        ],
        format: 'both',
        shareToInbox: true,
        whatsappPhone: '201099998888',
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.whatsapp.sent).toBe(true);
    expect(mockSendImage).toHaveBeenCalledTimes(1);
    expect(mockSendDocument).toHaveBeenCalledTimes(1);
  });
});
