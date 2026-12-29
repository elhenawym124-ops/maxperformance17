// Turbo shipments created by bulk dispatch and distribution rules must resolve the Turbo area first.
jest.mock('../../../services/radiologyAiDraftService', () => ({
  resolveAiKey: jest.fn(),
  callChatCompletion: jest.fn(),
}));

const { resolveAiKey, callChatCompletion } = require('../../../services/radiologyAiDraftService');
const { clearTurboResolverCaches } = require('../../../services/turbo/turboAiAreaResolver');
const TurboService = require('../../../services/turboService');
const { createProviderShipment } = require('../../../services/shippingProviderService');

const AREAS = { 1: ['عين شمس', 'مدينة نصر', 'وسط البلد'], 2: ['العمرانية', 'فيصل'] };

function buildShipment({ city = 'Cairo', address, settings = {} }) {
  return {
    id: 'shipment-1',
    companyId: 'company-1',
    orderId: 'order-1',
    shippingCompanyId: 'carrier-turbo',
    metadata: '{}',
    order: {
      id: 'order-1',
      orderNumber: 'ORD-1',
      status: 'CONFIRMED',
      customerName: 'عميل تجربة',
      customerPhone: '01012345678',
      governorate: 'القاهرة',
      city,
      shippingAddress: address,
      total: 300,
      metadata: JSON.stringify({ source: 'test' }),
      orderItems: [{ productName: 'منتج', quantity: 1, price: 300 }],
    },
    shippingCompany: {
      id: 'carrier-turbo',
      name: 'Turbo',
      providerKey: 'TURBO',
      integrationMode: 'LIVE',
      settings: JSON.stringify({ apiKey: 'turbo-test-key', ...settings }),
    },
  };
}

function buildPrisma(shipment) {
  return {
    shippingCompany: { findFirst: jest.fn(async () => shipment.shippingCompany) },
    shipment: { update: jest.fn(async ({ data }) => ({ id: shipment.id, ...data })) },
    order: { update: jest.fn(async ({ data }) => ({ id: 'order-1', ...data })) },
  };
}

async function dispatch(options) {
  const shipment = buildShipment(options);
  const prisma = buildPrisma(shipment);
  const updated = await createProviderShipment(prisma, shipment, { allowLiveCreate: true, force: true });
  return { prisma, updated, metadata: JSON.parse(updated.metadata), sent: TurboService.prototype.createShipment.mock.calls };
}

const aiAnswers = (answer) => callChatCompletion.mockResolvedValue(JSON.stringify(answer));

describe('Turbo area on shipments created through the provider service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearTurboResolverCaches();
    resolveAiKey.mockResolvedValue({ id: 'k', provider: 'GOOGLE', apiKey: 'test' });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(TurboService.prototype, 'getGovernments').mockResolvedValue({
      governments: [{ id: 1, name: 'القاهرة' }, { id: 2, name: 'الجيزة' }],
    });
    jest.spyOn(TurboService.prototype, 'getAreas').mockImplementation(async (id) => ({
      areas: AREAS[id].map((name, i) => ({ id: `${id}-${i}`, name })),
    }));
    jest.spyOn(TurboService.prototype, 'searchAreaByText').mockResolvedValue({ matches: [] });
    jest.spyOn(TurboService.prototype, 'createShipment').mockResolvedValue({
      success: true,
      shipmentId: 'T-1',
      trackingNumber: 'B-1',
      status: 'turbo_sent',
    });
  });

  afterEach(() => jest.restoreAllMocks());

  test('an area named in the address is taken from the Turbo map without calling the AI model', async () => {
    const { prisma, sent, updated } = await dispatch({ address: 'عين شمس شارع احمد عصمت عمارة 5' });

    expect(sent[0][0]).toMatchObject({ governorate: 'القاهرة', area: 'عين شمس', verifiedTurboArea: 'عين شمس' });
    expect(updated.trackingNumber).toBe('B-1');
    expect(callChatCompletion).not.toHaveBeenCalled();
    expect(prisma.order.update.mock.calls[0][0].data).toMatchObject({ city: 'عين شمس' });
    // The tracking number is written on top of the resolved area, not instead of it.
    expect(JSON.parse(prisma.order.update.mock.calls.at(-1)[0].data.metadata)).toMatchObject({
      source: 'test',
      trackingNumber: 'B-1',
      turboAreaResolution: { status: 'resolved', area: 'عين شمس' },
    });
  });

  test('an area the map cannot match is asked from the AI model once', async () => {
    aiAnswers({ area: 'مدينة نصر', governorate: 'القاهرة', confidence: 0.9 });
    const { sent } = await dispatch({ address: 'اخر مكرم عبيد بجوار معهد الالسن عمارة 7' });

    expect(callChatCompletion).toHaveBeenCalledTimes(1);
    expect(sent[0][0]).toMatchObject({ governorate: 'القاهرة', verifiedTurboArea: 'مدينة نصر' });
  });

  test('an order whose area stays unknown is held before Turbo', async () => {
    aiAnswers({ area: '', governorate: '', confidence: 0.1 });
    const { sent, metadata } = await dispatch({ address: 'بجوار المسجد الكبير عمارة 7' });

    expect(sent).toHaveLength(0);
    expect(metadata.providerStatus).toBe('SKIPPED');
    expect(metadata.providerSkipReason).toMatch(/^AREA_UNRESOLVED: /);
  });

  test('an order that names its own area is not held when the AI model fails', async () => {
    callChatCompletion.mockRejectedValue(new Error('AI HTTP 401'));
    const { sent } = await dispatch({ city: 'حي غير موجود', address: 'بجوار المسجد الكبير عمارة 7' });

    expect(sent).toHaveLength(1);
  });

  test('with aiAreaResolverEnabled off the AI model is not called and the order still ships', async () => {
    const { sent, updated } = await dispatch({
      address: 'بجوار المسجد الكبير عمارة 7',
      settings: { aiAreaResolverEnabled: false },
    });

    expect(callChatCompletion).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    expect(updated.trackingNumber).toBe('B-1');
  });
});
