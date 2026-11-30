/**
 * Agent Reports Acceptance Test Suite (Ticket AR-1)
 *
 * Verifies:
 * Gate 2: Isolation & multi-tenant security:
 *   - No auth -> 401
 *   - No app access -> 403
 *   - Cross-company access -> 404
 *   - Super admin with companyId -> 200
 * Gate 3: Real Upload of large self-contained HTML (0.5MB - 2MB):
 *   - POST /reports returns 201 with generated slug & sizeBytes
 *   - GET /reports/:id/html returns exact identical raw HTML content (byte-matching)
 * Gate 4: Sorting & Pagination:
 *   - 3 reports in type -> returned newest first (createdAt DESC) and total=3
 * Gate 5: Deleting type with existing reports -> 409 Conflict
 * Guard: HTML > 12MB -> 400 with Arabic error message
 * Guard: Empty HTML -> 400 with Arabic error message
 */

const mockPrisma = {
  agentReportType: {
    count: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  agentReport: {
    count: jest.fn(),
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  agentReportRun: {
    count: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
  getSharedPrismaClientAsync: async () => mockPrisma,
}));

jest.mock('../../services/notificationService', () => ({
  createNotification: jest.fn().mockResolvedValue({ id: 'notif-1' }),
}));

let mockUser = {
  id: 'user-1',
  companyId: 'company-1',
  role: 'COMPANY_ADMIN',
  name: 'Merchant Admin',
};

let appAccessGranted = true;

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => {
    if (!mockUser) {
      return res.status(401).json({ success: false, message: 'Unauthenticated' });
    }
    req.user = { ...mockUser };
    next();
  },
}));

jest.mock('../../middleware/checkAppAccess', () => {
  const checkAppAccess = (slug) => (req, res, next) => {
    if (req.user?.role === 'SUPER_ADMIN') {
      return next();
    }
    if (!appAccessGranted) {
      return res.status(403).json({ success: false, message: `تطبيق ${slug} غير مفعّل` });
    }
    next();
  };
  checkAppAccess.checkAppAccess = checkAppAccess;
  return checkAppAccess;
});

const express = require('express');
const request = require('supertest');
const agentReportsRoutes = require('../../routes/agentReportsRoutes');
const { CSV_HEADER } = require('../../services/agentReports/reportHelpers');

const app = express();
app.use('/api/v1/agent-reports', agentReportsRoutes);

const validMetrics = () => ({
  period: '2026-11-29',
  kpis: [
    { key: 'items_new', label: 'عناصر جديدة', value: 12, unit: 'عنصر', delta: '+3' },
    { key: 'sources_ok', label: 'مصادر ناجحة', value: 5 },
  ],
  items: [
    {
      id: 'item-1',
      title: 'إطلاق نموذج جديد',
      url: 'https://openai.com/news/model',
      severity: 'high',
      tags: ['llm'],
    },
  ],
  sources: [
    { name: 'openai.com', url: 'https://openai.com', status: 'ok', fetchedAt: '2026-11-29T06:00:00Z' },
  ],
  coverage: { sourcesOk: 1, sourcesTotal: 1, itemsNew: 1, windowHours: 24 },
});

const validReportRow = (overrides = {}) => ({
  id: 'rep-1',
  companyId: 'company-1',
  typeId: 'type-1',
  title: 'تقرير اختبار',
  slug: 'ai-update-2026-11-29-abcdef',
  periodLabel: '2026-11-29',
  summary: 'ملخص التقرير',
  sizeBytes: 120,
  status: 'PUBLISHED',
  createdBy: 'Merchant Admin',
  createdAt: new Date('2026-11-29T06:00:00Z'),
  updatedAt: new Date('2026-11-29T06:00:00Z'),
  tags: ['ai', 'competitors'],
  metrics: validMetrics(),
  type: { id: 'type-1', slug: 'ai-update', name: 'إبديت الذكاء الاصطناعي', icon: 'sparkles' },
  ...overrides,
});

