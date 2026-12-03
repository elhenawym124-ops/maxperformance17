const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const request = require('supertest');

const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxp-orders-export-test-'));
process.env.MAXP_ORDERS_EXPORT_DIR = exportDir;

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => {
    req.user = {
      id: 'user-1',
      role: 'OWNER',
      companyId: 'company-1',
      effectiveCompanyId: 'company-1',
    };
    next();
  },
  requireCompanyAccess: (_req, _res, next) => next(),
}));

jest.mock('../../middleware/rbacMiddleware', () => ({
  requireDbPermission: () => (_req, _res, next) => next(),
}));

jest.mock('../../utils/merchantAccountScope', () => ({
  isMerchantUser: () => false,
}));

const ordersExportShareRoutes = require('../../routes/ordersExportShareRoutes');

const xlsxBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
const toBase64 = (buffer) => buffer.toString('base64');

describe('orders export share routes', () => {
  let app;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use('/api/v1/orders-export', ordersExportShareRoutes);
  });

  afterAll(() => {
    fs.rmSync(exportDir, { recursive: true, force: true });
    delete process.env.MAXP_ORDERS_EXPORT_DIR;
  });

  it('stages an uploaded workbook and serves it via a short-lived token', async () => {
    const upload = await request(app)
      .post('/api/v1/orders-export/package')
      .send({ contentBase64: toBase64(xlsxBytes) });

    expect(upload.status).toBe(201);
    expect(upload.body.success).toBe(true);
    const downloadPath = upload.body.data.path;
    expect(downloadPath).toMatch(/^\/api\/v1\/orders-export\/package\/[a-f0-9]{64}$/);

    const download = await request(app).get(downloadPath);
    expect(download.status).toBe(200);
    expect(download.headers['content-disposition']).toContain('orders-');
    expect(Number(download.headers['content-length'])).toBe(xlsxBytes.length);
  });

  it('rejects a non-xlsx payload', async () => {
    const res = await request(app)
      .post('/api/v1/orders-export/package')
      .send({ contentBase64: Buffer.from('not a zip').toString('base64') });

    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown or malformed token', async () => {
    const malformed = await request(app).get(
      '/api/v1/orders-export/package/short',
    );
    expect(malformed.status).toBe(404);

    const unknown = await request(app).get(
      `/api/v1/orders-export/package/${'a'.repeat(64)}`,
    );
    expect(unknown.status).toBe(404);
  });

  it('expires staged downloads after the TTL', async () => {
    const upload = await request(app)
      .post('/api/v1/orders-export/package')
      .send({ contentBase64: toBase64(xlsxBytes) });

    const token = upload.body.data.path.split('/').pop();
    const filePath = path.join(exportDir, `${token}.xlsx`);
    const oldTime = new Date(Date.now() - 11 * 60 * 1000);
    fs.utimesSync(filePath, oldTime, oldTime);

    const res = await request(app).get(upload.body.data.path);
    expect(res.status).toBe(410);
  });
});
