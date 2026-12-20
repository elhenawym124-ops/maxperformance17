const assert = require('node:assert/strict');
const {
  isAiBridgeOrServiceRequest,
  extractVerifiedAgentIdentity,
  appendAgentSignature,
} = require('../../utils/agentAttribution');

function runTests() {
  const b64Yasmin = Buffer.from('ياسمين', 'utf8').toString('base64');

  // 1. Human staff requests must NEVER be marked as Yasmin even with spoofed headers/body
  {
    const humanReq = {
      user: {
        id: 'user-menna',
        role: 'AGENT',
        email: 'menna@swan.com',
        firstName: 'Menna',
        lastName: 'Ayman',
      },
      headers: {
        'x-agent-id': 'agent_aCukoQQNmJYF41SHQcargA',
        'x-agent-name-b64': b64Yasmin,
      },
      body: { agentName: 'ياسمين' },
    };
    assert.equal(isAiBridgeOrServiceRequest(humanReq), false);
    assert.deepEqual(extractVerifiedAgentIdentity(humanReq), {
      isAiAgent: false,
      agentId: null,
      agentName: null,
    });
  }

  // 2. Legacy AI_SERVICE request resolves UTF-8 agent name from base64 header
  {
    const serviceReq = {
      user: {
        role: 'AI_SERVICE',
        service: true,
        companyId: 'comp_1',
      },
      headers: {
        'x-agent-id': 'agent_aCukoQQNmJYF41SHQcargA',
        'x-agent-name-b64': b64Yasmin,
      },
    };
    assert.equal(isAiBridgeOrServiceRequest(serviceReq), true);
    assert.deepEqual(extractVerifiedAgentIdentity(serviceReq), {
      isAiAgent: true,
      agentId: 'agent_aCukoQQNmJYF41SHQcargA',
      agentName: 'ياسمين',
    });
  }

  // 3. AI_BRIDGE JWT identity resolves agent name and prevents newline injection
  {
    const bridgeReq = {
      user: {
        id: 'bridge_user_1',
        role: 'AGENT',
        email: 'ai-bridge.comp_1@ai-bridge.internal.maxp',
      },
      headers: {
        'x-agent-id': 'agent_y',
        'x-agent-name-b64': Buffer.from('ياسمين\r\nمزيف', 'utf8').toString('base64'),
      },
    };
    assert.equal(isAiBridgeOrServiceRequest(bridgeReq), true);
    const attr = extractVerifiedAgentIdentity(bridgeReq);
    assert.equal(attr.isAiAgent, true);
    assert.equal(attr.agentName, 'ياسمين مزيف');
  }

  // 4. appendAgentSignature appends once and avoids duplicate signatures
  {
    const signed = appendAgentSignature('برجاء إعادة المحاولة مع العميلة.', 'ياسمين');
    assert.equal(signed, 'برجاء إعادة المحاولة مع العميلة.\n— ياسمين');
    assert.equal(appendAgentSignature(signed, 'ياسمين'), signed);
    assert.equal(appendAgentSignature('تم المتابعة [ياسمين]', 'ياسمين'), 'تم المتابعة [ياسمين]');
    assert.equal(appendAgentSignature('رسالة عادية', null), 'رسالة عادية');
  }

  console.log('ALL agentAttribution TESTS PASSED');
}

runTests();
