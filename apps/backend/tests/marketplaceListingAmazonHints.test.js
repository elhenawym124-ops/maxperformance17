const { amazonHint } = require('../services/marketplaceListingAmazonHints');
const { parseIssues } = require('../services/marketplaceListingAmazon');

const CODES = [
  '20014', '18027', '100581', '18729', '100239', '5882', '18146', '13013',
  '100730', '100144', '90220', '90244', '101067', '100470', '99022', '8560',
  '100521', '18367', '18448', '90000900',
];

describe('amazonHint', () => {
  test('returns an Arabic fix for every known code and null otherwise', () => {
    CODES.forEach((code) => {
      const hint = amazonHint(code);
      expect(typeof hint).toBe('string');
      expect(hint.length).toBeGreaterThan(5);
      expect(hint).not.toBe(amazonHint('unknown-code'));
    });
    expect(amazonHint('xyz')).toBeNull();
    expect(amazonHint(null)).toBeNull();
    expect(amazonHint(100470)).toBe(amazonHint('100470'));
    expect(amazonHint(100470)).toContain('مرتين');
    expect(amazonHint(99022)).toContain('لا تخمّنها');
    expect(amazonHint(18146)).toContain('توقف');
    expect(amazonHint(100521)).toContain('48');
    expect(amazonHint(5882)).toContain('Generic');
  });

  test('parseIssues adds code and appends a fix hint when known', () => {
    const res = parseIssues({
      issues: [
        { code: '100470', message: 'Title repeated word', severity: 'ERROR', attributeNames: ['item_name'] },
        { code: '99022', message: 'Missing required attribute', severity: 'WARNING' },
        { code: '12345', message: 'Other', severity: 'WARNING' },
      ],
    });
    expect(res.blockers).toHaveLength(1);
    expect(res.blockers[0]).toMatchObject({ field: 'item_name', code: '100470' });
    expect(res.blockers[0].message).toContain('Title repeated word — الحل: ');
    expect(res.blockers[0].message).toContain('احذف التكرار');
    expect(res.warnings).toHaveLength(2);
    expect(res.warnings[0]).toMatchObject({ code: '99022' });
    expect(res.warnings[0].message).toContain(' — الحل: ');
    expect(res.warnings[1]).toMatchObject({ code: '12345', message: 'Other' });
  });
});

describe('amazon fetchStatus approved flag', () => {
  const amazon = require('../services/marketplaceListingAmazon');
  const ctxWith = (handler) => ({
    country: 'EGY',
    session: { creds: { sellingPartnerId: 'S1' }, extra: { marketplaceId: 'M1' }, request: async (method, url, options) => handler(url, options) },
  });
  const makeRes = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });

  test('approved only without ERROR issues and with DISCOVERABLE/BUYABLE status', async () => {
    let payload = { summaries: [{ status: ['DISCOVERABLE'] }], issues: [] };
    const ctx = ctxWith(() => makeRes(200, payload));
    const listing = { sku: 'SKU-1', remote: { id: 'SKU-1' } };
    expect((await amazon.fetchStatus(listing, ctx)).approved).toBe(true);
    payload = { summaries: [{ status: ['BUYABLE'] }], issues: [] };
    expect((await amazon.fetchStatus(listing, ctx)).approved).toBe(true);
    payload = { summaries: [{ status: ['INACTIVE'] }], issues: [] };
    expect((await amazon.fetchStatus(listing, ctx)).approved).toBe(false);
    payload = { summaries: [{ status: ['DISCOVERABLE'] }], issues: [{ code: '100470', message: 'Bad', severity: 'ERROR' }] };
    const res = await amazon.fetchStatus(listing, ctx);
    expect(res.approved).toBe(false);
    expect(res.remote.messages.join(' ')).toContain(' — الحل: ');
  });
});
