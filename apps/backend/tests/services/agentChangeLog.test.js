const { computeChanges } = require('../../services/agentChangeLogService');

describe('agentChangeLogService.computeChanges', () => {
  test('captures before → after for prompt files', () => {
    const changes = computeChanges(
      { files: { 'PERSONA.md': 'قديم', 'SOUL.md': 'ثابت' }, agent: {} },
      { files: { 'PERSONA.md': 'جديد', 'SOUL.md': 'ثابت' } },
    );

    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      field: 'PERSONA.md',
      before: 'قديم',
      after: 'جديد',
    });
  });

  test('captures identity fields and config keys, ignoring untouched ones', () => {
    const changes = computeChanges(
      { files: {}, agent: { name: 'ياسمين', description: 'وصف', config: { soul_tone: 'friendly', reasoning_effort: 'low' } } },
      { name: 'ياسمين', description: 'وصف جديد', config: { soul_tone: 'concise', reasoning_effort: 'low' } },
    );

    const fields = changes.map((c) => c.field).sort();
    expect(fields).toEqual(['config.soul_tone', 'description']);
  });

  test('flags truncated values instead of storing huge prompts', () => {
    const huge = 'x'.repeat(5000);
    const changes = computeChanges({ files: {}, agent: {} }, { files: { 'SOUL.md': huge } });

    expect(changes[0].truncated).toBe(true);
    expect(changes[0].after.length).toBe(4000);
  });

  test('returns nothing when the payload carries no config fields', () => {
    expect(computeChanges({ files: {}, agent: {} }, {})).toEqual([]);
  });
});
