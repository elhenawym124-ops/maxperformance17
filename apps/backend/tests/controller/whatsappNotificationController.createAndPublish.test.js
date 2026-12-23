/**
 * Regression tests for createTemplate category normalization and
 * publishTemplateToMeta positional variable handling.
 */
jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(),
  safeQuery: (fn) => fn(),
}));

jest.mock('../../services/whatsapp/providers/MetaCloudProvider', () => ({
  createTemplate: jest.fn(),
}));

const { getSharedPrismaClient } = require('../../services/sharedDatabase');
const MetaCloudProvider = require('../../services/whatsapp/providers/MetaCloudProvider');
const { createTemplate, publishTemplateToMeta } = require('../../controller/whatsappNotificationController');

function makeRes() {
  return {
    json: jest.fn(),
    status: jest.fn().mockReturnThis(),
  };
}

describe('whatsappNotificationController createTemplate & publishTemplateToMeta', () => {
  beforeEach(() => jest.clearAllMocks());

  test('normalizes Meta categories (UTILITY/AUTHENTICATION) to valid local Prisma enums on createTemplate', async () => {
    const createMock = jest.fn().mockImplementation(async ({ data }) => data);
    getSharedPrismaClient.mockReturnValue({
      whatsAppNotificationTemplate: { create: createMock },
    });

    const resUtility = makeRes();
    await createTemplate(
      {
        user: { companyId: 'comp_1' },
        body: {
          name: 'رصيد النقاط',
          category: 'UTILITY',
          eventType: 'LOYALTY_POINTS_BALANCE',
          content: 'رصيدك الحالي {{1}} نقطة',
          channel: 'META_CLOUD',
        },
      },
      resUtility,
    );

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ category: 'CUSTOMER' }),
      }),
    );
    expect(resUtility.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true }),
    );

    const resAuth = makeRes();
    await createTemplate(
      {
        user: { companyId: 'comp_1' },
        body: {
          name: 'رمز التحقق',
          category: 'AUTHENTICATION',
          eventType: 'OTP',
          content: 'رمز التحقق {{1}}',
        },
      },
      resAuth,
    );

    expect(createMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ category: 'SYSTEM' }),
      }),
    );
  });

  test('publishTemplateToMeta includes non-empty body_text example for positional {{1}} variables', async () => {
    const updateMock = jest.fn().mockResolvedValue({});
    getSharedPrismaClient.mockReturnValue({
      whatsAppNotificationTemplate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'tpl_pos_1',
          companyId: 'comp_1',
          name: 'تحديث رصيد نقاط الحساب - خدمي',
          category: 'CUSTOMER',
          eventType: 'LOYALTY_POINTS_BALANCE',
          content: 'رصيد نقاطك الحالي {{1}} نقطة.',
          hasButtons: false,
          buttons: null,
        }),
        update: updateMock,
      },
      whatsAppSession: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sess_1', companyId: 'comp_1', provider: 'META_CLOUD' }),
      },
      company: {
        findUnique: jest.fn().mockResolvedValue({ id: 'comp_1', slug: 'swan', customDomain: null }),
      },
    });
    MetaCloudProvider.createTemplate.mockResolvedValue({ id: 'meta_999', status: 'PENDING' });

    const res = makeRes();
    await publishTemplateToMeta(
      {
        user: { companyId: 'comp_1' },
        params: { id: 'tpl_pos_1' },
        body: { sessionId: 'sess_1', metaCategory: 'UTILITY' },
      },
      res,
    );

    expect(MetaCloudProvider.createTemplate).toHaveBeenCalledWith(
      'sess_1',
      expect.objectContaining({
        category: 'UTILITY',
        components: [
          {
            type: 'BODY',
            text: 'رصيد نقاطك الحالي {{1}} نقطة.',
            example: { body_text: [['قيمة 1']] },
          },
        ],
      }),
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        metaCategory: 'UTILITY',
        metaResult: { id: 'meta_999', status: 'PENDING' },
      }),
    );
  });

  test('publishTemplateToMeta omits empty body_text example when template has 0 variables', async () => {
    getSharedPrismaClient.mockReturnValue({
      whatsAppNotificationTemplate: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'tpl_plain_1',
          companyId: 'comp_1',
          name: 'ترحيب',
          category: 'CUSTOMER',
          eventType: 'WELCOME_MESSAGE',
          content: 'أهلاً بك في متجرنا!',
          hasButtons: false,
          buttons: null,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      whatsAppSession: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sess_1', companyId: 'comp_1', provider: 'META_CLOUD' }),
      },
      company: {
        findUnique: jest.fn().mockResolvedValue({ id: 'comp_1', slug: 'swan', customDomain: null }),
      },
    });
    MetaCloudProvider.createTemplate.mockResolvedValue({ id: 'meta_000', status: 'PENDING' });

    const res = makeRes();
    await publishTemplateToMeta(
      {
        user: { companyId: 'comp_1' },
        params: { id: 'tpl_plain_1' },
        body: { sessionId: 'sess_1', metaCategory: 'UTILITY' },
      },
      res,
    );

    expect(MetaCloudProvider.createTemplate).toHaveBeenCalledWith(
      'sess_1',
      expect.objectContaining({
        components: [{ type: 'BODY', text: 'أهلاً بك في متجرنا!' }],
      }),
    );
  });
});
