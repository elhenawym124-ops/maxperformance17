const test = require('node:test');
const assert = require('node:assert');
const { withAgePrices } = require('../../services/educationCampPricing');

const pkg = (ageFrom, ageTo, price, subjectId = 'winter') => ({ subjectId, ageFrom, ageTo, price });
const prismaWith = (packages, calls = []) => ({
  educationPackage: { findMany: async (query) => { calls.push(query); return packages; } },
});
const camp = { id: 'c1', eventType: 'CAMP', price: 1500, subjectId: 'winter' };

test('a camp linked to a subject takes its prices from the packages of that subject', async () => {
  const calls = [];
  const [first, demo, unlinked] = await withAgePrices(
    prismaWith([pkg(12, 14, 1600), pkg(6, 8, 1500), pkg(9, 11, 1500), pkg(6, 17, 900, 'other')], calls),
    'cmp_1',
    [camp, { id: 'd1', eventType: 'DEMO', subjectId: 'winter' }, { ...camp, id: 'c2', subjectId: null }]
  );
  assert.deepStrictEqual(first.agePrices, [
    { ageFrom: 6, ageTo: 8, price: 1500 },
    { ageFrom: 9, ageTo: 11, price: 1500 },
    { ageFrom: 12, ageTo: 14, price: 1600 },
  ]);
  assert.strictEqual(first.price, 1500);
  assert.ok(!('agePrices' in demo) && !('agePrices' in unlinked));
  assert.strictEqual(calls[0].where.companyId, 'cmp_1');
  assert.strictEqual(calls[0].where.isActive, true);
});

test('packages that overlap in age are not guessed at: the camp keeps its own price', async () => {
  const [event] = await withAgePrices(prismaWith([pkg(6, 10, 1500), pkg(9, 12, 1600)]), 'cmp_1', [camp]);
  assert.ok(!('agePrices' in event));
});

test('nothing is read when no camp is linked', async () => {
  const calls = [];
  const events = [{ ...camp, subjectId: null }, { id: 'd1', eventType: 'DEMO', subjectId: 'winter' }];
  assert.deepStrictEqual(await withAgePrices(prismaWith([], calls), 'cmp_1', events), events);
  assert.strictEqual(calls.length, 0);
});
