jest.mock('../../../services/radiologyAiDraftService', () => ({
  resolveAiKey: jest.fn(),
  callChatCompletion: jest.fn(),
}));

const { resolveAiKey, callChatCompletion } = require('../../../services/radiologyAiDraftService');
const {
  inferGovernorateFromText,
  getTurboGovernorateName,
  findGovernmentByCity,
  normalizeArabic,
  stripStreetAndLandmarkGovPhrases,
} = require('../../../utils/turbo/governorateMapper');
const { detectGovernorateFromText } = require('../../../utils/shippingSanitizer');
const {
  resolveTurboLocation,
  matchAreaInList,
} = require('../../../services/turbo/turboAiAreaResolver');

const governments = [
  { id: '1', name: 'القاهرة' },
  { id: '2', name: 'الجيزة' },
  { id: '14', name: 'السويس' },
  { id: '28', name: 'أطراف القاهرة والجيزة' },
];

function createTurboService({ areasByGov = {}, searchMatches = [] } = {}) {
  return {
    getGovernments: jest.fn().mockResolvedValue({ success: true, governments }),
    getAreas: jest.fn().mockImplementation(async (govId) => ({
      success: true,
      areas: areasByGov[String(govId)] || [],
    })),
    searchAreaByText: jest.fn().mockResolvedValue({ success: true, matches: searchMatches }),
  };
}

