/**
 * Voice Call Routes Integration Tests
 */

const request = require('supertest');
const express = require('express');
const voiceCallRoutes = require('../../routes/voiceCallRoutes');

describe('Voice Call Routes', () => {
  let app;

  beforeAll(() => {
    app = express();
    app.use(express.json());
    app.use('/api/v1/voice', voiceCallRoutes);
  });

  describe('Protected Routes', () => {
    test('POST /api/v1/voice/trigger rejects unauthenticated requests', async () => {
      const response = await request(app)
        .post('/api/v1/voice/trigger')
        .send({ orderId: 'ord_123' });

      expect(response.status).toBe(401);
    });

    test('GET /api/v1/voice/settings rejects unauthenticated requests', async () => {
      const response = await request(app)
        .get('/api/v1/voice/settings');

      expect(response.status).toBe(401);
    });
  });
});
