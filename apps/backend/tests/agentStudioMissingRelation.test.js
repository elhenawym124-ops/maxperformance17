/**
 * Test for AgentStudioSessionService 42P01 Self-Healing Recovery
 */

describe('AgentStudioSessionService Self-Healing Recovery', () => {
  let agentStudioSessionService;
  let mockPrisma;

  beforeEach(() => {
    jest.resetModules();

    mockPrisma = {
      $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      $queryRawUnsafe: jest.fn(),
    };

    jest.doMock('../services/sharedDatabase', () => ({
      getSharedPrismaClient: () => mockPrisma,
    }));

    agentStudioSessionService = require('../services/agentStudioSessionService');
  });

  it('should catch 42P01 (relation does not exist), re-ensure tables, and successfully retry', async () => {
    // First query fails with 42P01
    const p2010Err = new Error('relation "public.agent_studio_sessions" does not exist');
    p2010Err.code = '42P01';

    // Mock query failure on first attempt, then success on second attempt
    mockPrisma.$queryRawUnsafe
      .mockRejectedValueOnce(p2010Err)
      .mockResolvedValueOnce([
        {
          id: 'sess_1',
          companyId: 'comp_1',
          domain: 'copilot',
          userId: 'user_1',
          title: 'جلسة سحابية',
          status: 'ACTIVE',
          context: {},
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ])
      .mockResolvedValueOnce([]); // messages

    const sessions = await agentStudioSessionService.listSessions('comp_1', 'copilot', 10);

    expect(sessions).toHaveLength(1);
    expect(sessions[0].id).toBe('sess_1');

    // Ensure ensureTables was called to heal the missing relation
    expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalled();
  });

  it('saves the reply even when a tool result contains NUL characters', async () => {
    mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 'sess_1' }]);

    await agentStudioSessionService.appendMessage('comp_1', 'sess_1', {
      sender: 'agent',
      text: 'رد\0 كامل',
      toolCalls: [{ tool: 'web_fetch', result: { content: 'a\0b', cached: false, size: 2 } }],
    });

    const insert = mockPrisma.$executeRawUnsafe.mock.calls.find(([sql]) => sql.includes('INSERT INTO public.agent_studio_messages'));
    expect(insert[4]).toBe('رد كامل');
    expect(JSON.parse(insert[5])).toEqual([{ tool: 'web_fetch', result: { content: 'ab', cached: false, size: 2 } }]);
  });
});
