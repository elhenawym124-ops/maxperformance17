const CompetitorExportService = require('../../services/competitorExportService');

describe('Competitor Export Service (Package F)', () => {
  const mockCompetitor = {
    id: 'comp-101',
    companyId: 'company-1',
    name: 'سوان كير المنافس',
    url: 'https://competitor.example.com',
    targetMarket: 'مستحضرات تجميل',
  };

  const mockReport = {
    id: 'rep-1',
    createdAt: new Date('2026-11-24T00:00:00.000Z'),
    summary: '15 إعلان (3 جديد) · 4 باقة · 8 ميزة · تغيّر سعر 1',
  };

  const mockAds = [
    {
      id: 'ad-1',
      headline: 'عرض الجمعة البيضاء كولكشن العناية',
      platform: 'facebook',
      status: 'active',
      adId: '123456789',
      firstSeen: new Date('2026-11-10'),
      creativeUrl: '/uploads/competitor-creatives/ad-1.svg',
    },
    {
      id: 'ad-2',
      copy: 'إعلان متوقف سيروم الوجه',
      platform: 'facebook',
      status: 'inactive',
      adId: '987654321',
      firstSeen: new Date('2026-11-01'),
      creativeUrl: null,
    },
  ];

  const mockProducts = [
    {
      id: 'prod-1',
      name: 'باقة التوفير الشهرية',
      category: 'باقة',
      price: 499,
      currency: 'EGP',
      metadata: '{"cycle":"monthly"}',
      url: 'https://competitor.example.com/packages/bundle',
    },
    {
      id: 'prod-2',
      name: 'سيروم الهيالورونيك',
      category: 'عناية بالبشرة',
      price: 250,
      currency: 'EGP',
      metadata: null,
      url: 'https://competitor.example.com/products/serum',
    },
    { id: 'prod-3', name: 'كورس كامل', category: 'باقة', price: 750, currency: 'EGP', metadata: '{"cycle":"one_time"}', url: null },
    { id: 'prod-4', name: 'باقة بدون مدة', category: 'باقة', price: 300, currency: 'EGP', metadata: null, url: null },
  ];

  const mockFeatures = [
    {
      id: 'feat-1',
      title: 'شحن مجاني لكافة المحافظات',
      description: 'توصيل مجاني لأي طلب يتجاوز 300 جنيه خلال 48 ساعة',
    },
    {
      id: 'feat-2',
      title: 'دفع عند الاستلام وإنستاباي',
      description: 'دعم المحافظ الإلكترونية والميزات المحلية',
    },
  ];

  it('generates well-formatted CSV with UTF-8 BOM, ads, packages, and features', () => {
    const csv = CompetitorExportService.generateCsv({
      competitor: mockCompetitor,
      report: mockReport,
      ads: mockAds,
      products: mockProducts,
      features: mockFeatures,
    });

    expect(typeof csv).toBe('string');
    // Enforce UTF-8 BOM so Excel on Windows opens Arabic cleanly
    expect(csv.startsWith('\ufeff')).toBe(true);

    // Assert competitor info
    expect(csv).toContain('سوان كير المنافس');
    expect(csv).toContain('مستحضرات تجميل');
    expect(csv).toContain('https://competitor.example.com');
    expect(csv).toContain('15 إعلان (3 جديد)');

    // Assert Ads section
    expect(csv).toContain('عرض الجمعة البيضاء كولكشن العناية');
    expect(csv).toContain('"facebook","نشط","123456789"');
    expect(csv).toContain('"إعلان متوقف سيروم الوجه","facebook","متوقف"');

    // Assert Packages and products
    // Each price says the period that was saved, and nothing when none was
    expect(csv).toContain('"باقة التوفير الشهرية","باقة","499","EGP","شهري"');
    expect(csv).toContain('"كورس كامل","باقة","750","EGP","دفعة واحدة"');
    expect(csv).toContain('"باقة بدون مدة","باقة","300","EGP","—"');

    // Assert Features
    expect(csv).toContain('شحن مجاني لكافة المحافظات');
    expect(csv).not.toContain('undefined');
  });

  it('generates valid PDF buffer with Arabic text shaping', async () => {
    const pdfBuffer = await CompetitorExportService.generatePdf({
      competitor: mockCompetitor,
      report: mockReport,
      ads: mockAds,
      products: mockProducts,
      features: mockFeatures,
    });

    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.length).toBeGreaterThan(1000);
    // PDF Magic bytes '%PDF'
    const header = pdfBuffer.slice(0, 4).toString('ascii');
    expect(header).toBe('%PDF');
  });

  it('keeps emoji out of the PDF, where the font draws them as empty boxes', async () => {
    const PDFDocument = require('pdfkit');
    const written = jest.spyOn(PDFDocument.prototype, 'text');
    await CompetitorExportService.generatePdf({
      competitor: mockCompetitor,
      ads: [{ copy: '⭐ تعلم البرمجة 👨‍👩‍👧\n✅ مسار واضح 1️⃣', status: 'active' }, { copy: '🟢', status: 'active' }],
    });
    const lines = written.mock.calls.map(([line]) => line);
    written.mockRestore();

    expect(lines.join('')).not.toMatch(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/u);
    expect(lines.some((line) => line.includes('تعلم البرمجة مسار واضح 1'))).toBe(true);
    expect(lines.some((line) => line.includes('إعلان') && line.startsWith('2.'))).toBe(true);
  });

  // These tables have no companyId column: Prisma rejects the whole query when it is filtered by.
  const byCompetitor = (rows) => jest.fn(async ({ where }) => {
    expect(where).toEqual({ competitorId: 'comp-101' });
    return rows;
  });

  it('CompetitorService.exportCompetitorData returns correct mimeType and attachment headers', async () => {
    const mockPrisma = {
      competitor: {
        findFirst: jest.fn().mockResolvedValue(mockCompetitor),
      },
      competitorReport: {
        findFirst: jest.fn().mockResolvedValue(mockReport),
      },
      competitorAd: {
        findMany: byCompetitor(mockAds),
      },
      competitorProduct: {
        findMany: byCompetitor(mockProducts),
      },
      competitorFeature: {
        findMany: byCompetitor(mockFeatures),
      },
    };

    jest.doMock('../../services/sharedDatabase', () => ({
      getSharedPrismaClient: jest.fn(() => mockPrisma),
      safeQuery: jest.fn(async (operation) => operation()),
    }));

    const CompetitorService = require('../../services/competitorService');

    // 1. CSV export
    const csvResult = await CompetitorService.exportCompetitorData('company-1', 'comp-101', { format: 'csv' });
    expect(csvResult.format).toBe('csv');
    expect(csvResult.mimeType).toBe('text/csv; charset=utf-8');
    expect(csvResult.filename).toContain('.csv');
    expect(csvResult.content).toContain('سوان كير المنافس');

    // 2. PDF export
    const pdfResult = await CompetitorService.exportCompetitorData('company-1', 'comp-101', { format: 'pdf' });
    expect(pdfResult.format).toBe('pdf');
    expect(pdfResult.mimeType).toBe('application/pdf');
    expect(pdfResult.filename).toContain('.pdf');
    expect(Buffer.isBuffer(pdfResult.buffer)).toBe(true);
    expect(pdfResult.buffer.slice(0, 4).toString('ascii')).toBe('%PDF');
  });
});
