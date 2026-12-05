'use strict';

const { resolveAiGate } = require('../../services/whatsapp/aiGate');

function fakePrisma() {
  const updates = [];
  return {
    updates,
    conversation: {
      update: async (args) => {
        updates.push(args);
        return args;
      },
    },
  };
}

const past = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();

describe('resolveAiGate', () => {
  test('allows when AI is enabled and no pause', async () => {
    const prisma = fakePrisma();
    const gate = await resolveAiGate({ prisma, conversation: { aiEnabled: true, metadata: '{}' }, conversationId: 'c1' });
    expect(gate.allowed).toBe(true);
    expect(prisma.updates).toHaveLength(0);
  });

  test('blocks while the handover pause is still running', async () => {
    const prisma = fakePrisma();
    const gate = await resolveAiGate({
      prisma,
      conversation: { aiEnabled: false, metadata: JSON.stringify({ aiPausedUntil: future }) },
      conversationId: 'c1',
    });
    expect(gate.allowed).toBe(false);
    expect(gate.reason).toBe('paused');
    expect(prisma.updates).toHaveLength(0);
  });

  test('auto-resumes after the pause expired (the stuck-forever bug)', async () => {
    const prisma = fakePrisma();
    const gate = await resolveAiGate({
      prisma,
      conversation: { aiEnabled: false, metadata: JSON.stringify({ aiPausedUntil: past }) },
      conversationId: 'c1',
    });
    expect(gate.allowed).toBe(true);
    expect(gate.resumed).toBe(true);
    expect(prisma.updates).toHaveLength(1);
    expect(prisma.updates[0].data.aiEnabled).toBe(true);
    expect(JSON.parse(prisma.updates[0].data.metadata).aiPausedUntil).toBeUndefined();
  });

  test('keeps a deliberate manual disable', async () => {
    const prisma = fakePrisma();
    const gate = await resolveAiGate({ prisma, conversation: { aiEnabled: false, metadata: '{}' }, conversationId: 'c1' });
    expect(gate.allowed).toBe(false);
    expect(gate.reason).toBe('disabled');
    expect(prisma.updates).toHaveLength(0);
  });

  test('tolerates broken metadata', async () => {
    const prisma = fakePrisma();
    const gate = await resolveAiGate({ prisma, conversation: { aiEnabled: true, metadata: 'not-json' }, conversationId: 'c1' });
    expect(gate.allowed).toBe(true);
  });
});
