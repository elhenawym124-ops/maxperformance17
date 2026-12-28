const express = require('express');
const request = require('supertest');
const fs = require('fs');
const path = require('path');

describe('POST /api/v1/internal/products/upload-image', () => {
  const prevToken = process.env.AI_SERVICE_TOKEN;
  const createdFiles = [];

  beforeAll(() => {
    process.env.AI_SERVICE_TOKEN = 'test-service-secret';
  });

  afterAll(() => {
    process.env.AI_SERVICE_TOKEN = prevToken;
    for (const filePath of createdFiles) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {}
    }
  });

  function makeApp() {
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    const router = require('../../routes/internalCapabilitiesRoutes');
    app.use('/api/v1/internal', router);
    return app;
  }

  test('rejects missing service token', async () => {
    const app = makeApp();
    await request(app)
      .post('/api/v1/internal/products/upload-image')
      .send({ companyId: 'comp_1', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })
      .expect(401);
  });

  test('persists valid dataUrl image into /uploads/products and rejects localhost SSRF', async () => {
    const app = makeApp();
    // 1x1 transparent PNG
    const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const res = await request(app)
      .post('/api/v1/internal/products/upload-image')
      .set('Authorization', 'Bearer test-service-secret')
      .send({
        companyId: 'comp_1',
        dataUrl: `data:image/png;base64,${tinyPngB64}`,
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.url).toMatch(/^\/uploads\/products\/product-agent-/);
    createdFiles.push(path.join(__dirname, '../../uploads/products', res.body.filename));

    await request(app)
      .post('/api/v1/internal/products/upload-image')
      .set('Authorization', 'Bearer test-service-secret')
      .send({
        companyId: 'comp_1',
        imageUrl: 'http://127.0.0.1/secret.png',
      })
      .expect(400);
  });
});
