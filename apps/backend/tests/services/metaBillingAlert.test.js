jest.mock('../../services/redisCacheService', () => ({ setIfAbsent: jest.fn(async () => true) }));
jest.mock('../../services/systemIncidentAlertService', () => ({
  INCIDENT_TYPES: { WHATSAPP_DISCONNECTED: 'WHATSAPP_DISCONNECTED' },
  SEVERITIES: { CRITICAL: 'CRITICAL' },
  dispatchIncident: jest.fn(async () => ({ sent: true })),
}));

const redis = require('../../services/redisCacheService');
const { dispatchIncident } = require('../../services/systemIncidentAlertService');
const { getBillingCause, reportMetaBillingBlock } = require('../../services/whatsapp/metaBillingAlert');

const failure = (wizard, text, code = 131042) => [{
  code,
  message: 'Business eligibility payment issue',
  error_data: { details: `${text} Visit https://business.facebook.com/billing_hub/?wizard_name=${wizard} to resolve.` },
}];
const NO_CARD = failure('ADD_PM', 'no payment method is set up for your WhatsApp Business account.');
const UNPAID = failure('PAY_NOW', 'your WhatsApp Business account has unsettled payments.');

beforeEach(() => {
  jest.clearAllMocks();
  redis.setIfAbsent.mockResolvedValue(true);
});

test('reads the cause from the text Meta sends', () => {
  expect(getBillingCause(NO_CARD)).toBe('ADD_CARD');
  expect(getBillingCause(UNPAID)).toBe('PAY_DUE');
  expect(getBillingCause([{ code: 131042, message: 'errors related to your payment method' }])).toBe('CARD_PROBLEM');
  expect(getBillingCause([{ code: 131047, message: 'Re-engagement message' }])).toBeNull();
  expect(getBillingCause([])).toBeNull();
});

test('a burst of failures raises one alert per cause and never uses WhatsApp', async () => {
  await Promise.all(Array.from({ length: 20 }, () => reportMetaBillingBlock({ companyId: 'c1', sessionId: 's1', errors: NO_CARD })));
  expect(dispatchIncident).toHaveBeenCalledTimes(1);
  expect(dispatchIncident.mock.calls[0][0]).toMatchObject({ companyId: 'c1', skipWhatsApp: true, severity: 'CRITICAL' });
  await reportMetaBillingBlock({ companyId: 'c1', sessionId: 's1', errors: UNPAID });
  expect(dispatchIncident).toHaveBeenCalledTimes(2);
});

test('stays quiet when the other process already raised it, or for other errors', async () => {
  redis.setIfAbsent.mockResolvedValue(false);
  expect(await reportMetaBillingBlock({ companyId: 'c2', sessionId: 's1', errors: NO_CARD })).toBe(false);
  expect(await reportMetaBillingBlock({ companyId: 'c3', sessionId: 's1', errors: [{ code: 131047 }] })).toBe(false);
  expect(dispatchIncident).not.toHaveBeenCalled();
});

test('a broken alert never breaks the delivery status update', async () => {
  dispatchIncident.mockRejectedValueOnce(new Error('down'));
  await expect(reportMetaBillingBlock({ companyId: 'c4', sessionId: 's1', errors: NO_CARD })).resolves.toBe(false);
});
