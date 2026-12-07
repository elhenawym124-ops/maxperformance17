jest.mock('../../../services/radiologyAiDraftService', () => ({
  resolveAiKey: jest.fn(),
  callChatCompletion: jest.fn(),
}));

const { resolveAiKey, callChatCompletion } = require('../../../services/radiologyAiDraftService');
const {
  resolveTurboLocation,
  resolveAndApplyTurboLocation,
  isGenericOrEmptyLocation,
} = require('../../../services/turbo/turboAiAreaResolver');

function createMockTurboService({ areasByGov = {}, searchMatches = [] } = {}) {
  const governments = [
    { id: '1', name: 'القاهرة' },
    { id: '2', name: 'الجيزة' },
    { id: '4', name: 'الدقهلية' },
    { id: '28', name: 'أطراف القاهرة والجيزة' },
  ];
  return {
    getGovernments: jest.fn().mockResolvedValue({ success: true, governments }),
    getAreas: jest.fn().mockImplementation(async (govId) => ({
      success: true,
      areas: areasByGov[String(govId)] || [],
    })),
    searchAreaByText: jest.fn().mockResolvedValue({ success: true, matches: searchMatches }),
  };
}

function createMockPrisma() {
  return {
    storefrontSettings: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
    order: {
      update: jest.fn().mockResolvedValue({}),
    },
    guestOrder: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

describe('turboAiAreaResolver', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('skips AI call when order address directly matches Turbo area map', async () => {
    const turboService = createMockTurboService({
      areasByGov: {
        '2': [{ id: '201', name: 'جزيرة الدهب' }, { id: '202', name: 'العمرانية' }],
      },
    });
    const prisma = createMockPrisma();

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'الجيزة', city: 'Giza' },
      orderData: {
        governorate: 'الجيزة',
        city: 'Giza',
        shippingAddress: 'جزيرة الدهب شارع 5 - جيزة',
      },
    });

    expect(result.resolved).toBe(true);
    expect(result.source).toBe('direct_map');
    expect(result.governorate).toBe('الجيزة');
    expect(result.area).toBe('جزيرة الدهب');
    expect(callChatCompletion).not.toHaveBeenCalled();
  });

  test('uses AI to guess Turbo area for English address, verifies against Turbo map, and persists result', async () => {
    const turboService = createMockTurboService({
      areasByGov: {
        '2': [{ id: '201', name: 'جزيرة الدهب' }, { id: '202', name: 'العمرانية' }],
        '28': [{ id: '281', name: 'حدائق الاهرام' }],
        '1': [{ id: '101', name: 'مدينة نصر' }],
      },
    });
    const prisma = createMockPrisma();

    resolveAiKey.mockResolvedValue({
      provider: 'GOOGLE',
      apiKey: 'db-key',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    });
    callChatCompletion.mockResolvedValue(
      JSON.stringify({
        area: 'العمرانية',
        governorate: 'الجيزة',
        confidence: 0.9,
        reason: 'شارع وهبة الريفي يقع في العمرانية بالجيزة',
      })
    );

    const order = { id: 'ord_1', orderNumber: 'ORD-200042-281', governorate: 'الجيزة', city: 'Giza', metadata: '{}' };
    const orderData = {
      governorate: 'الجيزة',
      city: 'Giza',
      shippingAddress: 'Wahba Al Refiy Street 17L, Giza',
    };

    const result = await resolveAndApplyTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order,
      orderData,
    });

    expect(result.resolved).toBe(true);
    expect(result.source).toBe('ai_turbo_map');
    expect(result.area).toBe('العمرانية');
    expect(result.governorate).toBe('الجيزة');
    expect(orderData.area).toBe('العمرانية');
    expect(orderData.verifiedTurboArea).toBe('العمرانية');
    expect(prisma.order.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ord_1' },
        data: expect.objectContaining({ city: 'العمرانية' }),
      })
    );
  });

  test('auto-corrects governorate when AI guesses an area that belongs to أطراف القاهرة والجيزة', async () => {
    const turboService = createMockTurboService({
      areasByGov: {
        '2': [{ id: '202', name: 'العمرانية' }],
        '28': [{ id: '281', name: 'حدائق الاهرام' }],
        '1': [{ id: '101', name: 'مدينة نصر' }],
      },
    });
    const prisma = createMockPrisma();

    resolveAiKey.mockResolvedValue({
      provider: 'GOOGLE',
      apiKey: 'db-key',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    });
    // AI returned area='حدائق الاهرام' with governorate='الجيزة' — code must auto-correct governorate to 'أطراف القاهرة والجيزة'
    callChatCompletion.mockResolvedValue(
      JSON.stringify({
        area: 'حدائق الاهرام',
        governorate: 'الجيزة',
        confidence: 0.88,
        reason: 'بوابة خفرع تتبع حدائق الأهرام',
      })
    );

    const orderData = {
      governorate: 'الجيزة',
      city: 'Giza',
      shippingAddress: 'بوابة خفرع عمارة 12',
    };

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'الجيزة', city: 'Giza' },
      orderData,
    });

    expect(result.resolved).toBe(true);
    expect(result.area).toBe('حدائق الاهرام');
    expect(result.governorate).toBe('أطراف القاهرة والجيزة');
  });

  test('rejects AI guess when guessed area does not exist in Turbo map', async () => {
    const turboService = createMockTurboService({
      areasByGov: {
        '2': [{ id: '202', name: 'العمرانية' }],
        '28': [{ id: '281', name: 'حدائق الاهرام' }],
        '1': [{ id: '101', name: 'مدينة نصر' }],
      },
    });
    const prisma = createMockPrisma();

    resolveAiKey.mockResolvedValue({
      provider: 'GOOGLE',
      apiKey: 'db-key',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    });
    callChatCompletion.mockResolvedValue(
      JSON.stringify({
        area: 'منطقة وهمية غير موجودة',
        governorate: 'الجيزة',
        confidence: 0.9,
        reason: 'تخمين',
      })
    );

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'الجيزة', city: 'Giza' },
      orderData: { governorate: 'الجيزة', city: 'Giza', shippingAddress: 'الثالث' },
    });

    expect(result.resolved).toBe(false);
    expect(result.reason).toBe('AI_AREA_NOT_IN_TURBO_MAP');
  });

  test('isGenericOrEmptyLocation flags governorate-only values', () => {
    expect(isGenericOrEmptyLocation('Giza')).toBe(true);
    expect(isGenericOrEmptyLocation('الجيزة')).toBe(true);
    expect(isGenericOrEmptyLocation('')).toBe(true);
    expect(isGenericOrEmptyLocation('العمرانية')).toBe(false);
  });

  test('skips AI cleanly when standalone service toggle is disabled on ShippingCompany', async () => {
    const turboService = createMockTurboService({
      areasByGov: { '2': [{ id: '202', name: 'العمرانية' }] },
    });
    const prisma = createMockPrisma();
    prisma.shippingCompany = {
      findFirst: jest.fn().mockResolvedValue({
        settings: JSON.stringify({ aiAreaResolverEnabled: false }),
      }),
    };

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'الجيزة', city: 'Giza' },
      orderData: { governorate: 'الجيزة', city: 'Giza', shippingAddress: 'Wahba Al Refiy Street 17L, Giza' },
    });

    expect(result.skipped).toBe(true);
    expect(result.resolved).toBe(false);
    expect(result.reason).toBe('AI_DISABLED');
    expect(callChatCompletion).not.toHaveBeenCalled();
  });

  test('skips AI cleanly when standalone service toggle is disabled on Company.settings', async () => {
    const turboService = createMockTurboService({
      areasByGov: { '2': [{ id: '202', name: 'العمرانية' }] },
    });
    const prisma = createMockPrisma();
    prisma.company = {
      findUnique: jest.fn().mockResolvedValue({
        settings: JSON.stringify({ turboAiAreaResolverEnabled: false }),
      }),
    };

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'الجيزة', city: 'Giza' },
      orderData: { governorate: 'الجيزة', city: 'Giza', shippingAddress: 'Wahba Al Refiy Street 17L, Giza' },
    });

    expect(result.skipped).toBe(true);
    expect(result.resolved).toBe(false);
    expect(result.reason).toBe('AI_DISABLED');
    expect(callChatCompletion).not.toHaveBeenCalled();
  });

  test('falls back to secondary active AI key when primary key fails with HTTP 402', async () => {
    const turboService = createMockTurboService({
      areasByGov: {
        '2': [{ id: '201', name: 'كفر عبده' }],
      },
    });
    const prisma = createMockPrisma();
    prisma.aiKey = {
      findMany: jest.fn().mockResolvedValue([
        { provider: 'DEEPSEEK', apiKey: 'key-1', priority: 1 },
        { provider: 'GOOGLE', apiKey: 'key-2', priority: 2 },
      ]),
    };

    resolveAiKey.mockResolvedValue({
      provider: 'DEEPSEEK',
      apiKey: 'key-1',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
    });
    callChatCompletion
      .mockRejectedValueOnce(new Error('AI HTTP 402'))
      .mockResolvedValueOnce(
        JSON.stringify({
          area: 'كفر عبده',
          governorate: 'الجيزة',
          confidence: 0.9,
          reason: 'Fallback to Google succeeded',
        })
      );

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'الجيزة', city: 'Giza' },
      orderData: { governorate: 'الجيزة', city: 'Giza', shippingAddress: '5 شارع نبيل شاكر - حي غير مكتوب' },
    });

    expect(callChatCompletion).toHaveBeenCalledTimes(2);
    expect(result.resolved).toBe(true);
    expect(result.area).toBe('كفر عبده');
  });

  test('logs activity event with AI actor and before/after values when area or governorate is updated', async () => {
    const { resolveAndApplyTurboLocation } = require('../../../services/turbo/turboAiAreaResolver');
    const turboService = createMockTurboService({
      governments: [{ id: '3', name: 'الإسكندرية' }],
      areasByGov: { '3': [{ id: '301', name: 'كفر عبده' }] },
    });
    const prisma = createMockPrisma();
    prisma.order = { update: jest.fn().mockResolvedValue({}) };
    prisma.activityLog = { create: jest.fn().mockResolvedValue({ id: 'log_1' }) };

    callChatCompletion.mockResolvedValueOnce(
      JSON.stringify({
        area: 'كفر عبده',
        governorate: 'الإسكندرية',
        confidence: 0.95,
        reason: 'Matched Kafr Abdo in Alexandria',
      })
    );

    const order = {
      id: 'ord_1',
      orderNumber: 'ORD-1001',
      governorate: 'الإسكندرية',
      city: 'Alexandria',
      metadata: '{}',
    };
    const orderData = {
      governorate: 'الإسكندرية',
      city: 'Alexandria',
      shippingAddress: '5 شارع نبيل شاكر - حي غير مكتوب',
    };

    const result = await resolveAndApplyTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order,
      orderData,
    });

    expect(result.resolved).toBe(true);
    expect(prisma.order.update).toHaveBeenCalledTimes(1);
    expect(prisma.activityLog.create).toHaveBeenCalledTimes(1);
    const logData = prisma.activityLog.create.mock.calls[0][0].data;
    expect(logData.action).toBe('order.updated');
    expect(logData.targetType).toBe('order');
    expect(logData.targetId).toBe('ord_1');
    const logMeta = JSON.parse(logData.metadata);
    expect(logMeta.actorToken).toBe('AI');
    expect(logMeta.userName).toBe('الذكاء الاصطناعي (Turbo Area Resolver)');
    expect(logMeta.before).toEqual({ governorate: 'الإسكندرية', city: 'Alexandria' });
    expect(logMeta.after).toEqual({ governorate: 'الإسكندرية', city: 'كفر عبده' });
  });

  test('resolveTurboLocationOnOrderCreate skips when on-create toggle is disabled (default)', async () => {
    const { resolveTurboLocationOnOrderCreate } = require('../../../services/turbo/turboAiAreaResolver');
    const prisma = createMockPrisma();
    const res = await resolveTurboLocationOnOrderCreate({
      prisma,
      companyId: 'comp_1',
      order: { id: 'ord_2', governorate: 'الإسكندرية', city: 'Alexandria', shippingAddress: '5 شارع نبيل شاكر' },
    });
    expect(res.skipped).toBe(true);
    expect(res.reason).toBe('AI_ON_CREATE_DISABLED');
  });

  test('does not match street-like candidate (ميدان الجيزة) against generic governorate bare name (جيزة)', () => {
    const matched = matchAreaInList(
      [{ id: '1', name: 'الجيزة' }, { id: '2', name: 'الدقي' }],
      'ميدان الجيزة',
      'ميدان الجيزة',
      'الجيزة'
    );
    expect(matched).toBeNull();
  });

  test('prioritizes governorate explicitly mentioned in address text (القليوبية over سوهاج)', async () => {
    const turboService = createMockTurboService({
      governments: [
        { id: '10', name: 'القليوبية' },
        { id: '20', name: 'سوهاج' },
      ],
      areasByGov: {
        '10': [{ id: '101', name: 'قليوب' }],
        '20': [{ id: '201', name: 'السلمانى' }],
      },
    });
    const prisma = createMockPrisma();
    callChatCompletion.mockResolvedValueOnce(
      JSON.stringify({
        area: 'قليوب',
        governorate: 'القليوبية',
        confidence: 0.9,
        reason: 'Explicitly mentions القليوبية in address',
      })
    );

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'القليوبية', city: 'Qalyubia' },
      orderData: {
        governorate: 'القليوبية',
        city: 'Qalyubia',
        shippingAddress: 'القليوبيه قرية السلمانيه مسجد التوحيد',
      },
    });

    expect(result.resolved).toBe(true);
    expect(result.governorate).toBe('القليوبية');
    expect(result.area).toBe('قليوب');
  });

  test('blocks cross-governorate misrouting to سوهاج even if searchAreaByText returns السلمانى', async () => {
    const turboService = createMockTurboService({
      governments: [
        { id: '10', name: 'القليوبية' },
        { id: '20', name: 'سوهاج' },
      ],
      areasByGov: {
        '10': [{ id: '101', name: 'قليوب' }],
        '20': [{ id: '201', name: 'السلمانى' }],
      },
      searchAreaByText: jest.fn().mockResolvedValue({
        matches: [{ governorate: 'سوهاج', governorateId: '20', area: 'السلمانى', areaId: '201', confidence: 0.9 }],
      }),
    });
    const prisma = createMockPrisma();
    callChatCompletion.mockResolvedValueOnce(
      JSON.stringify({
        area: 'السلمانى',
        governorate: 'القليوبية',
        confidence: 0.85,
        reason: 'القرية المذكورة تقع ضمن محافظة القليوبية',
      })
    );

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'القليوبية', city: 'Qalyubia' },
      orderData: {
        governorate: 'القليوبية',
        city: 'Qalyubia',
        shippingAddress: 'القليوبيه قرية السلمانيه مسجد التوحيد',
      },
    });

    expect(result.resolved).toBe(false);
    expect(result.reason).toBe('AI_AREA_NOT_IN_TURBO_MAP');
  });

  // Real incident (order cmwxzht1r0a9rjuuste6ve3ui on swan): a storefront order for
  // "مشروع 390 فدان، 6th of October" was classed as بورسعيد because Turbo also has an area
  // literally named "6 اكتوبر" there, so the country-wide fallback swept the shipment
  // out of أطراف القاهرة والجيزة. The inferred governorate must never be crossed silently.
  function createOctoberIncidentTurboService(searchMatches) {
    const governments = [
      { id: '1', name: 'القاهرة' },
      { id: '2', name: 'الجيزة' },
      { id: '21', name: 'بورسعيد' },
      { id: '28', name: 'أطراف القاهرة والجيزة' },
    ];
    const areasByGov = {
      '1': [{ id: '101', name: 'مدينة نصر' }],
      '2': [{ id: '202', name: 'العمرانية' }],
      '21': [{ id: '2101', name: '6 اكتوبر' }, { id: '2102', name: 'الزهور' }],
      '28': [{ id: '2801', name: '6 أكتوبر الحي المتميز' }],
    };
    return {
      getGovernments: jest.fn().mockResolvedValue({ success: true, governments }),
      getAreas: jest.fn().mockImplementation(async (govId) => ({ success: true, areas: areasByGov[String(govId)] || [] })),
      searchAreaByText: jest.fn().mockResolvedValue({ success: true, matches: searchMatches }),
    };
  }

  function octoberOrderArgs(turboService) {
    return {
      prisma: createMockPrisma(),
      turboService,
      companyId: 'comp_1',
      order: { governorate: '6th of October', city: '6th of October' },
      orderData: {
        governorate: '6th of October',
        city: '6th of October',
        shippingAddress: JSON.stringify({
          governorate: '6th of October',
          city: '6th of October',
          street: 'مشروع 390 فدان عماره 544 شقه 6',
        }),
      },
    };
  }

  function mockGoogleAiKey() {
    resolveAiKey.mockResolvedValue({
      provider: 'GOOGLE',
      apiKey: 'db-key',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    });
  }

  test('never lets the country-wide area sweep relocate a 6th of October order to بورسعيد', async () => {
    const turboService = createOctoberIncidentTurboService([
      { governorate: 'بورسعيد', governorateId: '21', area: 'الزهور', areaId: '2102', confidence: 1 },
    ]);
    mockGoogleAiKey();
    // AI keeps the right governorate but names an area that only exists in بورسعيد's map,
    // so every candidate-governorate check misses and only the country-wide sweep is left.
    callChatCompletion.mockResolvedValue(
      JSON.stringify({
        area: 'الزهور',
        governorate: 'أطراف القاهرة والجيزة',
        confidence: 0.9,
        reason: 'المنطقة المذكورة تتطابق مع منطقة 6 أكتوبر في قائمة تربو.',
      })
    );

    const result = await resolveTurboLocation(octoberOrderArgs(turboService));

    expect(result.governorate).not.toBe('بورسعيد');
    expect(result.resolved).toBe(false);
    expect(result.reason).toBe('AI_AREA_NOT_IN_TURBO_MAP');
  });

  test('rejects an AI governorate that contradicts the governorate inferred from the address fields', async () => {
    const turboService = createOctoberIncidentTurboService([
      { governorate: 'بورسعيد', governorateId: '21', area: 'الزهور', areaId: '2102', confidence: 1 },
    ]);
    mockGoogleAiKey();
    callChatCompletion.mockResolvedValue(
      JSON.stringify({
        area: 'الزهور',
        governorate: 'بورسعيد',
        confidence: 0.9,
        reason: 'الزهور منطقة معروفة في بورسعيد',
      })
    );

    const result = await resolveTurboLocation(octoberOrderArgs(turboService));

    expect(result.governorate).not.toBe('بورسعيد');
    expect(result.resolved).toBe(false);
    expect(result.reason).toBe('AI_AREA_NOT_IN_TURBO_MAP');
  });

  test('passes customer GPS location hint into AI prompt when coordinates/label exist on order metadata', async () => {
    const turboService = createMockTurboService({
      governments: [{ id: '3', name: 'الإسكندرية' }],
      areasByGov: { '3': [{ id: '301', name: 'كفر عبده' }] },
    });
    const prisma = createMockPrisma();
    callChatCompletion.mockResolvedValueOnce(
      JSON.stringify({
        area: 'كفر عبده',
        governorate: 'الإسكندرية',
        confidence: 0.92,
        reason: 'Resolved using GPS hint',
      })
    );

    const result = await resolveTurboLocation({
      prisma,
      turboService,
      companyId: 'comp_1',
      order: {
        governorate: 'الإسكندرية',
        city: 'Alexandria',
        metadata: JSON.stringify({
          customerLocation: { lat: 31.225, lng: 29.955, label: 'كفر عبده، الإسكندرية' },
        }),
      },
      orderData: {
        governorate: 'الإسكندرية',
        city: 'Alexandria',
        shippingAddress: 'شارع رقم 5',
      },
    });

    expect(result.resolved).toBe(true);
    expect(result.area).toBe('كفر عبده');
    const promptArg = callChatCompletion.mock.calls[0][0].user;
    expect(promptArg).toContain('كفر عبده، الإسكندرية');
  });
});