function createPrisma() {
  return {
    storefrontSettings: { findUnique: jest.fn().mockResolvedValue(null) },
    order: { update: jest.fn().mockResolvedValue({}) },
    guestOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
}

describe('street-safe governorate detection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test.each([
    ['جسر السويس', 'القاهرة'],
    ['طريق السويس', null],
    ['شارع بورسعيد', null],
    ['شارع السودان', null],
    ['شارع الفيوم', null],
    ['طريق مصر إسكندرية الصحراوي', null],
    ['ميدان الإسماعيلية', null],
    ['كوبري السويس', null],
  ])('inferGovernorateFromText(%s) does not let a street hijack the governorate', (text, expected) => {
    expect(inferGovernorateFromText(text)).toBe(expected);
  });

  test.each([
    ['جسر السويس', 'القاهرة'],
    ['جسر السويس، القاهرة', 'القاهرة'],
    ['طريق السويس، السويس', 'السويس'],
    ['طريق السويس، القاهرة', 'القاهرة'],
    ['شارع بورسعيد، القاهرة', 'القاهرة'],
    ['شارع السودان، الجيزة', 'الجيزة'],
    ['شارع الفيوم، الجيزة', 'الجيزة'],
    ['طريق مصر إسكندرية الصحراوي، الجيزة', 'الجيزة'],
    ['ميدان الإسماعيلية، القاهرة', 'القاهرة'],
    ['السويس، حي فيصل', 'السويس'],
    ['بورسعيد، شارع الفيوم', 'بورسعيد'],
    ['الإسكندرية، شارع السودان', 'الإسكندرية'],
    ['القليوبية، قرية السلمانية', 'القليوبية'],
    ['شارع السويس، الجيزة', 'الجيزة'],
  ])('keeps the explicit governorate context for "%s" → %s', (text, expected) => {
    expect(inferGovernorateFromText(text)).toBe(expected);
    expect(findGovernmentByCity(text)).toBe(expected);
  });

  test.each([
    ['مدينة نصر', 'القاهرة'],
    ['6 اكتوبر', 'أطراف القاهرة والجيزة'],
    ['حدائق الاهرام', 'أطراف القاهرة والجيزة'],
    ['سوق العبور', 'أطراف القاهرة والجيزة'],
    ['سموحة', 'الإسكندرية'],
    ['المنصورة', 'الدقهلية'],
    ['طنطا', 'الغربية'],
  ])('keeps legitimate districts/cities working: %s → %s', (text, expected) => {
    expect(inferGovernorateFromText(text)).toBe(expected);
  });

  test('recognizes جسر السويس as a Cairo district even though it contains a governorate name', () => {
    expect(getTurboGovernorateName('جسر السويس')).toBe('القاهرة');
    expect(getTurboGovernorateName('', '', 'جسر السويس')).toBe('القاهرة');
    expect(findGovernmentByCity('جسر السويس', governments)).toBe('القاهرة');
  });

  test('does not return a street name as a governorate or misread it', () => {
    expect(getTurboGovernorateName('طريق السويس')).toBeNull();
    expect(getTurboGovernorateName('طريق السويس', '', 'القاهرة')).toBe('القاهرة');
    expect(getTurboGovernorateName('شارع بورسعيد')).toBeNull();
    expect(getTurboGovernorateName('', '', 'طريق السويس')).toBeNull();
    expect(findGovernmentByCity('طريق السويس', governments)).not.toBe('السويس');
  });

  test('Arabic punctuation acts as a word boundary during normalization', () => {
    expect(normalizeArabic('القليوبية، قرية السلمانية')).toContain('القليوبيه قريه السلمانيه');
    expect(stripStreetAndLandmarkGovPhrases('شارع الفيوم، الجيزة')).not.toContain('الفيوم');
  });

  test.each([
    ['شقة بالإسكندرية', 'الإسكندرية'],
    ['العنوان بالإسكندرية', 'الإسكندرية'],
    ['شقة بالقاهرة', 'القاهرة'],
    ['العين السخنة بالسويس', 'السويس'],
    ['الحي العاشر بمدينة نصر', 'القاهرة'],
    ['فبالإسكندرية', 'الإسكندرية'],
    ['وبالقاهرة', 'القاهرة'],
    ['وللقاهرة', 'القاهرة'],
    ['للقاهرة', 'القاهرة'],
    ['للجيزة', 'الجيزة'],
    ['سموحة بالإسكندرية', 'الإسكندرية'],
    ['بمدينة نصر', 'القاهرة'],
  ])('handles Arabic attached proclitics: "%s" → %s', (text, expected) => {
    expect(inferGovernorateFromText(text)).toBe(expected);
    expect(findGovernmentByCity(text)).toBe(expected);
  });

  test('proclitic matching is only at token starts and does not reopen raw substring matches', () => {
    expect(inferGovernorateFromText('فيلا بالسويسري')).toBeNull();
    expect(inferGovernorateFromText('شارع السويس')).toBeNull();
    expect(inferGovernorateFromText('طريق السويس')).toBeNull();
    expect(inferGovernorateFromText('شارع بورسعيد')).toBeNull();
    expect(inferGovernorateFromText('شارع الفيوم')).toBeNull();
  });

  test.each([
    ['بالقاهرة', 'القاهرة'],
    ['بالإسكندرية', 'الإسكندرية'],
    ['فبالإسكندرية', 'الإسكندرية'],
    ['وللقاهرة', 'القاهرة'],
    ['للجيزة', 'الجيزة'],
    ['بالسويس', 'السويس'],
    ['شقة بالإسكندرية', 'الإسكندرية'],
    ['بالقاهرة الجديدة', 'أطراف القاهرة والجيزة'],
  ])('getTurboGovernorateName handles raw governorate input "%s" → %s', (rawGov, expected) => {
    expect(getTurboGovernorateName(rawGov, '', '')).toBe(expected);
  });

  test.each([
    ['بالقاهرة', 'القاهرة'],
    ['بالقاهرة الجديدة', 'أطراف القاهرة والجيزة'],
    ['بالإسكندرية', 'الإسكندرية'],
  ])('getTurboGovernorateName infers from full address "%s" → %s', (address, expected) => {
    expect(getTurboGovernorateName('', '', address)).toBe(expected);
  });

  test.each([
    ['أوسيم، الجيزة', 'أطراف القاهرة والجيزة', 'أطراف القاهرة والجيزة'],
    ['الشروق، القاهرة', 'أطراف القاهرة والجيزة', 'أطراف القاهرة والجيزة'],
    ['الرحاب، القاهرة', 'أطراف القاهرة والجيزة', 'أطراف القاهرة والجيزة'],
    ['مدينتي، القاهرة', 'أطراف القاهرة والجيزة', 'أطراف القاهرة والجيزة'],
    ['الصف، الجيزة', 'أطراف القاهرة والجيزة', 'أطراف القاهرة والجيزة'],
  ])('district/compound zone beats generic governorate token for "%s"', (text, expectedInfer, expectedGetTurbo) => {
    expect(inferGovernorateFromText(text)).toBe(expectedInfer);
    expect(findGovernmentByCity(text, governments)).toBe(expectedInfer);
    expect(getTurboGovernorateName('', '', text)).toBe(expectedGetTurbo);
  });

  test('getTurboGovernorateName stays consistent with compound zones when raw governorate is Cairo/Giza', () => {
    expect(getTurboGovernorateName('الجيزة', '', 'أوسيم، الجيزة')).toBe('أطراف القاهرة والجيزة');
    expect(getTurboGovernorateName('الجيزة', '', 'الصف، الجيزة')).toBe('أطراف القاهرة والجيزة');
    expect(getTurboGovernorateName('القاهرة', '', 'الشروق، القاهرة')).toBe('أطراف القاهرة والجيزة');
    expect(getTurboGovernorateName('القاهرة', '', 'الرحاب، القاهرة')).toBe('أطراف القاهرة والجيزة');
    expect(getTurboGovernorateName('القاهرة', '', 'مدينتي')).toBe('أطراف القاهرة والجيزة');
    // Explicit non-Cairo/Giza governorate precedence is preserved
    expect(getTurboGovernorateName('', '', 'السويس، حي فيصل')).toBe('السويس');
    expect(inferGovernorateFromText('السويس، حي فيصل')).toBe('السويس');
    expect(findGovernmentByCity('السويس، حي فيصل', governments)).toBe('السويس');
  });

  test.each([
    ['جسر السويس', 'القاهرة'],
    ['طريق السويس', null],
    ['شارع بورسعيد', null],
    ['شارع الفيوم', null],
    ['ميدان الإسماعيلية', null],
    ['طريق مصر اسكندرية الصحراوي', null],
    ['غربيه قطور شارع الفرن الالي', 'الغربية'],
    ['الاصلاح - البلينا - سوهاج', 'سوهاج'],
    ['٢٥ متفرع من ١٦ الفلكي', 'الإسكندرية'],
    ['السويس', 'السويس'],
    ['القاهرة، شارع الفيوم', 'القاهرة'],
    ['شقة بالإسكندرية', 'الإسكندرية'],
    ['العنوان بالإسكندرية', 'الإسكندرية'],
    ['شقة بالقاهرة', 'القاهرة'],
    ['العين السخنة بالسويس', 'السويس'],
    ['سموحة بالإسكندرية', 'الإسكندرية'],
  ])('shippingSanitizer.detectGovernorateFromText(%s) → %s', (text, expected) => {
    expect(detectGovernorateFromText(text)).toBe(expected);
  });
});

