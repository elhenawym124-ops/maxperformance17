// Address patterns that sent Swan orders to the wrong governorate, or left them without a Turbo area (Dec 2026).
jest.mock('axios', () => ({ post: jest.fn(), get: jest.fn() }));
jest.mock('../../../services/radiologyAiDraftService', () => ({
  resolveAiKey: jest.fn(),
  callChatCompletion: jest.fn(),
}));

const axios = require('axios');
const { resolveAiKey, callChatCompletion } = require('../../../services/radiologyAiDraftService');
const { getTurboGovernorateName, inferGovernorateFromText } = require('../../../utils/turbo/governorateMapper');
const { formatOrderForTurbo } = require('../../../utils/turbo/orderFormatter');
const { resolveAndApplyTurboLocation, clearTurboResolverCaches } = require('../../../services/turbo/turboAiAreaResolver');
const LocationService = require('../../../services/turbo/locationService');
const ShipmentService = require('../../../services/turbo/shipmentService');

const TURBO_MAP = {
  1: ['القاهرة', ['عين شمس', 'الشرابية', 'مدينة نصر', 'عزبة النخل', 'المرج']],
  2: ['الجيزة', ['العمرانية', 'فيصل']],
  28: ['أطراف القاهرة والجيزة', ['التجمع الخامس']],
  3: ['الشرقية', ['الزقازيق', 'الحسينية']],
  9: ['الغربية', ['طنطا', 'زفتى']],
  8: ['الإسكندرية', ['سموحة', 'رشدى']],
  26: ['الوادي الجديد', ['الخارجة']],
  13: ['كفر الشيخ', ['كفر الشيخ', 'دسوق']],
  18: ['دمياط', ['دمياط', 'دمياط الجديدة']],
  20: ['الأقصر', ['الاقصر', 'اسنا']],
  22: ['السويس', ['السويس', 'حى فيصل']],
};
const governments = Object.entries(TURBO_MAP).map(([id, [name]]) => ({ id, name }));
const areasOf = (id) => TURBO_MAP[id][1].map((name, i) => ({ id: `${id}-${i}`, name }));

const locationService = new LocationService({ companyId: 'comp_test' });
locationService.getGovernments = async () => ({ success: true, governments });
locationService.getAreas = async (id) => ({ success: true, areas: areasOf(id) });

async function shipOrder({ governorate, city, address, aiGuess }) {
  callChatCompletion.mockResolvedValue(JSON.stringify({ confidence: 0.9, reason: 'test', ...aiGuess }));
  const order = {
    orderNumber: 'ORD-1',
    customerName: 'عميل تجربة',
    customerPhone: '01012345678',
    governorate,
    city,
    shippingAddress: JSON.stringify({ address, city, governorate }),
    total: 300,
    orderItems: [],
  };
  const orderData = formatOrderForTurbo(order, null, []);
  const resolution = await resolveAndApplyTurboLocation({
    prisma: { storefrontSettings: { findUnique: async () => null } },
    turboService: locationService,
    companyId: 'comp_test',
    order,
    orderData,
  });
  if (!resolution.resolved) return { resolution };

  axios.post.mockResolvedValue({ data: { success: 1, result: { code: 'T-1', bar_code: 'B-1' } } });
  const shipments = new ShipmentService({
    getApiKey: async () => 'key',
    getHeaders: async () => ({}),
    getMainClientCode: async () => '1',
    getSenderNumber: async () => '01000000000',
    baseUrl: 'https://turbo.test',
    timeout: 1000,
  });
  shipments._fetchGovernments = async () => governments;
  shipments._fetchAreas = async (id) => areasOf(id);
  await shipments.createShipment(orderData);
  const payload = axios.post.mock.calls.at(-1)[1];
  return { resolution, sent: `${payload.government}/${payload.area}` };
}

beforeEach(() => {
  jest.clearAllMocks();
  clearTurboResolverCaches();
  resolveAiKey.mockResolvedValue({ id: 'k', provider: 'GOOGLE', apiKey: 'test' });
});

