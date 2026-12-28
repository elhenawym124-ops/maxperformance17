jest.mock('axios', () => ({
  post: jest.fn(),
}));

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  safeQuery: (op) => op(),
}));

const axios = require('axios');
const MegaService = require('../../services/megaService');

describe('MegaService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('formats an order with COD amount, sanitized phone and contents', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const formatted = service.formatOrderForMega(
      {
        id: 'order-1',
        orderNumber: 'ORD-100',
        total: 250,
        paymentStatus: 'PENDING',
        customerName: 'أحمد محمد',
        customerPhone: '01012345678',
        shippingAddress: 'شارع عباس العقاد - مدينة نصر',
        governorate: 'القاهرة',
        notes: '',
      },
      {},
      [{ quantity: 2, product: { name: 'قميص' }, size: 'L', color: 'أحمر' }],
    );

    expect(formatted.orderNumber).toBe('ORD-100');
    expect(formatted.recipientName).toBe('أحمد محمد');
    expect(formatted.recipientPhone).toBe('01012345678');
    expect(formatted.codAmount).toBe(250);
    expect(formatted.isPrepaid).toBe(false);
    expect(formatted.pieces).toBe(2);
    expect(formatted.contents).toContain('قميص');
    expect(formatted.governorate).toContain('القاهرة');
  });

  test('prepaid fully-paid orders have zero COD and paid flag', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const formatted = service.formatOrderForMega(
      {
        id: 'order-2',
        orderNumber: 'ORD-101',
        total: 300,
        paymentStatus: 'COMPLETED',
        customerName: 'سارة',
        customerPhone: '01112345678',
        shippingAddress: 'الجيزة',
      },
      {},
      [],
    );
    expect(formatted.codAmount).toBe(0);
    expect(formatted.isPrepaid).toBe(true);

    const payload = service.buildShipmentPayload(formatted, { sector_id: 12 }, {
      serviceType: 2,
      senderName: 'متجر سوان',
      senderPhone: '01000000000',
      senderAddress: 'المعادي',
      senderSector: 'القاهرة',
      allowOpen: true,
      pod: true,
    });
    expect(payload).toMatchObject({
      sector_id: 12,
      service_type: 2,
      price: 0,
      paid_online: '1',
      allow_open: '1',
      allow_partial: '0',
      pod: '1',
      sender_name: 'متجر سوان',
      order_id: 'ORD-101',
    });
    expect(payload.phone_1).toBe('01112345678');
  });

  test('buildShipmentPayload maps order fields and rejects missing phone', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const orderData = {
      orderNumber: 'ORD-200',
      recipientName: 'عميل',
      recipientPhone: '01012345678',
      recipientPhone2: '01112345678',
      address: 'مدينة نصر',
      governorate: 'القاهرة',
      codAmount: 150.5,
      pieces: 3,
      weight: 2,
      notes: 'ملاحظة',
      contents: 'منتج',
      sectorId: null,
    };
    const payload = service.buildShipmentPayload(orderData, { sector_id: 55 }, {
      serviceType: 1,
      allowOpen: false,
      allowPartial: true,
      paidOnline: false,
    });
    expect(payload).toMatchObject({
      sector_id: 55,
      product_name: 'منتج',
      phone_1: '01012345678',
      phone_2: '01112345678',
      service_type: 1,
      price: 151,
      weight: '2',
      address: 'مدينة نصر',
      client_name: 'عميل',
      order_id: 'ORD-200',
      quantity: '3',
      allow_open: '0',
      allow_partial: '1',
      paid_online: '0',
      otp: null,
      national_id: '0',
    });
    expect(payload.client_id).toBeUndefined();
    expect(() =>
      service.buildShipmentPayload({ ...orderData, recipientPhone: '' }, { sector_id: 55 }, {}),
    ).toThrow(/رقم هاتف/);
  });

  test('buildShipmentPayload keeps phones with leading zero and only sends numeric client_id/OTP code', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const payload = service.buildShipmentPayload(
      {
        orderNumber: 'ORD-201',
        recipientName: 'عميل',
        recipientPhone: '01040477108',
        recipientPhone2: '01111111111',
        address: 'مدينة نصر',
        codAmount: 100,
        pieces: 1,
        weight: 1,
        contents: 'منتج',
        clientId: '12345',
      },
      { sector_id: 55 },
      { otp: '4321', nationalId: true },
    );
    expect(payload.phone_1).toBe('01040477108');
    expect(payload.phone_2).toBe('01111111111');
    expect(payload.client_id).toBe(12345);
    expect(payload.otp).toBe('4321');
    expect(payload.national_id).toBe('1');

    const noNumericClient = service.buildShipmentPayload(
      { recipientPhone: '01000000009', clientId: 'cmxsbx3vj0008ju6ygyn9hv6o' },
      { sector_id: 55 },
      {},
    );
    expect(noNumericClient.client_id).toBeUndefined();
    expect(noNumericClient.otp).toBeNull();
    expect(noNumericClient.national_id).toBe('0');
  });

  test('createShipment calls addBulkShipments and maps waybill response', async () => {
    axios.post.mockResolvedValue({
      status: 200,
      data: [{ waybill: 'WY154830', id: '52', qr_code: 'qr', order_id: 'ORD-1', sector_store_name: 'Nasr' }],
    });
    const service = new MegaService({
      apiName: '145011480',
      apiPassword: 'HEIC@0818',
      apiUrl: 'https://hazem-halan.com/api/shipment.php',
      settings: { sectorId: 55, senderName: 'متجر سوان', serviceType: 1 },
    });

    const result = await service.createShipment({
      orderNumber: 'ORD-1',
      recipientName: 'عميل',
      recipientPhone: '01012345678',
      address: 'مدينة نصر',
      codAmount: 100,
      pieces: 1,
      weight: 1,
      contents: 'منتج',
    });

    expect(result).toMatchObject({
      success: true,
      providerKey: 'MEGA',
      trackingNumber: 'WY154830',
      externalShipmentId: '52',
    });
    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body] = axios.post.mock.calls[0];
    expect(url).toContain('action=addBulkShipments');
    expect(body).toMatchObject({ user: '145011480', password: 'HEIC@0818' });
    expect(body.shipments).toHaveLength(1);
    expect(body.shipments[0]).toMatchObject({
      sector_id: 55,
      order_id: 'ORD-1',
      sender_name: 'متجر سوان',
      price: 100,
    });
  });

  test('createShipment surfaces Mega API errors', async () => {
    axios.post.mockResolvedValue({ status: 401, data: 'User Not Found' });
    const service = new MegaService({
      apiName: 'bad',
      apiPassword: 'bad',
      settings: { sectorId: 55 },
    });

    await expect(
      service.createShipment({ orderNumber: 'ORD-9', recipientPhone: '01012345678', contents: 'x' }),
    ).rejects.toThrow(/خطأ في ربط ميجا/);
  });

  test('createShipmentsBulk sends one addBulkShipments request and maps by order_id', async () => {
    axios.post.mockResolvedValue({
      status: 200,
      data: [
        { waybill: 'WY200', id: '60', order_id: 'ORD-20', qr_code: 'q20', sector_store_name: 'Nasr' },
        { waybill: 'WY201', id: '61', order_id: 'ORD-21', qr_code: 'q21', sector_store_name: 'Haram' },
      ],
    });
    const service = new MegaService({
      apiName: '145011480',
      apiPassword: 'HEIC@0818',
      settings: { sectorId: 55, senderName: 'متجر سوان', serviceType: 1 },
    });

    const results = await service.createShipmentsBulk([
      { orderNumber: 'ORD-20', recipientName: 'عميل 1', recipientPhone: '01012345678', address: 'مدينة نصر', codAmount: 100, contents: 'منتج 1' },
      { orderNumber: 'ORD-21', recipientName: 'عميل 2', recipientPhone: '01112345678', address: 'الهرم', codAmount: 200, contents: 'منتج 2' },
      { orderNumber: 'ORD-22', recipientName: 'عميل 3', recipientPhone: '', address: 'عنوان', codAmount: 50, contents: 'منتج 3' },
    ]);

    expect(results).toHaveLength(3);
    expect(results[0]).toMatchObject({ success: true, trackingNumber: 'WY200', externalShipmentId: '60' });
    expect(results[1]).toMatchObject({ success: true, trackingNumber: 'WY201', externalShipmentId: '61' });
    expect(results[2]).toMatchObject({ success: false });
    expect(results[2].error).toMatch(/رقم هاتف/);

    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body] = axios.post.mock.calls[0];
    expect(url).toContain('action=addBulkShipments');
    expect(body.shipments).toHaveLength(2);
    expect(body.shipments[0]).toMatchObject({ order_id: 'ORD-20', sector_id: 55, price: 100 });
    expect(body.shipments[1]).toMatchObject({ order_id: 'ORD-21', sector_id: 55, price: 200 });
  });

  test('createShipmentsBulk never hands a neighbour waybill to a rejected order', async () => {
    // Mega accepted ORD-30 and ORD-32 but dropped ORD-31 from the response.
    axios.post.mockResolvedValue({
      status: 200,
      data: [
        { waybill: 'WY300', id: '70', order_id: 'ORD-30' },
        { waybill: 'WY302', id: '72', order_id: 'ORD-32' },
      ],
    });
    const service = new MegaService({ apiName: 'u', apiPassword: 'p', settings: { sectorId: 55 } });
    const order = (n) => ({ orderNumber: `ORD-${n}`, recipientPhone: '01012345678', codAmount: 10, contents: 'x' });

    const results = await service.createShipmentsBulk([order(30), order(31), order(32)]);

    expect(results[0]).toMatchObject({ success: true, trackingNumber: 'WY300' });
    expect(results[1]).toMatchObject({ success: false });
    expect(results[1].trackingNumber).toBeUndefined();
    expect(results[2]).toMatchObject({ success: true, trackingNumber: 'WY302' });
  });

  test('createShipmentsBulk splits more than 1000 shipments into separate requests', async () => {
    axios.post.mockImplementation((_url, body) =>
      Promise.resolve({
        status: 200,
        data: body.shipments.map((s) => ({ waybill: `WY-${s.order_id}`, id: s.order_id, order_id: s.order_id })),
      }),
    );
    const service = new MegaService({ apiName: 'u', apiPassword: 'p', settings: { sectorId: 55 } });
    const orders = Array.from({ length: 1001 }, (_, i) => ({
      orderNumber: `B-${i}`, recipientPhone: '01012345678', codAmount: 10, contents: 'x',
    }));

    const results = await service.createShipmentsBulk(orders);

    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(axios.post.mock.calls[0][1].shipments).toHaveLength(1000);
    expect(axios.post.mock.calls[1][1].shipments).toHaveLength(1);
    expect(results.every((r) => r.success)).toBe(true);
    expect(results[1000].trackingNumber).toBe('WY-B-1000');
  });

  test('tenant sector keyword is a fallback, not an override of the customer address', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p', settings: { sectorKeyword: 'مدينة نصر' } });
    const sectors = [
      { id: 11, name: 'مدينة نصر', key_words: '', gov_name: 'القاهرة' },
      { id: 22, name: 'الهرم', key_words: 'فيصل', gov_name: 'الجيزة' },
    ];
    expect(service.resolveSectorFromList({ governorate: 'الجيزة', address: 'شارع فيصل' }, sectors)).toEqual({ sector_id: 22 });
    expect(service.resolveSectorFromList({ address: 'عنوان غير معروف' }, sectors)).toEqual({ sector_id: 11 });
  });

  test('COD shipments are never flagged paid_online, even with the tenant toggle on', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const cod = service.buildShipmentPayload({ recipientPhone: '01012345678', codAmount: 300 }, { sector_id: 1 }, { paidOnline: true });
    expect(cod).toMatchObject({ price: 300, paid_online: '0' });
    const prepaid = service.buildShipmentPayload({ recipientPhone: '01012345678', codAmount: 0 }, { sector_id: 1 }, { paidOnline: true });
    expect(prepaid).toMatchObject({ price: 0, paid_online: '1' });
  });

  test('HTTP 429 surfaces a clear rate-limit error', async () => {
    axios.post.mockResolvedValue({ status: 429, data: 'Too Many Requests' });
    const service = new MegaService({ apiName: 'u', apiPassword: 'p', settings: { sectorId: 55 } });
    await expect(
      service.createShipment({ orderNumber: 'ORD-429', recipientPhone: '01012345678', contents: 'x' }),
    ).rejects.toThrow(/50 طلب/);
  });

  const PREVIEW_SECTORS = [
    { id: 11, name: 'مدينة نصر', key_words: '', gov_name: 'القاهرة' },
    { id: 22, name: 'الهرم', key_words: 'فيصل', gov_name: 'الجيزة' },
  ];
  const mockPreviewApi = () =>
    axios.post.mockImplementation((url) => {
      if (url.includes('getAllSectors')) return Promise.resolve({ status: 200, data: PREVIEW_SECTORS });
      if (url.includes('getDeliveryCost')) {
        return Promise.resolve({ status: 200, data: { sector_id: 22, costing_delivery: '65', costing_replace: '30' } });
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });

  test('previewShipment reports the matched sector, its source and a cached delivery cost', async () => {
    mockPreviewApi();
    const service = new MegaService({ apiName: 'preview-a', apiPassword: 'p' });

    const preview = await service.previewShipment({ governorate: 'الجيزة', address: 'شارع فيصل' });
    await service.previewShipment({ governorate: 'الجيزة', address: 'شارع فيصل' });

    expect(preview).toMatchObject({
      sectorId: 22,
      sectorName: 'الهرم',
      governorate: 'الجيزة',
      source: 'address',
      deliveryCost: { delivery: 65, replace: 30 },
      error: null,
    });
    expect(axios.post.mock.calls.filter(([url]) => url.includes('getDeliveryCost'))).toHaveLength(1);
  });

  test('previewShipment flags the tenant fallback sector and returns resolution errors instead of throwing', async () => {
    mockPreviewApi();
    const fallback = new MegaService({ apiName: 'preview-b', apiPassword: 'p', settings: { sectorKeyword: 'مدينة نصر' } });
    expect(await fallback.previewShipment({ address: 'عنوان غير معروف' })).toMatchObject({ sectorId: 11, source: 'default' });

    const unresolved = new MegaService({ apiName: 'preview-c', apiPassword: 'p' });
    const result = await unresolved.previewShipment({ address: 'عنوان غير معروف' });
    expect(result.sectorId).toBeNull();
    expect(result.error).toMatch(/لا يحدد المنطقة/);
  });

  test('getDeliveryCost normalizes the single-object response returned by the live API', async () => {
    axios.post.mockResolvedValue({
      status: 200,
      data: { sector_name: 'مدينة نصر', costing_delivery: 75, costing_replace: 75, sector_id: 33260 },
    });
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const result = await service.getDeliveryCost(33260);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ sector_id: 33260, costing_delivery: 75 });
    expect(axios.post.mock.calls[0][0]).toContain('action=getDeliveryCost');
    expect(axios.post.mock.calls[0][1]).toMatchObject({ sector_id: 33260 });
  });

  test('findMatchingSector matches by governorate, keywords and explicit keyword', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const sectors = [
      { id: 11, name: 'مدينة نصر', key_words: 'مدينة نصر,عباس العقاد', gov_name: 'القاهرة' },
      { id: 22, name: 'الهرم', key_words: 'الهرم,فيصل', gov_name: 'الجيزة' },
    ];
    expect(service.findMatchingSector(sectors, 'القاهرة شارع عباس العقاد', '')?.id).toBe(11);
    expect(service.findMatchingSector(sectors, 'الجيزة فيصل', '')?.id).toBe(22);
    expect(service.findMatchingSector(sectors, 'عنوان غير معروف', 'الهرم')?.id).toBe(22);
    expect(service.findMatchingSector(sectors, 'عنوان غير معروف', '')).toBeNull();
  });

  test('findMatchingSector prefers the area name over the governorate', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const sectors = [
      { id: 33224, name: '15 مايو', key_words: '', gov_name: 'القاهرة' },
      { id: 33260, name: 'مدينة نصر', key_words: '', gov_name: 'القاهرة' },
      { id: 33241, name: 'القاهرة الجديدة', key_words: '', gov_name: 'القاهرة' },
      { id: 33286, name: 'الجمرك', key_words: '', gov_name: 'الإسكندرية' },
      { id: 44363, name: 'الإسكندرية', key_words: '', gov_name: 'الإسكندرية' },
      { id: 33303, name: 'بنها', key_words: '', gov_name: 'القليوبية' },
      { id: 44731, name: 'قليوب', key_words: '', gov_name: 'القليوبية' },
    ];
    expect(service.findMatchingSector(sectors, 'القاهرة مدينة نصر - عنوان اختبار', '')?.id).toBe(33260);
    expect(service.findMatchingSector(sectors, 'القاهرة القاهرة الجديدة - عنوان اختبار', '')?.id).toBe(33241);
    expect(service.findMatchingSector(sectors, 'الإسكندرية الجمرك - عنوان اختبار', '')?.id).toBe(33286);
    expect(service.findMatchingSector(sectors, 'القليوبية بنها - عنوان اختبار', '')?.id).toBe(33303);
    // Governorate alone never picks an arbitrary area of it...
    expect(service.findMatchingSector(sectors, 'القاهرة', '')).toBeNull();
    // ...but a sector that is the governorate itself is a valid match.
    expect(service.findMatchingSector(sectors, 'الإسكندرية', '')?.id).toBe(44363);
  });

  test('a landmark-only Cairo address is refused instead of being sent to "15 مايو"', () => {
    const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
    const sectors = [
      { id: 33224, name: '15 مايو', key_words: '', gov_name: 'القاهرة' },
      { id: 33260, name: 'مدينة نصر', key_words: '', gov_name: 'القاهرة' },
      { id: 33241, name: 'القاهرة الجديدة', key_words: '', gov_name: 'القاهرة' },
    ];
    // Real order seen in production: governorate + city "Cairo" + landmarks only.
    const order = { governorate: 'القاهرة', city: 'Cairo', address: 'العشرين كشري رسلان بعد أسواق العبد' };
    expect(() => service.resolveSectorFromList(order, sectors)).toThrow(/لا يحدد المنطقة/);
  });

  describe('area picked from the Mega list', () => {
    const SWAN = 'cmleybpf70028juo2wwpmp8rt';
    const sectors = [
      { id: 1, name: 'مدينة نصر', key_words: '', gov_name: 'القاهرة' },
      { id: 2, name: 'التجمع', key_words: '', gov_name: 'القاهرة' },
      { id: 3, name: 'عزبة النخلعزبة النخل', key_words: '', gov_name: 'القاهرة' },
      { id: 4, name: 'اسوان', key_words: '', gov_name: 'أسوان' },
      { id: 5, name: 'كوم امبو', key_words: '', gov_name: 'أسوان' },
      { id: 6, name: 'دار السلام', key_words: '', gov_name: 'القاهرة' },
      { id: 7, name: 'دار السلام', key_words: '', gov_name: 'سوهاج' },
    ];
    const resolve = (companyId, governorate, city, address) =>
      new MegaService({ apiName: 'u', apiPassword: 'p' }, companyId)
        .resolveSectorFromList({ governorate, city, address }, sectors).sector_id;

    test('Swan: the picked area beats a landmark in the address', () => {
      expect(resolve(SWAN, 'القاهرة', 'التجمع', 'بجوار مدينة نصر')).toBe(2);
      expect(resolve(SWAN, 'القاهرة', 'عزبة النخل', 'بجوار مدينة نصر')).toBe(3);
      expect(resolve(SWAN, 'سوهاج', 'دار السلام', 'شارع 9')).toBe(7);
    });

    test('Swan: a governorate-level pick never leaves its governorate', () => {
      expect(resolve(SWAN, 'أسوان', 'اسوان', 'بجوار مدينة نصر')).toBe(4);
      // City = governorate is also the default of an order without a city.
      expect(resolve(SWAN, 'أسوان', 'أسوان', 'كوم امبو شارع 9')).toBe(5);
    });

    test('other companies keep the address match', () => {
      expect(resolve('comp-1', 'القاهرة', 'التجمع', 'بجوار مدينة نصر')).toBe(1);
      expect(resolve('comp-1', 'أسوان', 'اسوان', 'بجوار مدينة نصر')).toBe(1);
    });
  });

  test('testConnection rejects invalid credentials and 200-null responses', async () => {
    const service = new MegaService({ apiName: 'bad', apiPassword: 'bad' });

    axios.post.mockResolvedValueOnce({ status: 401, data: 'User Not Found' });
    await expect(service.testConnection()).rejects.toThrow(/رفض خادم ميجا/);

    axios.post.mockResolvedValueOnce({ status: 200, data: null });
    await expect(service.testConnection()).rejects.toThrow(/رفض خادم ميجا/);

    axios.post.mockResolvedValueOnce({ status: 200, data: [] });
    await expect(service.testConnection()).rejects.toThrow(/رفض خادم ميجا/);

    axios.post.mockResolvedValueOnce({ status: 200, data: [{ id: 1 }, { id: 2 }] });
    const result = await service.testConnection();
    expect(result).toMatchObject({
      success: true,
      status: 'CONNECTED',
      httpStatus: 200,
      data: { sectorsCount: 2 },
    });
  });

  describe('exchange orders', () => {
    const baseOrder = {
      id: 'order-ex-1',
      orderNumber: 'ORD-EX-1',
      total: 250,
      paymentStatus: 'PENDING',
      customerName: 'أحمد محمد',
      customerPhone: '01012345678',
      shippingAddress: 'شارع عباس العقاد - مدينة نصر',
      governorate: 'القاهرة',
      notes: '',
    };

    test('formats an exchange order with isExchange, exchange notice and original order reference', () => {
      const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
      const formatted = service.formatOrderForMega(
        {
          ...baseOrder,
          requestType: 'exchange',
          metadata: JSON.stringify({ originalOrderNumber: 'ORD-50' }),
        },
        {},
        [],
      );

      expect(formatted.isExchange).toBe(true);
      expect(formatted.notes).toBe(
        'استبدال: سلّم الجديد واستلم القطعة القديمة من العميل (طلب #ORD-50) - المعاينة في وجود المندوب',
      );

      const withNote = service.formatOrderForMega(
        { ...baseOrder, requestType: 'exchange', notes: 'اتصل قبل التوصيل', metadata: { originalOrderNumber: 'ORD-50' } },
        {},
        [],
      );
      expect(withNote.notes).toBe(
        'استبدال: سلّم الجديد واستلم القطعة القديمة من العميل (طلب #ORD-50) - المعاينة في وجود المندوب - اتصل قبل التوصيل',
      );
    });

    test('omits the original order parenthesis when the original number is unknown', () => {
      const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
      const formatted = service.formatOrderForMega(
        { ...baseOrder, metadata: { originalOrderId: 'orig-1' } },
        {},
        [],
      );
      expect(formatted.isExchange).toBe(true);
      expect(formatted.notes).toBe(
        'استبدال: سلّم الجديد واستلم القطعة القديمة من العميل - المعاينة في وجود المندوب',
      );
    });

    test('keeps non-exchange (delivery and return) notes byte-identical', () => {
      const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
      const plain = service.formatOrderForMega({ ...baseOrder }, {}, []);
      expect(plain.isExchange).toBe(false);
      expect(plain.notes).toBe('المعاينة في وجود المندوب ولا يوجد استرجاع إلا في حالة عيوب الصناعة');

      const withNote = service.formatOrderForMega({ ...baseOrder, notes: 'ملاحظة' }, {}, []);
      expect(withNote.notes).toBe(
        'المعاينة في وجود المندوب ولا يوجد استرجاع إلا في حالة عيوب الصناعة - ملاحظة',
      );

      const returnOrder = service.formatOrderForMega(
        {
          ...baseOrder,
          requestType: 'return',
          isExchange: true,
          metadata: { originalOrderId: 'orig-1', originalOrderNumber: 'ORD-50' },
        },
        {},
        [],
      );
      expect(returnOrder.isExchange).toBe(false);
      expect(returnOrder.notes).toBe('المعاينة في وجود المندوب ولا يوجد استرجاع إلا في حالة عيوب الصناعة');
    });

    test('buildShipmentPayload sends service_type 2 for exchanges and keeps the settings value otherwise', () => {
      const service = new MegaService({ apiName: 'u', apiPassword: 'p' });
      const payloadBase = { recipientPhone: '01012345678', codAmount: 100, contents: 'x' };

      expect(service.buildShipmentPayload({ ...payloadBase, isExchange: true }, { sector_id: 1 }, { serviceType: 1 }).service_type).toBe(2);
      expect(service.buildShipmentPayload({ ...payloadBase, isExchange: true }, { sector_id: 1 }, {}).service_type).toBe(2);
      expect(service.buildShipmentPayload({ ...payloadBase, isExchange: false }, { sector_id: 1 }, { serviceType: 1 }).service_type).toBe(1);
      expect(service.buildShipmentPayload({ ...payloadBase }, { sector_id: 1 }, { serviceType: 3 }).service_type).toBe(3);
      expect(service.buildShipmentPayload({ ...payloadBase }, { sector_id: 1 }, {}).service_type).toBe(1);
    });
  });
});