describe('turboAiAreaResolver street-safe resolution', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resolveAiKey.mockResolvedValue({
      provider: 'GOOGLE',
      apiKey: 'test-key',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    });
  });

  test('resolves جسر السويس with Cairo selected instead of locking to Suez', async () => {
    const turboService = createTurboService({
      areasByGov: {
        '1': [{ id: '101', name: 'مدينة نصر' }],
        '14': [{ id: '1401', name: 'الأربعين' }],
      },
    });
    callChatCompletion.mockResolvedValue(JSON.stringify({
      area: 'مدينة نصر',
      governorate: 'القاهرة',
      confidence: 0.9,
      reason: 'جسر السويس يقع في القاهرة',
    }));

    const result = await resolveTurboLocation({
      prisma: createPrisma(),
      turboService,
      companyId: 'comp_1',
      order: { governorate: 'القاهرة', city: 'القاهرة' },
      orderData: { governorate: 'القاهرة', city: 'القاهرة', shippingAddress: 'جسر السويس' },
    });

    expect(result.resolved).toBe(true);
    expect(result.governorate).toBe('القاهرة');
    expect(result.area).toBe('مدينة نصر');
    expect(turboService.getAreas).not.toHaveBeenCalledWith('14');
  });

  test('طريق السويس with no governorate falls back to candidates instead of locking to Suez', async () => {
    const turboService = createTurboService({
      areasByGov: {
        '1': [{ id: '101', name: 'مدينة نصر' }],
        '14': [{ id: '1401', name: 'الأربعين' }],
      },
    });
    callChatCompletion.mockResolvedValue(JSON.stringify({
      area: 'مدينة نصر',
      governorate: 'القاهرة',
      confidence: 0.9,
      reason: 'طريق السويس يبدأ من القاهرة',
    }));

    const result = await resolveTurboLocation({
      prisma: createPrisma(),
      turboService,
      companyId: 'comp_1',
      order: {},
      orderData: { governorate: '', city: '', shippingAddress: 'طريق السويس' },
    });

    expect(result.resolved).toBe(true);
    expect(result.governorate).toBe('القاهرة');
    expect(result.area).toBe('مدينة نصر');
    expect(turboService.getAreas).toHaveBeenCalledWith('1');
  });

  test('address containing القاهرة الجديدة keeps the outskirts zone instead of Cairo', async () => {
    const turboService = createTurboService({
      areasByGov: {
        '1': [{ id: '101', name: 'مدينة نصر' }],
        '28': [{ id: '2801', name: 'التجمع الخامس' }],
      },
    });
    callChatCompletion.mockResolvedValue(JSON.stringify({
      area: 'التجمع الخامس',
      governorate: 'أطراف القاهرة والجيزة',
      confidence: 0.9,
      reason: 'القاهرة الجديدة تتبع أطراف القاهرة والجيزة',
    }));

    const result = await resolveTurboLocation({
      prisma: createPrisma(),
      turboService,
      companyId: 'comp_1',
      order: {},
      orderData: { governorate: '', city: '', shippingAddress: 'القاهرة الجديدة' },
    });

    expect(result.resolved).toBe(true);
    expect(result.governorate).toBe('أطراف القاهرة والجيزة');
    expect(result.area).toBe('التجمع الخامس');
  });
});