describe('a neighbourhood or street word is not a governorate', () => {
  test.each([
    ['القاهرة', 'Cairo', 'متفرع من شارع عين شمس الدور الثالث عين شمس الشرقية', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'عين شمس', 'عين شمس الغربيه', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'Cairo', 'شارع عين شمس الشرقيه', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'Cairo', 'مساكن الشرقيه الدور الاول', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'Cairo', 'عزبة النخل الغربية', 'عزبة النخل', 'القاهرة'],
    ['الجيزة', 'Giza', 'العمرانيه الغربيه مجمع المدارس شارع عبد اللطيف', 'العمرانية', 'الجيزة'],
    ['الجيزة', 'Giza', 'عمرانيه غربيه محافظه الجيزه شارع الزهراء', 'العمرانية', 'الجيزة'],
    ['القاهرة', 'Cairo', '٧شارع الوادي الجديد المتفرع من الامام الحسين الشرابية القاهرة', 'الشرابية', 'القاهرة'],
    ['القاهرة', 'Cairo', 'آخر مكرم عبيد بجوار معهد الألسن ٧ش محسن رشدي', 'مدينة نصر', 'القاهرة'],
    ['القاهرة', 'Cairo', '113شارع مصر اسكندريه عين شمس', 'عين شمس', 'القاهرة'],
    ['الجيزة', 'Giza', 'شقة بالعمرانية الغربية', 'العمرانية', 'الجيزة'],
    ['القاهرة', 'Cairo', 'شقة بعين شمس الشرقية', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'Cairo', 'جسر السويس شارع جمال عبد الناصر', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'Cairo', 'شارع بورسعيد', 'عين شمس', 'القاهرة'],
    ['القاهرة', 'Cairo', 'الدور الاول (عين شمس الشرقية).', 'عين شمس', 'القاهرة'],
  ])('%s (%s) "%s" ships to %s', async (governorate, city, address, area, expectedGov) => {
    const { resolution, sent } = await shipOrder({ governorate, city, address, aiGuess: { area, governorate: expectedGov } });
    expect(resolution).toMatchObject({ resolved: true, governorate: expectedGov, area });
    expect(sent).toBe(`${expectedGov}/${area}`);
  });

  test.each([
    ['الشرقيه الحسينيه الاخيوه', 'الشرقية'],
    ['محافظه الغربيه مركز زفتى', 'الغربية'],
    ['الزقازيق الشرقية', 'الشرقية'],
    ['عين شمس الشرقية محافظة الغربية', 'الغربية'],
    ['سموحة الاسكندرية', 'الإسكندرية'],
    ['بجوار بنك مصر الاسكندرية', 'الإسكندرية'],
    ['رشدي شارع سوريا', 'الإسكندرية'],
    ['بجوار بنك مصر رشدي', 'الإسكندرية'],
    ['شارع الجلاء المنصوره', 'الدقهلية'],
  ])('still relocates a Cairo order whose address really is elsewhere: "%s" → %s', (address, expected) => {
    expect(getTurboGovernorateName('القاهرة', 'Cairo', address)).toBe(expected);
  });

  test('رشدي stays an Alexandria district when no governorate was chosen', () => {
    expect(inferGovernorateFromText('شارع سوريا رشدي')).toBe('الإسكندرية');
  });

  test('area search for "عين شمس الشرقية" is not limited to الشرقية', async () => {
    const { matches } = await locationService.searchAreaByText('عين شمس الشرقية');
    expect(matches[0]).toMatchObject({ governorate: 'القاهرة', area: 'عين شمس' });
  });
});

describe('an area carrying the governorate name', () => {
  test.each([
    ['كفر الشيخ', 'Kafr El Sheikh', 'كفر الشيخ', 'كفر الشيخ'],
    ['دمياط', 'Damietta', 'دمياط', 'دمياط'],
    ['الأقصر', 'Luxor', 'الأقصر', 'الاقصر'],
    ['السويس', 'Suez', 'السويس', 'السويس'],
  ])('%s is accepted because Turbo lists it', async (governorate, city, guess, area) => {
    const { resolution, sent } = await shipOrder({ governorate, city, address: 'ابراج الربيع برج اربعه', aiGuess: { area: guess, governorate } });
    expect(resolution).toMatchObject({ resolved: true, governorate, area, source: 'ai_turbo_map' });
    expect(sent).toBe(`${governorate}/${area}`);
  });

  test.each([
    ['not listed by Turbo', 'الإسكندرية', 'Alexandria', 0.95],
    ['Greater Cairo', 'القاهرة', 'Cairo', 0.95],
    ['low confidence', 'كفر الشيخ', 'Kafr El Sheikh', 0.3],
  ])('is still held for details: %s', async (_label, governorate, city, confidence) => {
    const { resolution } = await shipOrder({ governorate, city, address: 'الدور الخامس', aiGuess: { area: governorate, governorate, confidence } });
    expect(resolution).toMatchObject({ resolved: false, reason: 'LOW_CONFIDENCE_OR_EMPTY' });
  });
});

test('a verified area is dispatched with its own governorate, not one re-read from the address', async () => {
  const { resolution, sent } = await shipOrder({
    governorate: 'القاهرة',
    city: 'Cairo',
    address: 'بجوار كمبوند المستقبل عند الموقف القديم',
    aiGuess: { area: 'عين شمس', governorate: 'القاهرة' },
  });
  expect(resolution).toMatchObject({ resolved: true, governorate: 'القاهرة', area: 'عين شمس' });
  expect(sent).toBe('القاهرة/عين شمس');
});
