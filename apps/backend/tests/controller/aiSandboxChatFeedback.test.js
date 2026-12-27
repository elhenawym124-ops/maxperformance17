/** A correction becomes a permanent rule: it must reach ai-service in its own shape, and only for the company's own agent. */

jest.mock('../../services/sharedDatabase', () => ({ getSharedPrismaClient: jest.fn(() => ({})) }));
jest.mock('../../services/aiServiceAdminClient', () => ({ getAgent: jest.fn(), createAgentGuardrail: jest.fn() }));

const { getAgent, createAgentGuardrail } = require('../../services/aiServiceAdminClient');
const { submitAgentChatFeedback } = require('../../controller/aiSandboxController');

async function call(body, role = 'OWNER') {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.body = data; return res; };
  await submitAgentChatFeedback({ params: { agentId: 'a1' }, headers: {}, query: {}, user: { id: 'u1', role, companyId: 'c1' }, body }, res);
  return res;
}
const correction = { rating: 'down', correction: 'الشحن مجاني فوق 500 جنيه', userPrompt: 'الشحن بكام؟', agentReply: 'الشحن 50 جنيه' };

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  getAgent.mockResolvedValue({ id: 'a1', company_id: 'c1' });
  createAgentGuardrail.mockResolvedValue({ id: 'gr_1' });
});

test('sends the correction and its situation in the fields ai-service requires', async () => {
  expect((await call(correction)).body).toMatchObject({ success: true, guardrailSaved: true });
  expect(createAgentGuardrail).toHaveBeenCalledWith('a1', {
    companyId: 'c1',
    feedbackText: 'الشحن مجاني فوق 500 جنيه\nالموقف: «الشحن بكام؟»',
    source: 'merchant_chat_feedback',
  });
});

test('sends the correction alone when there is no situation', async () => {
  await call({ rating: 'down', correction: 'رد باختصار' });
  expect(createAgentGuardrail.mock.calls[0][1].feedbackText).toBe('رد باختصار');
});

test.each([[{ id: 'a1', company_id: 'c2' }], [{ id: 'a1', company_id: null }], [null]])(
  'never writes a rule on an agent the company does not own: %j',
  async (agent) => {
    getAgent.mockResolvedValue(agent);
    expect((await call(correction)).statusCode).toBe(404);
    expect(createAgentGuardrail).not.toHaveBeenCalled();
  },
);

test('says the rule was not saved when ai-service refuses it', async () => {
  createAgentGuardrail.mockRejectedValue(new Error('down'));
  expect((await call(correction)).body).toMatchObject({ success: true, guardrailSaved: false });
});

test('a rating without a correction writes nothing', async () => {
  expect((await call({ rating: 'up' })).body).toMatchObject({ success: true, guardrailSaved: false });
  expect(createAgentGuardrail).not.toHaveBeenCalled();
});

test('an employee can rate a reply but not turn a correction into a rule', async () => {
  expect((await call(correction, 'AGENT')).statusCode).toBe(403);
  expect(createAgentGuardrail).not.toHaveBeenCalled();
  expect((await call({ rating: 'down' }, 'AGENT')).body).toMatchObject({ success: true });
});
