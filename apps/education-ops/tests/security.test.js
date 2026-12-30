const test = require('node:test');
const assert = require('node:assert/strict');
const { isAllowedApiRequest } = require('../dist/main/main/security.js');

test('allows education API paths used by the app', () => {
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/sessions'), true);
  assert.equal(isAllowedApiRequest('PUT', '/api/v1/education/sessions/abc/confirm'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/groups/rooms/live'), true);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/groups/g1/sessions'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/groups/sessions/gs1/attendance'), true);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/groups/sessions/gs1/attendance/check-in'), true);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/groups/sessions/gs1/attendance/check-out'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/teachers'), true);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/sessions/ps1/reassign-teacher'), true);
  assert.equal(isAllowedApiRequest('PATCH', '/api/v1/education/finance/promises/pr1'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/demo-day'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/demo-day/demo1'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/groups/ops-issues'), true);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/groups/ops-issues'), true);
  assert.equal(isAllowedApiRequest('PATCH', '/api/v1/education/groups/ops-issues/i1'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/students'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/students/s1'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/finance/payments/summary'), true);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/finance/payments'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/enrollments/renewals-report'), true);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/sessions/'), true);
});

test('rejects anything outside the education allowlist', () => {
  assert.equal(isAllowedApiRequest('GET', '/api/v1/auth/me'), false);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/auth/login'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/users'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/educationevil/sessions'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/sessions/../../auth/me'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/sessions?x=1'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/sessions//x'), false);
  assert.equal(isAllowedApiRequest('GET', 'https://evil.example/api/v1/education/sessions'), false);
  assert.equal(isAllowedApiRequest('GET', '/api/v1/education/sessions/%2e%2e'), false);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/teachers'), false);
  assert.equal(isAllowedApiRequest('PUT', '/api/v1/education/teachers/t1'), false);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/demo-day'), false);
  assert.equal(isAllowedApiRequest('POST', '/api/v1/education/demo-day/demo1/attendees'), false);
  assert.equal(isAllowedApiRequest('TRACE', '/api/v1/education/sessions'), false);
  assert.equal(isAllowedApiRequest('GET', ''), false);
  assert.equal(isAllowedApiRequest(undefined, '/api/v1/education/sessions'), false);
  assert.equal(isAllowedApiRequest('GET', null), false);
});