describe('matchAreaInList word-boundary matching', () => {
  test('does not match street-like candidate ميدان الجيزة to generic area الجيزة', () => {
    const matched = matchAreaInList(
      [{ id: '1', name: 'الجيزة' }, { id: '2', name: 'الدقي' }],
      'ميدان الجيزة',
      'ميدان الجيزة',
      'الجيزة'
    );
    expect(matched).toBeNull();
  });

  test('still matches an official area whose name is itself street-like', () => {
    const matched = matchAreaInList(
      [{ id: '1', name: 'ميدان الجيزة' }, { id: '2', name: 'الدقي' }],
      'ميدان الجيزة',
      'ميدان الجيزة',
      'الجيزة'
    );
    expect(matched?.name).toBe('ميدان الجيزة');
  });

  test('does not match an area name that only appears inside a street or landmark phrase', () => {
    expect(matchAreaInList([{ id: '3', name: 'بدر' }], '', 'شارع بدر', 'أطراف القاهرة والجيزة')).toBeNull();
    expect(matchAreaInList([{ id: '4', name: 'السلام' }], '', 'مسجد السلام', 'القاهرة')).toBeNull();
  });

  test('still matches an area inside a normal address after stripping street details', () => {
    const matched = matchAreaInList(
      [{ id: '5', name: 'جزيرة الدهب' }, { id: '6', name: 'العمرانية' }],
      '',
      'جزيرة الدهب شارع 5 - جيزة',
      'الجيزة'
    );
    expect(matched?.name).toBe('جزيرة الدهب');
  });
});
