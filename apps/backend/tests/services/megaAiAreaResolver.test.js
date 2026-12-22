jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  safeQuery: (op) => op(),
}));
jest.mock('../../services/radiologyAiDraftService', () => ({
  resolveAiKey: jest.fn().mockResolvedValue(null),
  callChatCompletion: jest.fn(),
}));

const axios = require('axios');
const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const { callChatCompletion } = require('../../services/radiologyAiDraftService');
const { clearMegaAreaCache } = require('../../services/mega/megaAiAreaResolver');
const MegaService = require('../../services/megaService');

// Names copied from Mega's live list, including its "حي" prefix and the doubled name.
const SECTORS = [
  { id: 1, name: 'شبرا مصر', gov_name: 'القاهرة' },
  { id: 2, name: 'مدينة نصر', gov_name: 'القاهرة' },
  { id: 44698, name: 'عزبة النخلعزبة النخل', gov_name: 'القاهرة' },
  { id: 33277, name: 'حى الجيزة', gov_name: 'الجيزة' },
  { id: 5, name: '6 اكتوبر', gov_name: 'الجيزة' },
  { id: 33456, name: 'حي بورفؤاد', gov_name: 'بورسعيد' },
  { id: 7, name: 'حي العرب', gov_name: 'بورسعيد' },
  { id: 8, name: 'حي السويس', gov_name: 'السويس' },
  { id: 9, name: 'المنصورة', gov_name: 'الدقهلية' },
];

let prisma;
let seq = 0;
const service = (companyId = 'co-1') =>
  new MegaService({ apiName: `area-${(seq += 1)}`, apiPassword: 'p', settings: {} }, companyId);
const aiSays = (area, governorate, confidence = 0.9) =>
  callChatCompletion.mockResolvedValue(JSON.stringify({ area, governorate, confidence }));
const ROD = { orderNumber: 'ORD-1', governorate: 'القاهرة', city: 'روض الفرج', address: 'شارع روض الفرج', recipientPhone: '01012345678', contents: 'x' };

