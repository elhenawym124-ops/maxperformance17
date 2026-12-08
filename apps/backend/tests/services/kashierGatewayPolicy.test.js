const { evaluateCompanyGateway } = require('../../services/kashierService');

const centralReady = {
  enabled: true,
  hasCredentials: true,
  feePercent: 2,
  config: { merchantId: 'MID-CENTRAL', apiKey: 'central-key', secretKey: 'central-secret', mode: 'live' },
};

const centralDisabled = { ...centralReady, enabled: false };

describe('Kashier gateway policy', () => {
  test('no credentials and no approval → none/no_credentials', () => {
    const result = evaluateCompanyGateway(null, centralReady);
    expect(result.mode).toBe('none');
    expect(result.reason).toBe('no_credentials');
    expect(result.config).toBeNull();
    expect(result.feePercent).toBe(0);
  });

  test('company credentials always win and carry no commission', () => {
    const result = evaluateCompanyGateway(
      { merchantId: 'MID-OWN', apiKey: 'own-key', secretKey: 'own-secret', mode: 'live' },
      centralReady,
    );
    expect(result.mode).toBe('own');
    expect(result.feePercent).toBe(0);
    expect(result.config.merchantId).toBe('MID-OWN');
  });

  test('platform ownership without approval never falls back to the central account', () => {
    const result = evaluateCompanyGateway({ ownership: 'platform' }, centralReady);
    expect(result.mode).toBe('none');
    expect(result.reason).toBe('approval_none');
    expect(result.config).toBeNull();
  });

  test('pending platform request stays blocked', () => {
    const result = evaluateCompanyGateway(
      { ownership: 'platform', platformApproval: { status: 'pending' } },
      centralReady,
    );
    expect(result.mode).toBe('none');
    expect(result.reason).toBe('approval_pending');
  });

  test('approved + central enabled → platform gateway with the agreed commission', () => {
    const result = evaluateCompanyGateway(
      { ownership: 'platform', platformApproval: { status: 'approved', feePercent: 2.5 } },
      centralReady,
    );
    expect(result.mode).toBe('platform');
    expect(result.feePercent).toBe(2.5);
    expect(result.config.merchantId).toBe('MID-CENTRAL');
  });

  test('approved request is void while the platform switch is off', () => {
    const result = evaluateCompanyGateway(
      { ownership: 'platform', platformApproval: { status: 'approved', feePercent: 2.5 } },
      centralDisabled,
    );
    expect(result.mode).toBe('none');
    expect(result.reason).toBe('central_gateway_disabled');
  });

  test('approved request without central credentials stays blocked', () => {
    const result = evaluateCompanyGateway(
      { ownership: 'platform', platformApproval: { status: 'approved', feePercent: 2.5 } },
      { ...centralReady, hasCredentials: false },
    );
    expect(result.mode).toBe('none');
    expect(result.reason).toBe('central_not_configured');
  });

  test('approved without an explicit rate falls back to the platform default fee', () => {
    const result = evaluateCompanyGateway(
      { ownership: 'platform', platformApproval: { status: 'approved' } },
      centralReady,
    );
    expect(result.mode).toBe('platform');
    expect(result.feePercent).toBe(2);
  });

  test('rejected / revoked approvals keep card payments off', () => {
    ['rejected', 'revoked'].forEach((status) => {
      const result = evaluateCompanyGateway(
        { ownership: 'platform', platformApproval: { status, feePercent: 3 } },
        centralReady,
      );
      expect(result.mode).toBe('none');
      expect(result.reason).toBe(`approval_${status}`);
    });
  });
});
