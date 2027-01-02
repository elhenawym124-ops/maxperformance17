jest.mock('../services/marketplaceListingService', () => ({}));
jest.mock('../services/marketplaceListingTemplateService', () => ({ exportListings: jest.fn() }));
jest.mock('../services/marketplaceListingIsolation', () => ({}));
jest.mock('../services/marketplaceHubOpsService', () => ({}));

const templateService = require('../services/marketplaceListingTemplateService');
const controller = require('../controller/marketplaceListingController');

function makeReq() {
  return { user: { companyId: 'company-1' }, params: { id: 'template-1' }, body: { listingIds: ['listing-1'] } };
}

function makeRes() {
  const res = { statusCode: null, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
}

describe('marketplaceListingController.exportTemplate', () => {
  beforeEach(() => jest.clearAllMocks());

  test('copies skipped into the error response', async () => {
    const skipped = [{ listingId: 'listing-1', name: 'Item', blockers: [{ field: 'title', message: 'missing' }] }];
    const errors = [{ field: 'title', message: 'missing' }];
    templateService.exportListings.mockRejectedValue(Object.assign(new Error('blocked'), {
      code: 'HAS_BLOCKERS', statusCode: 422, errors, skipped,
    }));
    const res = makeRes();
    await controller.exportTemplate(makeReq(), res);
    expect(templateService.exportListings).toHaveBeenCalledWith('company-1', 'template-1', { listingIds: ['listing-1'] });
    expect(res.statusCode).toBe(422);
    expect(res.body).toEqual({
      success: false, code: 'HAS_BLOCKERS', message: 'blocked', errors, skipped,
    });
  });

  test('omits skipped when the error has none', async () => {
    templateService.exportListings.mockRejectedValue(Object.assign(new Error('bad'), {
      code: 'INVALID_INPUT', statusCode: 400,
    }));
    const res = makeRes();
    await controller.exportTemplate(makeReq(), res);
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ success: false, code: 'INVALID_INPUT', message: 'bad' });
    expect(res.body).not.toHaveProperty('skipped');
  });
});