beforeEach(() => {
  jest.clearAllMocks();
  clearMegaAreaCache();
  prisma = {
    aiKey: {
      findMany: jest.fn().mockResolvedValue([{ id: 'k1', provider: 'OPENAI', apiKey: 'test-key', isActive: true, companyId: 'co-1' }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  getSharedPrismaClient.mockReturnValue(prisma);
  axios.post.mockImplementation((url) => {
    if (url.includes('getAllSectors')) return Promise.resolve({ status: 200, data: SECTORS });
    if (url.includes('addBulkShipments')) return Promise.resolve({ status: 200, data: [{ id: 900, waybill: 'HZ1', order_id: 'ORD-1' }] });
    return Promise.resolve({ status: 200, data: [] });
  });
});

describe('Mega names the area differently (no AI)', () => {
  test.each([
    ['بورسعيد', 'بورفؤاد', 'بورفؤاد أمام كلية تجارة', 33456],
    ['القاهرة', 'عزبة النخل', 'شارع محمد خليل', 44698],
  ])('%s / %s', async (governorate, city, address, id) => {
    expect(await service().resolveSector({ governorate, city, address })).toEqual({ sector_id: id });
    expect(callChatCompletion).not.toHaveBeenCalled();
  });

  test('a bare district name inside a street line, or in another governorate, is not a match', () => {
    const mega = service();
    expect(() => mega.resolveSectorFromList({ governorate: 'بورسعيد', city: 'بورسعيد', address: 'شارع العرب' }, SECTORS)).toThrow(/لا يحدد المنطقة/);
    expect(() => mega.resolveSectorFromList({ governorate: 'أسيوط', city: 'العرب', address: 'شارع' }, SECTORS)).toThrow(/لا يحدد المنطقة/);
  });

  test('the governorate name alone never becomes one of its districts', () => {
    expect(() => service().resolveSectorFromList({ governorate: 'السويس', city: 'السويس', address: 'شارع الجيش' }, SECTORS)).toThrow(/لا يحدد المنطقة/);
  });
});

describe('AI fallback', () => {
  test('sends the order to the verified Mega area', async () => {
    aiSays('شبرا مصر', 'القاهرة');
    const result = await service().createShipment(ROD);
    expect(result.trackingNumber).toBe('HZ1');
    const sent = axios.post.mock.calls.find(([url]) => url.includes('addBulkShipments'))[1].shipments[0];
    expect(sent.sector_id).toBe(1);
  });

  test('the preview shows the area and dispatch reuses the same answer', async () => {
    aiSays('شبرا مصر', 'القاهرة');
    const mega = service();
    expect(await mega.previewShipment(ROD)).toMatchObject({ sectorId: 1, sectorName: 'شبرا مصر', source: 'ai', error: null });
    expect(await mega.resolveSector(ROD)).toEqual({ sector_id: 1 });
    expect(callChatCompletion).toHaveBeenCalledTimes(1);
  });

  test('is not called when the address already names a Mega area', async () => {
    expect(await service().resolveSector({ governorate: 'القاهرة', city: 'مدينة نصر', address: 'x' })).toEqual({ sector_id: 2 });
    expect(callChatCompletion).not.toHaveBeenCalled();
  });

  test('only the areas of the order governorate are offered; greater Cairo spans both lists', async () => {
    aiSays('6 اكتوبر', 'الجيزة');
    expect(await service().resolveSector({ governorate: 'أطراف القاهرة والجيزة', city: 'ماونتن فيو', address: 'البوليفارد' })).toEqual({ sector_id: 5 });
    const { user } = callChatCompletion.mock.calls[0][0];
    expect(user).toContain('شبرا مصر');
    expect(user).not.toContain('المنصورة');
  });

  test.each([
    ['an area that is not in the list', 'روض الفرج', 'القاهرة', 0.95],
    ['an area of another governorate', 'المنصورة', 'الدقهلية', 0.95],
    ['low confidence', 'شبرا مصر', 'القاهرة', 0.3],
    ['missing confidence', 'شبرا مصر', 'القاهرة', null],
    ['no area', '', '', 0.9],
  ])('refuses %s and sends nothing to Mega', async (_label, area, gov, confidence) => {
    aiSays(area, gov, confidence);
    await expect(service().createShipment(ROD)).rejects.toThrow(/لا يحدد المنطقة/);
    expect(axios.post.mock.calls.some(([url]) => url.includes('addBulkShipments'))).toBe(false);
  });

  test('an AI outage keeps the original message, gives the quota back and is not cached', async () => {
    callChatCompletion.mockRejectedValueOnce(new Error('AI HTTP 500'));
    const mega = service();
    await expect(mega.resolveSector(ROD)).rejects.toThrow(/لا يحدد المنطقة/);
    expect(prisma.aiKey.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { currentUsage: { decrement: 1 } } }));
    aiSays('شبرا مصر', 'القاهرة');
    expect(await mega.resolveSector(ROD)).toEqual({ sector_id: 1 });
  });

  test('stays off when the tenant turned the AI area resolver off', async () => {
    prisma.company = { findUnique: jest.fn().mockResolvedValue({ settings: JSON.stringify({ turboAiAreaResolverEnabled: false }) }) };
    await expect(service().resolveSector(ROD)).rejects.toThrow(/لا يحدد المنطقة/);
    expect(callChatCompletion).not.toHaveBeenCalled();
  });

  test('bulk create resolves each order on its own', async () => {
    callChatCompletion.mockImplementation(({ user }) => Promise.resolve(JSON.stringify(
      user.includes('روض الفرج') ? { area: 'شبرا مصر', governorate: 'القاهرة', confidence: 0.9 } : { area: '', governorate: '', confidence: 0.1 },
    )));
    const results = await service().createShipmentsBulk([ROD, { ...ROD, orderNumber: 'ORD-2', city: 'القاهرة', address: '22N' }]);
    expect(results[0]).toMatchObject({ success: true, trackingNumber: 'HZ1' });
    expect(results[1]).toMatchObject({ success: false, error: expect.stringMatching(/لا يحدد المنطقة/) });
  });
});
