const mockGetAdAccounts = jest.fn();
const mockUpdateRule = jest.fn().mockResolvedValue({});

jest.mock("../../services/facebookAdsService", () =>
  jest.fn(() => ({ getAdAccounts: mockGetAdAccounts })),
);
jest.mock("../../services/facebookSystemUserTokenService", () => ({
  resolveSystemUserDirectToken: jest.fn().mockResolvedValue("token"),
}));
jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: () => ({
    company: { findUnique: jest.fn().mockResolvedValue({}) },
    facebookAdsBudgetAlertRule: { update: mockUpdateRule },
    facebookAdsBudgetAlertLog: { create: jest.fn().mockResolvedValue({}) },
  }),
  safeQuery: (operation) => operation(),
}));
jest.mock("../../services/whatsapp/WhatsAppNotificationService", () => ({
  sendNotification: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock("../../services/systemIncidentAlertService", () => ({
  INCIDENT_TYPES: {},
  SEVERITIES: {},
  dispatchIncident: jest.fn().mockResolvedValue({}),
}));

const { sendNotification } = require("../../services/whatsapp/WhatsAppNotificationService");
const { evaluateRule } = require("../../services/facebookAdsBudgetAlertService");

const CARD = { type: 1, display_string: "VISA *4242" };
const prepaid = (display_string) => ({ type: 20, display_string });

// Limit 100. Meta sends money in cents.
const check = (account, { metric = "ACCOUNT_BALANCE", rule, ...options } = {}) => {
  mockGetAdAccounts.mockResolvedValue({
    success: true,
    data: [{ account_id: "1", name: "Ads", currency: "EGP", ...account }],
  });
  return evaluateRule(
    {
      id: "rule-1",
      companyId: "company-1",
      scope: "AD_ACCOUNT",
      metric,
      thresholdAmount: 100,
      recipientPhones: '["01000000000"]',
      lastState: "OK",
      cooldownMinutes: 720,
      adAccountId: "account-1",
      adAccount: { id: "account-1", accountId: "1", name: "Ads", currency: "EGP" },
      ...rule,
    },
    options,
  );
};
const savedLabel = () => mockUpdateRule.mock.calls.at(-1)[0].data.lastObservedLabel;

beforeEach(() => jest.clearAllMocks());

describe("money left alert", () => {
  it("fires on a prepaid account when the money left is under the limit", async () => {
    const result = await check({
      balance: "90000",
      spend_cap: "0",
      amount_spent: "500000",
      funding_source_details: prepaid("Available Balance (EGP 75.50 EGP)"),
    });

    expect(result).toMatchObject({ triggered: true, delivered: true });
    expect(result.observation.observedValue).toBe(75.5);
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("stays quiet on a prepaid account with enough left, though its bill is 0", async () => {
    const result = await check({
      balance: "0",
      spend_cap: "0",
      amount_spent: "500000",
      funding_source_details: prepaid("الرصيد المتوفر (ج.م.‏ ٢٬٢٦٦٫٧٥ EGP)"),
    });

    expect(result).toMatchObject({ triggered: false, reason: "not_triggered" });
    expect(result.observation.observedValue).toBe(2266.75);
  });

  it.each(["0", "500", "900000"])("does not fire on a card account whose bill is %s", async (balance) => {
    const result = await check({
      balance,
      spend_cap: "0",
      amount_spent: "500000",
      funding_source_details: CARD,
    });

    expect(result).toMatchObject({ triggered: false, reason: "NOTHING_LEFT_TO_MEASURE" });
    expect(savedLabel()).toBe("NOTHING_LEFT_TO_MEASURE");
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("watches the spending limit of a card account", async () => {
    const capped = { balance: "0", spend_cap: "1000000", funding_source_details: CARD };

    expect((await check({ ...capped, amount_spent: "992000" })).triggered).toBe(true);
    expect((await check({ ...capped, amount_spent: "900000" })).triggered).toBe(false);
  });

  it("watches whichever runs out first on a prepaid account with a limit", async () => {
    const result = await check({
      spend_cap: "1000000",
      amount_spent: "992000",
      funding_source_details: prepaid("Available Balance (EGP 900.00 EGP)"),
    });

    expect(result.triggered).toBe(true);
    expect(result.observation.observedValue).toBe(80);
  });

  it.each([
    ["the prepaid text is unclear", { spend_cap: "0", amount_spent: "0", funding_source_details: prepaid("Prepaid") }],
    ["Meta hides how the account pays", { balance: "0", spend_cap: "0", amount_spent: "0" }],
    ["only the spending limit is known", { spend_cap: "1000000", amount_spent: "0" }],
  ])("says so when %s", async (_case, account) => {
    const result = await check(account);

    expect(result).toMatchObject({ triggered: false, reason: "MONEY_LEFT_UNREADABLE" });
    expect(savedLabel()).toBe("MONEY_LEFT_UNREADABLE");
  });

  it("explains itself in a test message when there is no amount", async () => {
    const result = await check({ spend_cap: "0", funding_source_details: CARD }, { force: true });

    expect(result.delivery.message).toContain("المتبقي للصرف: الحساب يدفع بعد الصرف وبدون حد إنفاق");
    expect(result.delivery.message).not.toContain("غير متاح");
  });
});

describe("spending limit alert", () => {
  const metric = "SPEND_CAP_REMAINING";

  it("fires when little of the limit is left", async () => {
    const result = await check({ spend_cap: "1000000", amount_spent: "992000" }, { metric });
    expect(result.triggered).toBe(true);
    expect(result.observation.observedValue).toBe(80);
  });

  it("does not fire on an account without a limit, which Meta sends as 0", async () => {
    const result = await check({ spend_cap: "0", amount_spent: "992000" }, { metric });
    expect(result).toMatchObject({ triggered: false, reason: "NO_SPEND_CAP" });
  });

  it("says so when Meta does not send the limit", async () => {
    expect((await check({}, { metric })).reason).toBe("MONEY_LEFT_UNREADABLE");
  });
});

describe("notice that an alert cannot measure", () => {
  const card = { balance: "500", spend_cap: "0", funding_source_details: CARD };
  const seenBefore = { lastObservedLabel: "NOTHING_LEFT_TO_MEASURE" };
  const savedSettings = () => mockUpdateRule.mock.calls.at(-1)[0].data.settings;

  it("waits for a second check, then tells the rule's numbers once", async () => {
    await check(card);
    expect(sendNotification).not.toHaveBeenCalled();

    const result = await check(card, { rule: seenBefore });
    expect(result.triggered).toBe(false);
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification.mock.calls[0][0]).toMatchObject({
      recipientPhone: "01000000000",
      contentOverride: expect.stringContaining("الحساب يدفع بعد الصرف وبدون حد إنفاق"),
    });

    await check(card, { rule: { ...seenBefore, settings: savedSettings() } });
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("tells again when the rule moves to another account", async () => {
    await check(card, { rule: seenBefore });
    await check(card, { rule: { ...seenBefore, settings: savedSettings(), adAccountId: "account-2" } });
    expect(sendNotification).toHaveBeenCalledTimes(2);
  });

  it("tries again after the cooldown when WhatsApp did not take it", async () => {
    sendNotification.mockResolvedValueOnce({ success: false, reason: "no_session" });
    await check(card, { rule: seenBefore });
    const settings = savedSettings();

    await check(card, { rule: { ...seenBefore, settings } });
    expect(sendNotification).toHaveBeenCalledTimes(1);

    await check(card, { rule: { ...seenBefore, settings, cooldownMinutes: 0 } });
    expect(sendNotification).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when the whole Meta request failed, which is not about this account", async () => {
    mockGetAdAccounts.mockResolvedValue({ success: false, error: "down" });
    const result = await evaluateRule({
      id: "rule-1",
      companyId: "company-1",
      scope: "AD_ACCOUNT",
      metric: "ACCOUNT_BALANCE",
      thresholdAmount: 100,
      recipientPhones: '["01000000000"]',
      lastObservedLabel: "FACEBOOK_API_ERROR",
      adAccount: { id: "account-1", accountId: "1" },
    });
    expect(result.reason).toBe("FACEBOOK_API_ERROR");
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