describe('Ticket AR-1 — Agent Reports Acceptance Gates', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    appAccessGranted = true;
    mockUser = {
      id: 'user-1',
      companyId: 'company-1',
      role: 'COMPANY_ADMIN',
      name: 'Merchant Admin',
    };
  });

  describe('Gate 2: Isolation & Multi-Tenant Security', () => {
    test('Without token / unauthenticated -> 401', async () => {
      mockUser = null;
      const res = await request(app).get('/api/v1/agent-reports/types');
      expect(res.status).toBe(401);
    });

    test('Company without app access -> 403', async () => {
      appAccessGranted = false;
      const res = await request(app).get('/api/v1/agent-reports/types');
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    test('Cross-tenant access: accessing report belonging to another company -> 404', async () => {
      // User is from company-1, report in DB belongs to company-2
      mockPrisma.agentReport.findFirst.mockResolvedValue(null);

      const res = await request(app).get('/api/v1/agent-reports/reports/report-other-tenant');
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(mockPrisma.agentReport.findFirst).toHaveBeenCalledWith({
        where: { id: 'report-other-tenant', companyId: 'company-1' },
        include: expect.any(Object),
      });
    });

    test('SUPER_ADMIN can pass companyId query param and access company types -> 200', async () => {
      mockUser = {
        id: 'super-admin-1',
        role: 'SUPER_ADMIN',
        name: 'Super Admin',
      };
      mockPrisma.agentReportType.count.mockResolvedValue(1);
      mockPrisma.agentReportType.findMany.mockResolvedValue([
        {
          id: 'type-c2-1',
          companyId: 'company-2',
          slug: 'ai-update',
          name: 'إبديت الذكاء الاصطناعي',
          reportsCount: 0,
          _count: { reports: 0 },
        },
      ]);

      const res = await request(app).get('/api/v1/agent-reports/types?companyId=company-2');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPrisma.agentReportType.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: 'company-2', isActive: true },
        }),
      );
    });
  });

  describe('Gate 3: Real Upload of large self-contained HTML (0.5MB - 2MB)', () => {
    test('POST /reports with ~1MB HTML -> 201, sizeBytes calculated, GET /html returns identical content', async () => {
      // Build a realistic self-contained HTML payload of ~1MB (1,048,576 bytes)
      const repeatCount = 20000;
      const repeatedRow = '<tr><td>Metric Item</td><td>98.5%</td><td>Active</td></tr>\n';
      const largeHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>تقرير الذكاء الاصطناعي الضخم</title>
  <style>body { font-family: sans-serif; } table { width: 100%; border-collapse: collapse; }</style>
</head>
<body>
  <h1>تقرير الأداء التشغيلي المجمع</h1>
  <table>
    <thead><tr><th>المؤشر</th><th>النسبة</th><th>الحالة</th></tr></thead>
    <tbody>
      ${repeatedRow.repeat(repeatCount)}
    </tbody>
  </table>
  <footer>نهاية التقرير المكتفي بذاته</footer>
</body>
</html>`;

      const expectedBytes = Buffer.byteLength(largeHtml, 'utf8');
      expect(expectedBytes).toBeGreaterThanOrEqual(500 * 1024); // >= 0.5MB
      expect(expectedBytes).toBeLessThanOrEqual(2 * 1024 * 1024); // <= 2MB

      const typeMock = {
        id: 'type-ai-1',
        companyId: 'company-1',
        slug: 'ai-update',
        name: 'إبديت الذكاء الاصطناعي',
      };
      mockPrisma.agentReportType.findFirst.mockResolvedValue(typeMock);

      let savedReportData = null;
      mockPrisma.agentReport.create.mockImplementation(async ({ data }) => {
        savedReportData = {
          id: 'report-large-123',
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          type: { id: typeMock.id, slug: typeMock.slug, name: typeMock.name, icon: 'sparkles' },
        };
        return savedReportData;
      });

      // 1. Upload report
      const uploadRes = await request(app)
        .post('/api/v1/agent-reports/reports')
        .send({
          typeId: 'type-ai-1',
          title: 'تقرير تشغيل الذكاء الاصطناعي الأسبوعي',
          periodLabel: '2026-11-03',
          summary: 'تقرير يضم أكثر من 20,000 سجل تم تحليله بالكامل.',
          html: largeHtml,
          metrics: validMetrics(),
        });

      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.success).toBe(true);
      expect(uploadRes.body.data.sizeBytes).toBe(expectedBytes);
      expect(uploadRes.body.data.slug).toMatch(/^ai-update-\d{4}-\d{2}-\d{2}-[a-f0-9]{6}$/);

      // 2. Fetch raw HTML via GET /reports/:id/html
      mockPrisma.agentReport.findFirst.mockResolvedValue({
        id: 'report-large-123',
        companyId: 'company-1',
        slug: uploadRes.body.data.slug,
        html: largeHtml,
      });

      const htmlRes = await request(app).get('/api/v1/agent-reports/reports/report-large-123/html');
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.headers['content-type']).toContain('text/html');
      expect(htmlRes.text.length).toBe(largeHtml.length);
      // Byte-for-byte identity check
      expect(Buffer.from(htmlRes.text).equals(Buffer.from(largeHtml))).toBe(true);
      // Check start and end bytes
      expect(htmlRes.text.startsWith('<!DOCTYPE html>')).toBe(true);
      expect(htmlRes.text.endsWith('</html>')).toBe(true);
    });

    test('POST /reports with HTML > 12MB -> 400 error in Arabic', async () => {
      // Create string > 12MB (e.g. 12.5MB)
      const oversizedHtml = 'A'.repeat(12.5 * 1024 * 1024);

      const res = await request(app)
        .post('/api/v1/agent-reports/reports')
        .send({
          typeSlug: 'ai-update',
          title: 'تقرير متضخم جدا',
          html: oversizedHtml,
          metrics: validMetrics(),
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('12 ميجابايت');
    });

    test('POST /reports with empty HTML -> 400 error in Arabic', async () => {
      const res = await request(app)
        .post('/api/v1/agent-reports/reports')
        .send({
          typeSlug: 'ai-update',
          title: 'تقرير بدون محتوى',
          html: '   ',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('محتوى التقرير (HTML) مطلوب');
    });
  });

  describe('Gate 4: Sorting & Pagination', () => {
    test('Type with 3 reports returns newest first and total=3', async () => {
      const d1 = new Date('2026-11-01T10:00:00Z');
      const d2 = new Date('2026-11-02T10:00:00Z');
      const d3 = new Date('2026-11-03T10:00:00Z');

      const mockItems = [
        validReportRow({ id: 'rep-3', title: 'تقرير 3 الأحدث', createdAt: d3, typeId: 'type-1' }),
        validReportRow({ id: 'rep-2', title: 'تقرير 2 الأوسط', createdAt: d2, typeId: 'type-1' }),
        validReportRow({ id: 'rep-1', title: 'تقرير 1 الأقدم', createdAt: d1, typeId: 'type-1' }),
      ];

      mockPrisma.agentReport.findMany.mockResolvedValue(mockItems);
      mockPrisma.agentReport.count.mockResolvedValue(3);

      const res = await request(app).get('/api/v1/agent-reports/reports?typeId=type-1');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.total).toBe(3);
      expect(res.body.data.items.length).toBe(3);
      // Newest first
      expect(res.body.data.items[0].id).toBe('rep-3');
      expect(res.body.data.items[1].id).toBe('rep-2');
      expect(res.body.data.items[2].id).toBe('rep-1');
      // Stable ordering: createdAt desc, then id desc
      expect(mockPrisma.agentReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
      );
    });
  });

  describe('Gate 5: Deleting Type with Reports', () => {
    test('DELETE /types/:id when type has reports -> 409 Conflict', async () => {
      mockPrisma.agentReportType.findFirst.mockResolvedValue({
        id: 'type-with-reports',
        companyId: 'company-1',
        name: 'نوع به تقارير',
        _count: { reports: 5 },
      });

      const res = await request(app).delete('/api/v1/agent-reports/types/type-with-reports');
      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('لا يمكن حذف نوع التقرير لوجود تقارير مرتبطة به');
      expect(mockPrisma.agentReportType.delete).not.toHaveBeenCalled();
    });

    test('DELETE /types/:id when type has 0 reports -> 200 Success', async () => {
      mockPrisma.agentReportType.findFirst.mockResolvedValue({
        id: 'type-empty',
        companyId: 'company-1',
        name: 'نوع فارغ',
        _count: { reports: 0 },
      });
      mockPrisma.agentReportType.delete.mockResolvedValue({ id: 'type-empty' });

      const res = await request(app).delete('/api/v1/agent-reports/types/type-empty');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPrisma.agentReportType.delete).toHaveBeenCalledWith({
        where: { id: 'type-empty' },
      });
    });
  });

  describe('ARC-1 P1: metrics are mandatory and round-trip intact', () => {
    const typeMock = {
      id: 'type-ai-1',
      companyId: 'company-1',
      slug: 'ai-update',
      name: 'إبديت الذكاء الاصطناعي',
    };

    test('POST /reports without metrics -> 422', async () => {
      const res = await request(app).post('/api/v1/agent-reports/reports').send({
        typeSlug: 'ai-update',
        title: 'تقرير بدون مؤشرات',
        html: '<p>محتوى</p>',
      });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('metrics مطلوب بصيغة صحيحة');
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors.length).toBeGreaterThan(0);
      expect(mockPrisma.agentReport.create).not.toHaveBeenCalled();
    });

    test('POST /reports with metrics missing coverage -> 422', async () => {
      const broken = validMetrics();
      delete broken.coverage;

      const res = await request(app).post('/api/v1/agent-reports/reports').send({
        typeSlug: 'ai-update',
        title: 'تقرير تغطية ناقصة',
        html: '<p>محتوى</p>',
        metrics: broken,
      });

      expect(res.status).toBe(422);
      expect(res.body.errors.some((e) => e.includes('coverage'))).toBe(true);
    });

    test('POST /reports with invalid tags -> 422', async () => {
      const res = await request(app).post('/api/v1/agent-reports/reports').send({
        typeSlug: 'ai-update',
        title: 'تقرير وسوم غلط',
        html: '<p>محتوى</p>',
        metrics: validMetrics(),
        tags: ['x'.repeat(41)],
      });

      expect(res.status).toBe(422);
      expect(res.body.message).toBe('وسوم التقرير غير صالحة');
    });

    test('POST /reports with valid metrics -> 201 and GET /reports/:id returns the same metrics and tags', async () => {
      mockPrisma.agentReportType.findFirst.mockResolvedValue(typeMock);
      const metrics = validMetrics();
      const tags = ['ai', 'competitors'];

      mockPrisma.agentReport.create.mockImplementation(async ({ data }) => ({
        id: 'rep-metrics-1',
        ...data,
        createdAt: new Date('2026-11-29T06:00:00Z'),
        updatedAt: new Date('2026-11-29T06:00:00Z'),
        type: { id: typeMock.id, slug: typeMock.slug, name: typeMock.name, icon: 'sparkles' },
      }));

      const createRes = await request(app).post('/api/v1/agent-reports/reports').send({
        typeSlug: 'ai-update',
        title: 'تقرير بمؤشرات',
        html: '<p>محتوى</p>',
        metrics,
        tags,
      });

      expect(createRes.status).toBe(201);
      expect(createRes.body.data.metrics).toEqual(metrics);
      expect(createRes.body.data.tags).toEqual(tags);
      expect(mockPrisma.agentReport.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ metrics, tags, createdBy: 'Merchant Admin' }),
        }),
      );

      mockPrisma.agentReport.findFirst.mockResolvedValue(
        validReportRow({ id: 'rep-metrics-1', metrics, tags }),
      );

      const readRes = await request(app).get('/api/v1/agent-reports/reports/rep-metrics-1');
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.metrics).toEqual(metrics);
      expect(Array.isArray(readRes.body.data.tags)).toBe(true);
      expect(readRes.body.data.tags).toEqual(tags);
    });

    test('GET /reports list keeps tags and only the KPI summary', async () => {
      mockPrisma.agentReport.findMany.mockResolvedValue([validReportRow()]);
      mockPrisma.agentReport.count.mockResolvedValue(1);

      const res = await request(app).get('/api/v1/agent-reports/reports');
      expect(res.status).toBe(200);
      const item = res.body.data.items[0];
      expect(item.tags).toEqual(['ai', 'competitors']);
      expect(item.metrics).toEqual({ period: '2026-11-29', kpis: validMetrics().kpis });
      expect(item.metrics.items).toBeUndefined();
      expect(item.metrics.sources).toBeUndefined();
    });
  });

  describe('ARC-1 P2: search filters, deterministic paging, export, changes', () => {
    test('from/to/tag/page filters are applied and repeat identically', async () => {
      mockPrisma.agentReport.findMany.mockResolvedValue([validReportRow()]);
      mockPrisma.agentReport.count.mockResolvedValue(3);

      const url =
        '/api/v1/agent-reports/reports?from=2026-11-01&to=2026-11-29&tag=ai,competitors&page=2&limit=2';

      const first = await request(app).get(url);
      const second = await request(app).get(url);

      expect(first.status).toBe(200);
      expect(JSON.stringify(first.body)).toBe(JSON.stringify(second.body));

      const call = mockPrisma.agentReport.findMany.mock.calls[0][0];
      expect(call.where.companyId).toBe('company-1');
      expect(call.where.createdAt.gte).toEqual(new Date('2026-11-01T00:00:00.000Z'));
      expect(call.where.createdAt.lte).toEqual(new Date('2026-11-29T23:59:59.999Z'));
      expect(call.where.tags).toEqual({ hasSome: ['ai', 'competitors'] });
      expect(call.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
      expect(call.take).toBe(2);
      expect(call.skip).toBe(2);

      expect(first.body.data.pagination).toEqual({
        page: 2,
        pageSize: 2,
        total: 3,
        totalPages: 2,
        limit: 2,
        offset: 2,
      });
    });

    test('q searches tags as well as title/summary/period', async () => {
      mockPrisma.agentReport.findMany.mockResolvedValue([]);
      mockPrisma.agentReport.count.mockResolvedValue(0);

      const res = await request(app).get('/api/v1/agent-reports/reports?q=competitors');
      expect(res.status).toBe(200);
      const call = mockPrisma.agentReport.findMany.mock.calls[0][0];
      expect(call.where.OR).toEqual(
        expect.arrayContaining([{ tags: { has: 'competitors' } }]),
      );
    });

    test('export csv -> header + one row, text/csv attachment', async () => {
      mockPrisma.agentReport.findFirst.mockResolvedValue(validReportRow());

      const res = await request(app).get('/api/v1/agent-reports/reports/rep-1/export?format=csv');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.headers['content-disposition']).toContain('.csv');

      const lines = res.text.split('\n');
      expect(lines[0]).toBe(CSV_HEADER);
      expect(lines.length).toBe(2);
      expect(lines[1]).toContain('rep-1');
      expect(lines[1]).toContain('ai-update');
    });

    test('export csv collection -> header + N rows', async () => {
      mockPrisma.agentReport.findMany.mockResolvedValue([
        validReportRow({ id: 'rep-1' }),
        validReportRow({ id: 'rep-2' }),
        validReportRow({ id: 'rep-3' }),
      ]);

      const res = await request(app).get('/api/v1/agent-reports/reports/all/export?format=csv');

      expect(res.status).toBe(200);
      const lines = res.text.split('\n');
      expect(lines[0]).toBe(CSV_HEADER);
      expect(lines.length).toBe(4); // header + 3 reports
    });

    test('export md -> text/markdown with KPI and item sections', async () => {
      mockPrisma.agentReport.findFirst.mockResolvedValue(validReportRow());

      const res = await request(app).get('/api/v1/agent-reports/reports/rep-1/export?format=md');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/markdown');
      expect(res.text).toContain('## مؤشرات الأداء (KPIs)');
      expect(res.text).toContain('## المصادر');
      expect(res.text).toContain('https://openai.com/news/model');
    });

    test('export with unknown format -> 400', async () => {
      const res = await request(app).get('/api/v1/agent-reports/reports/rep-1/export?format=pdf');
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    test('export unknown report -> 404', async () => {
      mockPrisma.agentReport.findFirst.mockResolvedValue(null);
      const res = await request(app).get('/api/v1/agent-reports/reports/missing/export?format=csv');
      expect(res.status).toBe(404);
    });

    test('changes falls back to one entry per legacy report -> >= 3 entries across >= 2 types', async () => {
      mockPrisma.agentReport.findMany.mockResolvedValue([
        {
          id: 'rep-a',
          title: 'تقرير المنافسين اليومي',
          summary: 'ملخص المنافسين',
          metrics: null,
          createdAt: new Date('2026-11-28T06:00:00Z'),
          type: { slug: 'competitor-daily', name: 'المنافسين يومي' },
        },
        {
          id: 'rep-b',
          title: 'تقرير الذكاء الاصطناعي',
          summary: 'ملخص AI',
          metrics: null,
          createdAt: new Date('2026-11-20T06:00:00Z'),
          type: { slug: 'ai-update', name: 'إبديت الذكاء الاصطناعي' },
        },
        {
          id: 'rep-c',
          title: 'تقرير GitHub',
          summary: 'ملخص GitHub',
          metrics: null,
          createdAt: new Date('2026-11-10T06:00:00Z'),
          type: { slug: 'github-daily', name: 'إبديت GitHub' },
        },
      ]);

      const res = await request(app).get(
        '/api/v1/agent-reports/changes?from=2026-11-01&to=2026-11-29',
      );

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(res.body.data.totals.byType).length).toBeGreaterThanOrEqual(2);
      expect(res.body.data.totals.changes).toBe(res.body.data.items.length);
      // Newest first
      expect(res.body.data.items[0].reportId).toBe('rep-a');
      // Legacy entries carry reportId + type
      expect(res.body.data.items[0]).toEqual(
        expect.objectContaining({
          reportId: 'rep-a',
          typeSlug: 'competitor-daily',
          severity: 'info',
        }),
      );
    });

    test('changes expands structured metrics items and dedupes them', async () => {
      mockPrisma.agentReport.findMany.mockResolvedValue([
        {
          id: 'rep-metrics',
          title: 'تقرير بمؤشرات',
          summary: null,
          metrics: {
            period: '2026-11-29',
            kpis: [],
            items: [
              { id: 'x1', title: 'عنصر أول', url: 'https://a.com/1', severity: 'high' },
              { id: 'x1', title: 'عنصر مكرر', url: 'https://a.com/1', severity: 'medium' },
            ],
            sources: [],
            coverage: { sourcesOk: 0, sourcesTotal: 0, itemsNew: 2, windowHours: 24 },
          },
          createdAt: new Date('2026-11-29T06:00:00Z'),
          type: { slug: 'competitor-daily', name: 'المنافسين يومي' },
        },
      ]);

      const res = await request(app).get(
        '/api/v1/agent-reports/changes?from=2026-11-01&to=2026-11-29',
      );

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(1); // deduped by item.id
      expect(res.body.data.items[0].severity).toBe('high');
      expect(res.body.data.items[0].typeSlug).toBe('competitor-daily');
    });
  });

  describe('ARC-1 P6: governance', () => {
    test('POST /types as STAFF -> 403', async () => {
      mockUser = { id: 'staff-1', companyId: 'company-1', role: 'STAFF', name: 'موظف' };

      const res = await request(app)
        .post('/api/v1/agent-reports/types')
        .send({ name: 'نوع جديد', slug: 'new-type' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('مدير الشركة');
      expect(mockPrisma.agentReportType.create).not.toHaveBeenCalled();
    });

    test('POST /types as COMPANY_ADMIN -> 201', async () => {
      mockPrisma.agentReportType.findFirst.mockResolvedValue(null);
      mockPrisma.agentReportType.create.mockImplementation(async ({ data }) => ({
        id: 'type-new',
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const res = await request(app)
        .post('/api/v1/agent-reports/types')
        .send({ name: 'نوع جديد', slug: 'new-type' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    test('PATCH /types/:id and DELETE /types/:id as TEAM_LEADER -> 403', async () => {
      mockUser = { id: 'lead-1', companyId: 'company-1', role: 'TEAM_LEADER', name: 'قائد' };

      const patchRes = await request(app)
        .patch('/api/v1/agent-reports/types/type-1')
        .send({ name: 'تغيير' });
      expect(patchRes.status).toBe(403);

      const deleteRes = await request(app).delete('/api/v1/agent-reports/types/type-1');
      expect(deleteRes.status).toBe(403);
    });

    test('PATCH a PUBLISHED report as COMPANY_ADMIN -> 409 and no update', async () => {
      mockPrisma.agentReport.findFirst.mockResolvedValue(
        validReportRow({ status: 'PUBLISHED' }),
      );

      const res = await request(app)
        .patch('/api/v1/agent-reports/reports/rep-1')
        .send({ title: 'عنوان معدل' });

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('منشور');
      expect(mockPrisma.agentReport.update).not.toHaveBeenCalled();
    });

    test('PATCH a PUBLISHED report with status DRAFT -> 200', async () => {
      mockPrisma.agentReport.findFirst.mockResolvedValue(
        validReportRow({ status: 'PUBLISHED' }),
      );
      mockPrisma.agentReport.update.mockResolvedValue(
        validReportRow({ status: 'DRAFT', title: 'عنوان معدل' }),
      );

      const res = await request(app)
        .patch('/api/v1/agent-reports/reports/rep-1')
        .send({ status: 'DRAFT', title: 'عنوان معدل' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPrisma.agentReport.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rep-1' },
          data: expect.objectContaining({ status: 'DRAFT', title: 'عنوان معدل' }),
        }),
      );
    });

    test('SUPER_ADMIN may PATCH a PUBLISHED report in place -> 200', async () => {
      mockUser = { id: 'sa-1', role: 'SUPER_ADMIN', name: 'Super Admin' };
      mockPrisma.agentReport.findFirst.mockResolvedValue(
        validReportRow({ status: 'PUBLISHED', companyId: 'company-1' }),
      );
      mockPrisma.agentReport.update.mockResolvedValue(
        validReportRow({ title: 'عنوان معدل' }),
      );

      const res = await request(app)
        .patch('/api/v1/agent-reports/reports/rep-1?companyId=company-1')
        .send({ title: 'عنوان معدل' });

      expect(res.status).toBe(200);
      expect(mockPrisma.agentReport.update).toHaveBeenCalled();
    });

    test('PATCH a DRAFT report -> 200', async () => {
      mockPrisma.agentReport.findFirst.mockResolvedValue(
        validReportRow({ status: 'DRAFT' }),
      );
      mockPrisma.agentReport.update.mockResolvedValue(validReportRow({ status: 'DRAFT' }));

      const res = await request(app)
        .patch('/api/v1/agent-reports/reports/rep-1')
        .send({ summary: 'ملخص جديد' });

      expect(res.status).toBe(200);
    });

    test('createdBy never stores or returns an email', async () => {
      // 1. Write path: user with only an email -> stored as «وكيل»
      mockUser = {
        id: 'user-2',
        companyId: 'company-1',
        role: 'COMPANY_ADMIN',
        email: 'agent@maxp.online',
      };
      mockPrisma.agentReportType.findFirst.mockResolvedValue({
        id: 'type-1',
        companyId: 'company-1',
        slug: 'ai-update',
        name: 'إبديت الذكاء الاصطناعي',
      });
      mockPrisma.agentReport.create.mockImplementation(async ({ data }) => ({
        id: 'rep-email',
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
        type: { id: 'type-1', slug: 'ai-update', name: 'إبديت الذكاء الاصطناعي' },
      }));

      const createRes = await request(app)
        .post('/api/v1/agent-reports/reports')
        .send({
          typeSlug: 'ai-update',
          title: 'تقرير بلا اسم',
          html: '<p>محتوى</p>',
          metrics: validMetrics(),
        });

      expect(createRes.status).toBe(201);
      expect(mockPrisma.agentReport.create.mock.calls[0][0].data.createdBy).toBe('وكيل');
      expect(createRes.body.data.createdBy).toBe('وكيل');

      // 2. Read path: legacy row with an email -> sanitized to «وكيل»
      mockPrisma.agentReport.findMany.mockResolvedValue([
        validReportRow({ id: 'legacy-1', createdBy: 'old.agent@maxp.online' }),
      ]);
      mockPrisma.agentReport.count.mockResolvedValue(1);

      const listRes = await request(app).get('/api/v1/agent-reports/reports');
      expect(listRes.body.data.items[0].createdBy).toBe('وكيل');

      mockPrisma.agentReport.findFirst.mockResolvedValue(
        validReportRow({ id: 'legacy-1', createdBy: 'old.agent@maxp.online' }),
      );

      const detailRes = await request(app).get('/api/v1/agent-reports/reports/legacy-1');
      expect(detailRes.body.data.createdBy).toBe('وكيل');
      expect(JSON.stringify(detailRes.body)).not.toContain('@maxp.online');
    });
  });

  describe('ARC-1 P3/P4: runs, manual trigger, metrics backfill', () => {
    const runRow = (overrides = {}) => ({
      id: 'run-1',
      companyId: 'company-1',
      typeId: null,
      typeSlug: 'competitor-daily',
      startedAt: new Date('2026-11-30T04:30:00Z'),
      endedAt: new Date('2026-11-30T04:30:02Z'),
      status: 'SKIPPED',
      itemsNew: 0,
      coverageOk: false,
      error: 'SKIPPED: no generator',
      attempt: 1,
      trigger: 'cron',
      ...overrides,
    });

    test('GET /runs returns {items,total,pagination} for the company', async () => {
      mockPrisma.agentReportRun.findMany.mockResolvedValue([runRow()]);
      mockPrisma.agentReportRun.count.mockResolvedValue(1);

      const res = await request(app).get('/api/v1/agent-reports/runs');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.data.total).toBe(1);
      expect(res.body.data.pagination).toEqual(
        expect.objectContaining({ page: 1, pageSize: 20, total: 1, totalPages: 1 }),
      );
      expect(mockPrisma.agentReportRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: 'company-1' },
          take: 20,
          skip: 0,
        }),
      );
    });

    test('GET /runs?typeSlug=&limit=&offset= filters and paginates', async () => {
      mockPrisma.agentReportRun.findMany.mockResolvedValue([runRow({ typeSlug: 'ai-update' })]);
      mockPrisma.agentReportRun.count.mockResolvedValue(5);

      const res = await request(app).get(
        '/api/v1/agent-reports/runs?typeSlug=ai-update&limit=2&offset=2',
      );

      expect(res.status).toBe(200);
      expect(mockPrisma.agentReportRun.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { companyId: 'company-1', typeSlug: 'ai-update' },
          take: 2,
          skip: 2,
        }),
      );
      expect(res.body.data.pagination.page).toBe(2);
      expect(res.body.data.pagination.totalPages).toBe(3);
    });

    test('POST /runs/trigger as STAFF -> 403 and no run created', async () => {
      mockUser = { id: 'staff-1', companyId: 'company-1', role: 'STAFF', name: 'موظف' };

      const res = await request(app)
        .post('/api/v1/agent-reports/runs/trigger')
        .send({ typeSlug: 'competitor-daily' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(mockPrisma.agentReportRun.create).not.toHaveBeenCalled();
    });

    test('POST /runs/trigger without typeSlug -> 400', async () => {
      const res = await request(app).post('/api/v1/agent-reports/runs/trigger').send({});
      expect(res.status).toBe(400);
    });

    test('POST /runs/trigger unknown type -> 404', async () => {
      const res = await request(app)
        .post('/api/v1/agent-reports/runs/trigger')
        .send({ typeSlug: 'not-a-type' });
      expect(res.status).toBe(404);
    });

    test('POST /runs/trigger as COMPANY_ADMIN -> 200, run recorded with trigger=manual', async () => {
      mockPrisma.agentReportRun.create.mockImplementation(async ({ data }) => ({
        id: 'run-manual',
        startedAt: new Date(),
        ...data,
      }));
      mockPrisma.agentReportRun.update.mockImplementation(async ({ where, data }) => ({
        id: where.id,
        ...data,
      }));

      const res = await request(app)
        .post('/api/v1/agent-reports/runs/trigger')
        .send({ typeSlug: 'competitor-daily' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('SKIPPED');
      expect(mockPrisma.agentReportRun.create.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
          companyId: 'company-1',
          typeSlug: 'competitor-daily',
          trigger: 'manual',
        }),
      );
    });

    test('POST /backfill as STAFF -> 403 and no write', async () => {
      mockUser = { id: 'staff-1', companyId: 'company-1', role: 'STAFF', name: 'موظف' };

      const res = await request(app).post('/api/v1/agent-reports/backfill').send({});

      expect(res.status).toBe(403);
      expect(mockPrisma.agentReport.update).not.toHaveBeenCalled();
    });

    test('POST /backfill as COMPANY_ADMIN -> 200 with updated/remaining', async () => {
      const html = '<p><a href="https://competitor-a.com/pricing">سعر</a></p>';
      mockPrisma.agentReport.findMany.mockResolvedValue([
        {
          id: 'rep-legacy',
          html,
          metrics: null,
          periodLabel: '2026-11-05',
          createdAt: new Date('2026-11-05T06:00:00Z'),
        },
      ]);
      mockPrisma.agentReport.update.mockResolvedValue({ id: 'rep-legacy' });
      mockPrisma.agentReport.findFirst.mockResolvedValue({ html });

      const res = await request(app)
        .post('/api/v1/agent-reports/backfill')
        .send({ typeSlug: 'competitor-daily', from: '2026-11-05', to: '2026-11-16' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updated).toBe(1);
      expect(res.body.data.remaining).toBe(0);
      expect(res.body.data.hashesOk).toBe(true);
      expect(mockPrisma.agentReport.update).toHaveBeenCalledWith({
        where: { id: 'rep-legacy' },
        data: { metrics: expect.any(Object) },
      });
    });
  });
});
