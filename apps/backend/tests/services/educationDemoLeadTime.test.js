const test = require('node:test');
const assert = require('node:assert');
const { getSlaCutoff } = require('../../services/educationDemoLeads/time');

const at = (time) => new Date(`2026-12-27T${time}:00.000Z`); // Cairo is UTC+2 in winter
const shift = (start, end) => ({
  workingHours: { enabled: true, timezone: 'Africa/Cairo', days: [], start, end },
});

test('without working hours the clock is the assignment time', () => {
  assert.strictEqual(getSlaCutoff({}, 15, at('01:00')).toISOString(), '2026-12-27T00:45:00.000Z');
});

test('leads of the night are not all late at opening time', () => {
  assert.strictEqual(getSlaCutoff(shift('09:00', '18:00'), 15, at('07:10')), null);
  assert.strictEqual(getSlaCutoff(shift('09:00', '18:00'), 15, at('07:16')).toISOString(), '2026-12-27T07:01:00.000Z');
});

test('outside working hours nothing is late', () => {
  assert.strictEqual(getSlaCutoff(shift('09:00', '18:00'), 15, at('20:00')), null);
});

test('a night shift keeps counting after midnight', () => {
  assert.ok(getSlaCutoff(shift('18:00', '02:00'), 15, at('23:00')));
});
