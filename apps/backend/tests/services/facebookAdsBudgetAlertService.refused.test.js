// A small in-memory database, so each check reads what the one before it saved.
const mockDb = { rule: null, logs: [], messages: [] };
const mockGetAdAccounts = jest.fn();

jest.mock("../../services/facebookAdsService", () =>
  jest.fn(() => ({ getAdAccounts: mockGetAdAccounts })),
);
jest.mock("../../services/facebookSystemUserTokenService", () => ({
  resolveSystemUserDirectToken: jest.fn().mockResolvedValue("token"),
}));
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: () => ({
    company: { findUnique: async () => ({}) },
    facebookAdsBudgetAlertRule: {
      findMany: async () => [{ ...mockDb.rule }],
      update: async ({ data }) => Object.assign(mockDb.rule, data),
    },
    facebookAdsBudgetAlertLog: {
      create: async ({ data }) => {
        mockDb.logs.push({ id: `log-${mockDb.logs.length}`, createdAt: new Date(), ...data });
      },
      findMany: async ({ where }) =>
        mockDb.logs
          .filter((log) => (where.status ? log.status === where.status : true))
          .filter((log) => (where.createdAt ? log.createdAt >= where.createdAt.gte : true))
          .filter((log) => (where.message ? log.message.startsWith(where.message.startsWith) : true))
          .reverse(),
      update: async ({ where, data }) =>
        Object.assign(mockDb.logs.find((log) => log.id === where.id), data),
    },
    whatsAppMessage: {
      findMany: async ({ where }) =>
        mockDb.messages.filter(
          (m) => where.messageId.in.includes(m.messageId) && m.status === where.status,
        ),
    },
  }),
  safeQuery: (operation) => operation(),
}));
jest.mock("../../services/whatsapp/agentAlertTemplate", () => ({ deliverAgentAlert: jest.fn() }));
jest.mock("../../services/systemIncidentAlertService", () => ({
  INCIDENT_TYPES: {},
  SEVERITIES: {},
  dispatchIncident: jest.fn().mockResolvedValue({}),
}));

const { deliverAgentAlert } = require("../../services/whatsapp/agentAlertTemplate");
const { dispatchIncident } = require("../../services/systemIncidentAlertService");
const { runDueRules } = require("../../services/facebookAdsBudgetAlertService");

const HOUR = 60 * 60 * 1000;
const PERSON_LIMIT = { code: 131049, title: "This message was not delivered to maintain healthy ecosystem engagement." };
const refuse = (index, error = PERSON_LIMIT) =>
  Object.assign(mockDb.messages[index], { status: "FAILED", metadata: JSON.stringify({ errors: [error] }) });
const after = (hours) => {
  jest.setSystemTime(Date.now() + hours * HOUR);
  return runDueRules();
};
const account = (fields) =>
  mockGetAdAccounts.mockResolvedValue({
    success: true,
    data: [{ account_id: "1", name: "Ads", currency: "EGP", spend_cap: "0", amount_spent: "0", ...fields }],
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date("2026-12-27T10:00:00Z"), doNotFake: ["nextTick", "setImmediate"] });
  mockDb.logs = [];
  mockDb.messages = [];
  mockDb.rule = {
    id: "rule-1",
    companyId: "company-1",
    scope: "AD_ACCOUNT",
    metric: "ACCOUNT_BALANCE",
    thresholdAmount: 100,
    recipientPhones: '["01000000000"]',
    lastState: "OK",
    cooldownMinutes: 720,
    adAccountId: "account-1",
    adAccount: { id: "account-1", accountId: "1", name: "Ads", currency: "EGP" },
  };
  deliverAgentAlert.mockImplementation(async ({ recipients }) => ({
    results: recipients.map(({ phone }) => {
      const messageId = `wamid-${mockDb.messages.length}`;
      mockDb.messages.push({ messageId, status: "SENT", metadata: null });
      return { recipient: phone, ok: true, messageId };
    }),
  }));
  account({ funding_source_details: { type: 20, display_string: "Available Balance (EGP 75 EGP)" } });
});
afterEach(() => jest.useRealTimers());

describe("an alert Meta refuses after WhatsApp accepted it", () => {
  it("is logged as not delivered and sent again after 24 hours, until it arrives", async () => {
    await runDueRules();
    refuse(0);

    await after(13); // past the rule's own 12 hours
    expect(mockDb.logs).toHaveLength(1);
    expect(mockDb.logs[0]).toMatchObject({ status: "FAILED", failureReason: expect.stringMatching(/^131049 /) });
    expect(deliverAgentAlert).toHaveBeenCalledTimes(1);

    await after(12);
    expect(deliverAgentAlert).toHaveBeenCalledTimes(2);
    expect(dispatchIncident).toHaveBeenCalledTimes(1);

    await after(48);
    expect(deliverAgentAlert).toHaveBeenCalledTimes(2);
  });

  it("waits only the rule's own time when the reason is not Meta's limit", async () => {
    await runDueRules();
    refuse(0, { code: 131026, title: "Message undeliverable" });

    await after(11);
    expect(deliverAgentAlert).toHaveBeenCalledTimes(1);
    await after(2);
    expect(deliverAgentAlert).toHaveBeenCalledTimes(2);
  });

  it("is not sent again when another number received it", async () => {
    mockDb.rule.recipientPhones = '["01000000000","01000000001"]';
    await runDueRules();
    refuse(0);

    await after(48);
    expect(mockDb.logs.map((log) => log.status)).toEqual(["FAILED", "SENT"]);
    expect(deliverAgentAlert).toHaveBeenCalledTimes(1);
  });

  it("is not sent again once the money is back", async () => {
    await runDueRules();
    refuse(0);
    account({ funding_source_details: { type: 20, display_string: "Available Balance (EGP 900 EGP)" } });

    await after(25);
    expect(mockDb.logs[0].status).toBe("FAILED");
    expect(deliverAgentAlert).toHaveBeenCalledTimes(1);
  });
});

it("tries again when no number could be sent to at all", async () => {
  deliverAgentAlert.mockResolvedValueOnce({ reason: "no_template_configured", results: [] });
  await runDueRules();

  await after(11);
  expect(deliverAgentAlert).toHaveBeenCalledTimes(1);
  await after(2);
  expect(deliverAgentAlert).toHaveBeenCalledTimes(2);
});

it("repeats a refused notice that the alert cannot measure, and stops once it arrives", async () => {
  account({ funding_source_details: { type: 1, display_string: "VISA *4242" } });
  await runDueRules();
  await after(0.25);
  expect(deliverAgentAlert).toHaveBeenCalledTimes(1);
  refuse(0);

  await after(13);
  expect(deliverAgentAlert).toHaveBeenCalledTimes(1);
  await after(12);
  expect(deliverAgentAlert).toHaveBeenCalledTimes(2);
  await after(48);
  expect(deliverAgentAlert).toHaveBeenCalledTimes(2);
});
