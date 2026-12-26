const { describeSyncProblem, syncProblemOf } = require('../../utils/facebookAdSyncProblem');

const meta = (code, message = 'x') => ({ error: { code, message } });

it.each([
  [meta(190, 'Session has expired'), 'LOGIN_EXPIRED'],
  [meta(200), 'NO_PERMISSION'],
  [meta(294), 'NO_PERMISSION'],
  [meta(10), 'NO_PERMISSION'],
  [meta(17), 'BUSY'],
  [meta(80004), 'BUSY'],
  [meta(2), 'BUSY'],
  ['timeout of 60000ms exceeded', 'BUSY'],
  [{ error: { code: 100, error_subcode: 33, message: 'Unsupported get request' } }, 'NO_PERMISSION'],
  [meta(100, 'Invalid parameter'), 'OTHER'],
  ['Facebook Access Token not found', 'NOT_CONNECTED'],
  ['Ad Account not found', 'ACCOUNT_NOT_REACHED'],
  [undefined, 'OTHER'],
])('%j is %s', (error, reason) => {
  expect(describeSyncProblem(error).reason).toBe(reason);
});

it('keeps what Facebook said, and never a token', () => {
  const problem = describeSyncProblem(meta(100, 'Bad token EAABsbCS1iHgBO7 for act_1'));
  expect(problem).toMatchObject({ code: 100, message: 'Bad token … for act_1' });
});

it('reads the problem from the account settings', () => {
  expect(syncProblemOf({ settings: '{"syncProblem":{"reason":"BUSY"}}' })).toEqual({ reason: 'BUSY' });
  expect(syncProblemOf({ settings: null })).toBeNull();
});
