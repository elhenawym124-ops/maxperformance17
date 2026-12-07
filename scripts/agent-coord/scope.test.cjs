'use strict';

const assert = require('assert');
const { filesIntersectScope, scopeEntryMatches } = require('./scope');

// Same-scope push must still be blocked
assert.strictEqual(
  filesIntersectScope(['apps/frontend/src/pages/admin/agent-profiles/X.tsx'], 'apps/frontend/src/pages/admin/agent-profiles/**'),
  true,
  'overlapping path must intersect'
);

// Different subtree must pass
assert.strictEqual(
  filesIntersectScope(['apps/ai-service/src/tools/definitions/shipping.py'], 'apps/frontend/src/pages/admin/agent-profiles/**'),
  false,
  'disjoint path must not intersect'
);

// Directory scope (no glob)
assert.strictEqual(filesIntersectScope(['apps/backend/controller/foo.js'], 'apps/backend/controller'), true);
assert.strictEqual(filesIntersectScope(['apps/backend/routes/foo.js'], 'apps/backend/controller'), false);

// Multiple scope entries
assert.strictEqual(
  filesIntersectScope(['apps/backend/tests/x.test.js'], 'apps/frontend/a, apps/backend/tests/**'),
  true
);

// Exact file scope
assert.strictEqual(filesIntersectScope(['apps/backend/server.js'], 'apps/backend/server.js'), true);
assert.strictEqual(filesIntersectScope(['apps/backend/server2.js'], 'apps/backend/server.js'), false);

// Prefix must respect path boundaries
assert.strictEqual(scopeEntryMatches('apps/backend/controller', 'apps/backend/controllerX/foo.js'), false);

// Unknown scope stays conservative (blocks)
assert.strictEqual(filesIntersectScope(['anything.js'], ''), true);

console.log('scope.test: all assertions passed');
