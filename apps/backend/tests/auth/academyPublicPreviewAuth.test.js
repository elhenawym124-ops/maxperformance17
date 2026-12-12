/**
 * Public academy catalogue/preview endpoints must not fail with 401 when the
 * visitor carries a stale portal token (expired, malformed, or issued for
 * another tenant). Such tokens are treated as anonymous; valid tokens keep
 * their authenticated behaviour.
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-academy-preview-401';

const jwt = require('jsonwebtoken');

jest.mock('../../controller/academyController', () => {
  const actual = jest.requireActual('../../controller/academyController');
  return {
    ...actual,
    getLessonContent: (req, res) =>
      res.json({
        success: true,
        lesson: { id: req.params.id, title: 'درس معاينة' },
        isEnrolled: false,
        authRole: req.user?.role || null,
      }),
  };
});

const express = require('express');
const request = require('supertest');
const verifyToken = require('../../utils/verifyToken');

const createResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const studentPayload = {
  id: 'student_01000000000',
  userId: 'student_01000000000',
  studentPhone: '01000000000',
  studentName: 'طالب تجريبي',
  role: 'STUDENT',
  companyId: 'cmp-academy-a',
};

const signToken = (payload, options = { expiresIn: '1h' }) =>
  jwt.sign(payload, process.env.JWT_SECRET, options);

describe('optionalAuthIgnoreInvalid — public academy preview', () => {
  test('توكن تالف يتحول لزائر مجهول بدل 401', async () => {
    const req = { headers: { authorization: 'Bearer not-a-jwt' }, company: { id: 'cmp-academy-a' } };
    const res = createResponse();
    const next = jest.fn();

    await verifyToken.optionalAuthIgnoreInvalid(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('توكن منتهي الصلاحية يتحول لزائر مجهول بدل 401', async () => {
    const expired = signToken(studentPayload, { expiresIn: '-1s' });
    const req = { headers: { authorization: `Bearer ${expired}` }, company: { id: 'cmp-academy-a' } };
    const res = createResponse();
    const next = jest.fn();

    await verifyToken.optionalAuthIgnoreInvalid(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  test('توكن صادر لشركة أخرى لا يحجب معاينة الشركة الحالية', async () => {
    const token = signToken(studentPayload);
    const req = {
      headers: { authorization: `Bearer ${token}` },
      company: { id: 'cmp-academy-b' },
    };
    const res = createResponse();
    const next = jest.fn();

    await verifyToken.optionalAuthIgnoreInvalid(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(res.status).not.toHaveBeenCalled();
  });

  test('توكن طالب صحيح لنفس الشركة يظل مصادقًا', async () => {
    const token = signToken(studentPayload);
    const req = {
      headers: { authorization: `Bearer ${token}` },
      company: { id: 'cmp-academy-a' },
    };
    const res = createResponse();
    const next = jest.fn();

    await verifyToken.optionalAuthIgnoreInvalid(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toMatchObject({ role: 'STUDENT', companyId: 'cmp-academy-a' });
    expect(res.status).not.toHaveBeenCalled();
  });

  test('x-api-key غير الصالح يظل مرفوضًا (لم نضعف مفاتيح API)', async () => {
    const req = { headers: { 'x-api-key': 'bogus' }, company: {} };
    const res = createResponse();
    const next = jest.fn();

    await verifyToken.optionalAuthIgnoreInvalid(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });
});

describe('academy public read routes wiring', () => {
  const getRouteHandles = (routePath) => {
    const academyRoutes = require('../../routes/academyRoutes');
    const layer = academyRoutes.stack.find(
      (entry) => entry.route && entry.route.path === routePath && entry.route.methods.get
    );
    expect(layer).toBeDefined();
    return layer.route.stack.map((entry) => entry.handle);
  };

  test.each(['/catalog', '/courses/:id/outline', '/lessons/:id/content'])(
    '%s يستخدم optionalAuthIgnoreInvalid',
    (routePath) => {
      expect(getRouteHandles(routePath)).toContain(
        verifyToken.optionalAuthIgnoreInvalid
      );
    }
  );
});

describe('GET /api/v1/academy/lessons/:id/content — معاينة مجانية', () => {
  const buildApp = () => {
    const academyRoutes = require('../../routes/academyRoutes');
    const app = express();
    app.use('/api/v1/academy', academyRoutes);
    return app;
  };

  test('زائر بتوكن طالب منتهي يحصل على الدرس المجاني 200 بدل 401', async () => {
    const expired = signToken(studentPayload, { expiresIn: '-1s' });
    const res = await request(buildApp())
      .get('/api/v1/academy/lessons/les-1/content')
      .set('Authorization', `Bearer ${expired}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.authRole).toBeNull();
  });

  test('زائر بتوكن تالف يحصل على الدرس المجاني 200 بدل 401', async () => {
    const res = await request(buildApp())
      .get('/api/v1/academy/lessons/les-1/content')
      .set('Authorization', 'Bearer not-a-jwt');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.authRole).toBeNull();
  });

  test('طالب بتوكن صحيح يظل مصادقًا', async () => {
    const token = signToken(studentPayload);
    const res = await request(buildApp())
      .get('/api/v1/academy/lessons/les-1/content')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.authRole).toBe('STUDENT');
  });
});
