/** The on/off switch of the AI calls: what the settings card reads and saves. */
const mockStore = { settings: {}, key: null };
const mockPrisma = {
  company: {
    findUnique: jest.fn(async () => ({ settings: JSON.stringify(mockStore.settings) })),
    update: jest.fn(async ({ data }) => { mockStore.settings = JSON.parse(data.settings); }),
  },
  aiKey: { findFirst: jest.fn(async () => mockStore.key) },
};
jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => mockPrisma), safeQuery: jest.fn((run) => run()) }));
let mockRole = 'OWNER';
jest.mock('../../utils/verifyToken', () => ({
  authenticateToken: (req, _res, next) => { req.user = { id: 'u1', companyId: 'comp_1', role: mockRole }; next(); },
  requireRole: (roles) => (req, res, next) => (roles.includes(req.user.role) ? next() : res.status(403).json({ success: false })),
}));

const express = require('express');
const request = require('supertest');
const { callsEnabled } = require('../../services/voice/voiceCallHelpers');

const app = express().use(express.json()).use('/voice', require('../../routes/voiceCallRoutes'));
const read = async () => (await request(app).get('/voice/settings')).body.data;
const save = (body) => request(app).put('/voice/settings').send(body);

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = 'OWNER';
  mockStore.settings = { other: 'kept' };
  mockStore.key = null;
});

test('off for a company that never opened the card', async () => {
  await expect(read()).resolves.toEqual({ enabled: false, startHour: 10, endHour: 22, realCallsReady: false });
});

test('off for a company that saved the old card with everything ticked', async () => {
  mockStore.settings.voiceSettings = { enabled: true, autoCallEnabled: true, provider: 'SIMULATION', phoneNumberId: 'pn_1' };
  mockStore.key = { apiKey: 'k' };
  await expect(read()).resolves.toMatchObject({ enabled: false, realCallsReady: true });
  expect(callsEnabled(mockStore.settings.voiceSettings)).toBe(false);
});

test('cannot be switched on before the company can really call', async () => {
  expect((await save({ enabled: true })).status).toBe(409);
  expect(mockPrisma.company.update).not.toHaveBeenCalled();
});

test('on and off, and the rest of the company settings stay', async () => {
  mockStore.settings.voiceSettings = { phoneNumberId: 'pn_1' };
  mockStore.key = { apiKey: 'k' };
  expect((await save({ enabled: true })).body.data).toMatchObject({ enabled: true });
  expect(callsEnabled(mockStore.settings.voiceSettings)).toBe(true);
  expect((await save({ startHour: 12 })).body.data).toMatchObject({ enabled: true, startHour: 12 });
  expect((await save({ enabled: false })).body.data).toMatchObject({ enabled: false, startHour: 12 });
  expect(callsEnabled(mockStore.settings.voiceSettings)).toBe(false);
  expect(mockStore.settings.other).toBe('kept');
});

test('can be switched off after the key is gone', async () => {
  mockStore.settings.voiceSettings = { enabled: true, provider: 'VAPI', phoneNumberId: 'pn_1' };
  await expect(read()).resolves.toMatchObject({ enabled: false });
  expect((await save({ enabled: false })).status).toBe(200);
  expect(mockStore.settings.voiceSettings.enabled).toBe(false);
});

test('staff read it, only a manager changes it', async () => {
  mockRole = 'AGENT';
  expect((await request(app).get('/voice/settings')).status).toBe(200);
  expect((await save({ enabled: false })).status).toBe(403);
});
