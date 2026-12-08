/**
 * 👑 Super Admin — AI reply-guard pattern lists (raw SQL over ai.reply_guard_patterns).
 */

const express = require('express');
const request = require('supertest');

const mockPrisma = {
  $queryRaw: jest.fn(),
  $executeRaw: jest.fn(),
};

jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, res, next) => next(),
  requireSuperAdmin: (req, res, next) => next(),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: () => mockPrisma,
}));

const replyGuardRoutes = require('../../routes/superAdminReplyGuardRoutes');

const createApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/admin/reply-guard-patterns', replyGuardRoutes);
  return app;
};

const VALID_PATTERNS = {
  proactiveFollowup: ['^مرحبا$', 'follow'],
  scheduling: [],
  toolCreation: ['^اعمل'],
  dataAudit: [],
  hallucinationPhrases: ['^لا أعرف$'],
  fallbacks: { proactiveFollowup: 'هل تحتاج مساعدة أخرى؟' },
};

describe('Super Admin reply-guard patterns API', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    app = createApp();
    mockPrisma.$executeRaw.mockResolvedValue(1);
  });

  test('GET returns defaults marker when no row exists', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([]);

    const res = await request(app).get('/api/v1/admin/reply-guard-patterns');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ patterns: null, updatedAt: null, isDefault: true });
  });

  test('GET returns the stored row', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([
      { id: 'default', patterns: VALID_PATTERNS, updatedAt: new Date('2026-01-02T03:04:05.000Z') },
    ]);

    const res = await request(app).get('/api/v1/admin/reply-guard-patterns');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      patterns: VALID_PATTERNS,
      updatedAt: '2026-01-02T03:04:05.000Z',
      isDefault: false,
    });
  });

  test('PUT rejects an invalid regex with 400 INVALID_REGEX', async () => {
    const res = await request(app)
      .put('/api/v1/admin/reply-guard-patterns')
      .send({ patterns: { proactiveFollowup: ['valid', '(broken'] } });

    expect(res.status).toBe(400);
    expect(res.body.detail).toEqual(expect.objectContaining({
      errorCode: 'INVALID_REGEX',
      key: 'proactiveFollowup',
      pattern: '(broken',
      error: expect.any(String),
    }));
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled();
  });

  test('PUT rejects unknown keys with 400 INVALID_SHAPE', async () => {
    const res = await request(app)
      .put('/api/v1/admin/reply-guard-patterns')
      .send({ patterns: { unknownKey: [] } });

    expect(res.status).toBe(400);
    expect(res.body.detail.errorCode).toBe('INVALID_SHAPE');
    expect(res.body.detail.key).toBe('unknownKey');
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  test('PUT rejects non-string fallbacks with 400 INVALID_SHAPE', async () => {
    const res = await request(app)
      .put('/api/v1/admin/reply-guard-patterns')
      .send({ patterns: { fallbacks: { proactiveFollowup: 42 } } });

    expect(res.status).toBe(400);
    expect(res.body.detail).toEqual(expect.objectContaining({
      errorCode: 'INVALID_SHAPE',
      key: 'fallbacks.proactiveFollowup',
    }));
  });

  test('PUT upserts valid patterns and returns the saved row', async () => {
    mockPrisma.$queryRaw.mockResolvedValue([
      { id: 'default', patterns: VALID_PATTERNS, updatedAt: new Date('2026-02-03T04:05:06.000Z') },
    ]);

    const res = await request(app)
      .put('/api/v1/admin/reply-guard-patterns')
      .send({ patterns: VALID_PATTERNS });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      patterns: VALID_PATTERNS,
      updatedAt: '2026-02-03T04:05:06.000Z',
      isDefault: false,
    });

    const [strings, jsonValue] = mockPrisma.$queryRaw.mock.calls[0];
    expect(strings.join('?')).toContain('INSERT INTO ai.reply_guard_patterns');
    expect(strings.join('?')).toContain('ON CONFLICT (id) DO UPDATE');
    expect(JSON.parse(jsonValue)).toEqual(VALID_PATTERNS);
  });

  test('PUT with empty arrays is accepted (empty = code default)', async () => {
    const emptyPatterns = {
      proactiveFollowup: [],
      scheduling: [],
      toolCreation: [],
      dataAudit: [],
      hallucinationPhrases: [],
    };
    mockPrisma.$queryRaw.mockResolvedValue([
      { id: 'default', patterns: emptyPatterns, updatedAt: new Date('2026-02-03T04:05:06.000Z') },
    ]);

    const res = await request(app)
      .put('/api/v1/admin/reply-guard-patterns')
      .send({ patterns: emptyPatterns });

    expect(res.status).toBe(200);
    expect(res.body.patterns).toEqual(emptyPatterns);
  });

  test('PUT null deletes the row and returns defaults marker', async () => {
    const res = await request(app)
      .put('/api/v1/admin/reply-guard-patterns')
      .send({ patterns: null });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ patterns: null, updatedAt: null, isDefault: true });
    expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$executeRaw.mock.calls[0][0].join('?')).toContain('DELETE FROM ai.reply_guard_patterns');
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });
});
