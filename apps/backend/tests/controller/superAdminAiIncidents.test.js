/** The incidents page: real tool switch, real tool status, and no invented numbers. */
const mockPrisma = {
  aiFailureLog: { findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn(), update: jest.fn() },
  company: { findMany: jest.fn() },
  user: { findFirst: jest.fn() },
  $queryRaw: jest.fn(),
};
const mockSetToolBlock = jest.fn();
const mockCreateNotification = jest.fn();

jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: () => mockPrisma }));
jest.mock('../../services/inboxNotificationService', () => ({ createNotification: mockCreateNotification }));
jest.mock('../../services/aiServiceAdminClient', () => ({ setToolBlock: mockSetToolBlock }));

const controller = require('../../controller/superAdminAiIncidentsController');

const INCIDENT = {
  id: 'i1',
  companyId: 'c1',
  errorMessage: 'timeout',
  errorType: 'TOOL_EXECUTION_FAILURE',
  createdAt: new Date('2026-12-27T00:00:00Z'),
  context: JSON.stringify({ toolName: 'shipment.track', category: 'SYSTEM_ERROR' }),
};
const SUPER = { id: 'sa', role: 'SUPER_ADMIN' };
const OWNER = { id: 'o1', role: 'OWNER', companyId: 'c1' };

const call = async (handler, req) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ params: { id: 'i1' }, query: {}, body: {}, ...req }, res);
  return res;
};

/** Answers each raw query by the table it reads. */
const answerSql = ({ blocks = [], calls = [{}] }) =>
  mockPrisma.$queryRaw.mockImplementation(async (strings) => (strings.join('').includes('ai.tool_controls') ? blocks : calls));

beforeEach(() => {
  jest.clearAllMocks();
  mockPrisma.aiFailureLog.findUnique.mockResolvedValue(INCIDENT);
  mockPrisma.aiFailureLog.findMany.mockResolvedValue([INCIDENT]);
  mockPrisma.aiFailureLog.count.mockResolvedValue(1);
  mockPrisma.company.findMany.mockResolvedValue([{ id: 'c1', name: 'شركة' }]);
  answerSql({});
});

describe('kill switch', () => {
  test('stops the tool in the ai-service for the company of the incident', async () => {
    const res = await call(controller.toggleKillSwitch, { user: SUPER, body: { disableTool: true } });
    expect(res.body).toMatchObject({ success: true, isIsolated: true, companyId: 'c1' });
    expect(mockSetToolBlock).toHaveBeenCalledWith('shipment_track', expect.objectContaining({
      company_id: 'c1', blocked: true, updated_by: 'platform:sa',
    }));
    expect(mockPrisma.aiFailureLog.update).not.toHaveBeenCalled();
  });

  test('stops it for every company only when the platform asks', async () => {
    await call(controller.toggleKillSwitch, { user: SUPER, body: { disableTool: true, allCompanies: true } });
    expect(mockSetToolBlock.mock.calls[0][1].company_id).toBe('*');

    const res = await call(controller.toggleKillSwitch, { user: OWNER, body: { disableTool: true, allCompanies: true } });
    expect(res.statusCode).toBe(403);
    expect(mockSetToolBlock).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['an employee of the company', { id: 'e', role: 'AGENT', companyId: 'c1' }],
    ['the owner of another company', { id: 'o2', role: 'OWNER', companyId: 'c2' }],
  ])('refuses %s', async (_who, user) => {
    const res = await call(controller.toggleKillSwitch, { user, body: { disableTool: true } });
    expect(res.statusCode).toBe(403);
    expect(mockSetToolBlock).not.toHaveBeenCalled();
  });

  test.each([
    ['lift', false],
    ['take over', true],
  ])('the company cannot %s a stop placed by the platform', async (_what, disableTool) => {
    answerSql({ blocks: [{ companyId: 'c1', toolName: 'shipment_track', updatedBy: 'platform:sa' }] });
    const res = await call(controller.toggleKillSwitch, { user: OWNER, body: { disableTool } });
    expect(res.statusCode).toBe(403);
    expect(mockSetToolBlock).not.toHaveBeenCalled();
  });

  test('the company still stops a tool, and lifts its own stop', async () => {
    await call(controller.toggleKillSwitch, { user: OWNER, body: { disableTool: true } });
    expect(mockSetToolBlock.mock.calls[0][1]).toMatchObject({ company_id: 'c1', blocked: true, updated_by: 'company:o1' });

    answerSql({ blocks: [{ companyId: 'c1', toolName: 'shipment_track', updatedBy: 'company:o1' }] });
    const res = await call(controller.toggleKillSwitch, { user: OWNER, body: { disableTool: false } });
    expect(res.body).toMatchObject({ success: true, isIsolated: false });
  });

  test('never claims success when nothing was stopped', async () => {
    mockSetToolBlock.mockRejectedValueOnce(Object.assign(new Error("Tool 'x' not found"), { statusCode: 404 }));
    expect((await call(controller.toggleKillSwitch, { user: SUPER, body: { disableTool: true } })).statusCode).toBe(404);
    mockSetToolBlock.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { statusCode: 404 }));
    expect((await call(controller.toggleKillSwitch, { user: SUPER, body: { disableTool: true } })).statusCode).toBe(502);
    mockSetToolBlock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect((await call(controller.toggleKillSwitch, { user: SUPER, body: { disableTool: true } })).statusCode).toBe(502);
  });
});

