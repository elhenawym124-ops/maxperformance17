/** Agent-profile chat must keep sent attachments in the session history and replay them. */

const mockSessionService = {
  listSessions: jest.fn(),
  getSession: jest.fn(),
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({ $queryRawUnsafe: jest.fn(async () => []) })),
}));

jest.mock('../../services/aiServiceAdminClient', () => ({
  getAgentRuntimeTools: jest.fn(async () => null),
  getAgent: jest.fn(async () => null),
}));

jest.mock('../../services/agentStudioSessionService', () => mockSessionService);

const {
  __sessionChatAttachments: sessionChatAttachments,
  listAgentChatSessions,
} = require('../../controller/aiSandboxController');

describe('agent chat attachments in session history', () => {
  beforeEach(() => jest.clearAllMocks());

  test('keeps the image payload for replay but only metadata for documents', () => {
    const stored = sessionChatAttachments([
      {
        type: 'image',
        mime_type: 'image/png',
        data_url: 'data:image/png;base64,AAAA',
        name: 'report.png',
      },
      {
        type: 'pdf',
        mime_type: 'application/pdf',
        data_url: 'data:application/pdf;base64,AAAA',
        name: 'invoice.pdf',
      },
    ]);

    expect(stored).toEqual([
      {
        id: 'att_1',
        type: 'image',
        mimeType: 'image/png',
        name: 'report.png',
        dataUrl: 'data:image/png;base64,AAAA',
      },
      {
        id: 'att_2',
        type: 'pdf',
        mimeType: 'application/pdf',
        name: 'invoice.pdf',
        dataUrl: '',
      },
    ]);
  });

  test('returns no history records when there are no attachments', () => {
    expect(sessionChatAttachments([])).toBeUndefined();
    expect(sessionChatAttachments(undefined)).toBeUndefined();
  });

  test('listAgentChatSessions returns message attachments for the web client', async () => {
    mockSessionService.listSessions.mockResolvedValue([
      {
        id: 'agentchat_1',
        title: 'تقرير',
        updatedAt: '2026-12-23T14:19:07.000Z',
        messages: [
          {
            id: 'msg_1',
            role: 'user',
            text: 'شوف الصورة',
            images: [{
              id: 'att_1',
              type: 'image',
              mimeType: 'image/png',
              name: 'report.png',
              dataUrl: 'data:image/png;base64,AAAA',
            }],
            timestamp: '2026-12-23T14:19:07.000Z',
          },
          {
            id: 'msg_2',
            role: 'assistant',
            text: 'الصورة فيها جدول.',
            timestamp: '2026-12-23T14:19:43.000Z',
          },
        ],
      },
    ]);
    const res = {
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; },
    };

    await listAgentChatSessions({
      params: { agentId: 'agent_1' },
      headers: {},
      query: {},
      user: { id: 'user_1', companyId: 'company_1' },
    }, res);

    const [message] = res.body.sessions[0].messages;
    expect(message.attachments).toEqual([{
      id: 'att_1',
      type: 'image',
      mimeType: 'image/png',
      name: 'report.png',
      dataUrl: 'data:image/png;base64,AAAA',
    }]);
    expect(res.body.sessions[0].messages[1].attachments).toBeUndefined();
  });
});
