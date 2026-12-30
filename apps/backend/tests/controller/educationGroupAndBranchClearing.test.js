const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');

const calls = [];
let groupsInRoom = [];
const branchRow = {
  id: 'b1', companyId: 'comp-1', name: 'فرع', phone: '01000000000', isActive: true,
  classrooms: [{ id: 'r1', name: 'قاعة 1', capacity: 20 }, { id: 'r2', name: 'قاعة 2', capacity: 20 }],
};
const prisma = {
  $queryRawUnsafe: async (sql, ...params) => {
    if (/"classroomId" = ANY/.test(sql)) return groupsInRoom.filter((g) => params[1].includes(g.classroomId));
    if (/FROM "branches"/i.test(sql)) return [branchRow];
    if (/FROM "education_groups"/i.test(sql) && /WHERE id = \$1/i.test(sql)) {
      return [{ id: 'g1', teacherId: 't1', room: 'قاعة 1', classroomId: 'r1', branchId: 'b1', capacity: 10, scheduleDays: '[]', scheduleSlots: '[]' }];
    }
    return [];
  },
  $executeRawUnsafe: async (sql, ...params) => { calls.push({ sql, params }); return 1; },
};
const stub = (path, exports) => {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};
stub('../../services/sharedDatabase', { getSharedPrismaClient: () => prisma });
stub('../../services/educationAuditService', { logEducationEvent: async () => {} });

const groups = require('../../controller/educationGroupsController');
const branches = require('../../controller/educationBranchesController');

const run = async (fn, id, body) => {
  const out = { status: 200 };
  const res = { status: (c) => { out.status = c; return res; }, json: (d) => { out.body = d; return res; } };
  await fn({ user: { companyId: 'comp-1' }, params: { id }, body, query: {} }, res);
  return out;
};
const groupUpdate = () => calls.find((c) => /UPDATE "education_groups" SET/.test(c.sql) && /"classroomId" = \$21/.test(c.sql));

describe('clearing a group place, and rooms in use', () => {
  beforeEach(() => { calls.length = 0; groupsInRoom = []; });

  it('saves a cleared branch and room, and keeps them when they are not sent', async () => {
    await run(groups.update, 'g1', { name: 'أ', branchId: null, classroomId: '' });
    assert.deepStrictEqual(groupUpdate().params.slice(19, 21), [null, null]);
    calls.length = 0;
    await run(groups.update, 'g1', { name: 'أ' });
    assert.deepStrictEqual(groupUpdate().params.slice(19, 21), ['b1', 'r1']);
  });

  it('refuses to remove a room that a running group uses, and removes a free one', async () => {
    groupsInRoom = [{ name: 'مجموعة السبت', classroomId: 'r1' }];
    const blocked = await run(branches.updateBranch, 'b1', { classrooms: [{ id: 'r2', name: 'قاعة 2', capacity: 20 }] });
    assert.strictEqual(blocked.status, 409);
    assert.match(blocked.body.error, /قاعة 1.*مجموعة السبت/);
    assert.strictEqual(calls.some((c) => /UPDATE "branches"/.test(c.sql)), false);

    const free = await run(branches.updateBranch, 'b1', { classrooms: [{ id: 'r1', name: 'قاعة 1', capacity: 20 }] });
    assert.strictEqual(free.status, 200);
    assert.strictEqual(calls.some((c) => /UPDATE "branches"/.test(c.sql)), true);
  });
});