describe('bringing a tool back', () => {
  const lift = (user, body) => call(controller.liftToolBlock, { user, body: { toolName: 'shipment_track', ...body } });

  test('the platform lifts any block', async () => {
    expect((await lift(SUPER, { companyId: '*' })).body.isIsolated).toBe(false);
    expect(mockSetToolBlock.mock.calls[0][1]).toMatchObject({ company_id: '*', blocked: false });
  });

  test('an owner lifts their own block, never the platform\'s', async () => {
    answerSql({ blocks: [{ companyId: 'c1', toolName: 'shipment_track', updatedBy: 'company:o1' }] });
    expect((await lift(OWNER, { companyId: 'c2' })).body.companyId).toBe('c1');

    answerSql({ blocks: [{ companyId: 'c1', toolName: 'shipment_track', updatedBy: 'platform:sa' }] });
    expect((await lift(OWNER, {})).statusCode).toBe(403);
    answerSql({ blocks: [{ companyId: '*', toolName: 'shipment_track', updatedBy: 'platform:sa' }] });
    expect((await lift(OWNER, {})).statusCode).toBe(403);
    expect(mockSetToolBlock).toHaveBeenCalledTimes(1);
  });
});

describe('list', () => {
  test('isolated follows the real switch, and an unmeasured P95 stays empty', async () => {
    answerSql({ blocks: [{ companyId: '*', toolName: 'shipment_track', updatedBy: 'platform:sa' }], calls: [{ p95: null }] });
    const { body } = await call(controller.getIncidents, { user: SUPER });
    expect(body.data.incidents[0]).toMatchObject({ isolated: true, model: null });
    expect(body.data.telemetry.p95LatencyMs).toBeNull();
    expect(body.data.toolBlocks).toEqual([expect.objectContaining({ companyName: 'كل الشركات', byPlatform: true })]);
  });

  test('an old kill-switch note in the log is not a stopped tool', async () => {
    mockPrisma.aiFailureLog.findMany.mockResolvedValue([
      { ...INCIDENT, context: JSON.stringify({ toolName: 'shipment.track', isolated: true }) },
    ]);
    answerSql({ calls: [{ p95: 812.4 }] });
    const { body } = await call(controller.getIncidents, { user: SUPER });
    expect(body.data.incidents[0].isolated).toBe(false);
    expect(body.data.telemetry.p95LatencyMs).toBe(812);
  });
});

describe('tool status since the incident', () => {
  test.each([
    [{ okCount: 0, failedCount: 0 }, 'unused'],
    [{ okCount: 3, failedCount: 1, lastStatus: 'success' }, 'working'],
    [{ okCount: 3, failedCount: 1, lastStatus: 'failed', lastError: 'x' }, 'failing'],
  ])('%j is %s', async (row, state) => {
    answerSql({ calls: [row] });
    expect((await call(controller.getToolStatus, { user: OWNER })).body.status.state).toBe(state);
  });
});

test('says the notice was not sent when the company has no manager', async () => {
  mockPrisma.user.findFirst.mockResolvedValue(null);
  const res = await call(controller.notifyTenant, { user: SUPER });
  expect(res.statusCode).toBe(404);
  expect(mockCreateNotification).not.toHaveBeenCalled();
});
