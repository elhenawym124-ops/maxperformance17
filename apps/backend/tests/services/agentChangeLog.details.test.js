const {
  buildChangeDetails,
  listAgentChangelog,
} = require('../../services/agentChangeLogService');

describe('agentChangeLogService.buildChangeDetails', () => {
  test('surfaces a learned-rule request with title, instructions and owning agent', () => {
    const details = buildChangeDetails({
      rule_title: 'تعريف الديمو داي والويبينار',
      category: 'EDUCATION',
      instructions: 'الديمو داي أوفلاين، الويبينار أونلاين لايف.',
      agent_id: 'agent_nour',
      agent_role: 'EDUCATION_CENTER',
    });

    expect(details).toMatchObject({
      agentId: 'agent_nour',
      agentRole: 'EDUCATION_CENTER',
      ruleTitle: 'تعريف الديمو داي والويبينار',
      ruleInstructions: 'الديمو داي أوفلاين، الويبينار أونلاين لايف.',
    });
    expect(details.fields.map((f) => f.value)).toContain('EDUCATION');
  });

  test('surfaces the execution failure reason instead of a silent approval', () => {
    const details = buildChangeDetails({
      draft_id: 'comp_1:thread_1:update_agent_identity',
      action_type: 'update_agent_identity',
      agent_id: 'agent_nour',
      error: "'Agent' object has no attribute 'persona_meta'",
    });

    expect(details.tool).toBe('update_agent_identity');
    expect(details.draftId).toBe('comp_1:thread_1:update_agent_identity');
    expect(details.error).toContain('persona_meta');
  });

  test('keeps approval decision context (who approved, why)', () => {
    const details = buildChangeDetails({
      draftId: 'draft_1',
      tool: 'manage_agent_skill',
      agentId: 'agent_1',
      args: { skill_id: 'custom_pricing_comp1', action: 'create', name: 'مهارة التسعير' },
      decidedBy: 'sofy@gmail.com',
      reason: 'اعتماد من صفحة الوكيل',
    });

    expect(details.decidedBy).toBe('sofy@gmail.com');
    expect(details.reason).toBe('اعتماد من صفحة الوكيل');
    expect(details.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: 'معرّف المهارة', value: 'custom_pricing_comp1' }),
        expect.objectContaining({ label: 'الإجراء', value: 'إنشاء' }),
      ]),
    );
  });

  test('reads pending-approval requests logged under metadata.arguments', () => {
    const details = buildChangeDetails({
      tool: 'record_learned_rule',
      arguments: {
        rule_title: 'تعريف الويبينار',
        rule_instructions: 'الويبينار أونلاين لايف.',
        rule_category: 'EDUCATION',
      },
    });

    expect(details.tool).toBe('record_learned_rule');
    expect(details.ruleTitle).toBe('تعريف الويبينار');
    expect(details.ruleInstructions).toBe('الويبينار أونلاين لايف.');
  });

  test('degrades to null for empty metadata', () => {
    expect(buildChangeDetails({})).toBeNull();
    expect(buildChangeDetails(null)).toBeNull();
  });
});

describe('agentChangeLogService.listAgentChangelog', () => {
  test('attaches details to every row without breaking old rows', async () => {
    const rows = [
      {
        id: 'log_1',
        userId: null,
        action: 'AGENT_APPROVAL_EXECUTION_FAILED',
        description: 'فشل تنفيذ الإجراء المعتمد «تعديل هوية الوكيل»',
        targetType: 'DRAFT',
        targetId: 'draft_1',
        metadata: JSON.stringify({
          draft_id: 'draft_1',
          action_type: 'update_agent_identity',
          agent_id: 'agent_nour',
          error: 'AttributeError',
        }),
        severity: 'HIGH',
        isSuccess: false,
        createdAt: new Date('2026-12-08T20:00:00Z'),
        userFirstName: null,
        userLastName: null,
        userEmail: null,
      },
      {
        id: 'log_2',
        userId: null,
        action: 'AGENT_CONFIG_UPDATED',
        description: 'تعديل إعدادات الوكيل: الاسم',
        targetType: 'AGENT',
        targetId: 'agent_nour',
        metadata: JSON.stringify({ agentId: 'agent_nour', changes: [{ field: 'name' }] }),
        severity: 'MEDIUM',
        isSuccess: true,
        createdAt: new Date('2026-12-08T19:00:00Z'),
        userFirstName: null,
        userLastName: null,
        userEmail: null,
      },
    ];
    const prisma = { $queryRaw: jest.fn().mockResolvedValue(rows) };

    const entries = await listAgentChangelog({
      prisma,
      companyId: 'comp_1',
      agentId: 'agent_nour',
    });

    expect(entries).toHaveLength(2);
    expect(entries[0].details.error).toBe('AttributeError');
    expect(entries[0].details.tool).toBe('update_agent_identity');
    expect(entries[1].changes).toHaveLength(1);
    expect(entries[1].details).toBeNull();
  });
});
