const { describe, it } = require('node:test');
const assert = require('node:assert');

// Mock sharedDatabase before requiring controllers
const mockPrisma = {
  $transaction: async (fn) => fn(mockPrisma),
  treasuryAccount: {
    findFirst: async () => ({ id: 'treasury-1', companyId: 'comp-1', balance: 0 }),
    update: async ({ data }) => ({ id: 'treasury-1', balance: Number(data?.balance?.increment || 0) }),
  },
  treasuryTransaction: {
    findFirst: async () => null,
    create: async ({ data }) => ({ id: 'ttx-1', ...data }),
  },
  educationEnrollment: {
    findMany: async () => [],
    findFirst: async () => null,
    create: async ({ data }) => ({ id: 'enr-mock-1', ...data }),
    update: async ({ data }) => ({ id: 'enr-mock-1', ...data }),
    delete: async () => ({ id: 'enr-mock-1' }),
  },
  educationPackage: {
    findFirst: async () => null,
  },
  educationStudent: {
    findFirst: async () => null,
    create: async ({ data }) => ({ id: 'stu-mock-1', ...data }),
    update: async ({ data }) => ({ id: 'stu-mock-1', ...data }),
  },
  educationTeacher: {
    findFirst: async () => null,
  },
  educationPayment: {
    // دفتر المدفوعات — التسجيل بيتسجل فيه عند إنشاء تسجيل باقة
    findFirst: async () => null,
    create: async ({ data }) => ({ id: 'pay-mock-1', ...data }),
  },
  customer: {
    findFirst: async () => null,
    create: async ({ data }) => ({ id: 'cust-mock-1', ...data }),
  },
};

// Override sharedDatabase require cache
const sharedDbPath = require.resolve('../../services/sharedDatabase');
require.cache[sharedDbPath] = {
  id: sharedDbPath,
  filename: sharedDbPath,
  loaded: true,
  exports: {
    getSharedPrismaClient: () => mockPrisma,
  },
};

const notifyServicePath = require.resolve('../../services/educationNotificationService');
require.cache[notifyServicePath] = {
  id: notifyServicePath,
  filename: notifyServicePath,
  loaded: true,
  exports: {
    notifyEnrollmentCreated: async () => true,
  },
};

const enrollmentController = require('../../controller/educationEnrollmentsController');
const studentController = require('../../controller/educationStudentsController');

describe('Education Enrollment & Student Controllers', () => {
  it('enrollment create safely handles empty string expiresAt and maps PAID to COMPLETED with tenant verification', async () => {
    mockPrisma.educationStudent.findFirst = async ({ where }) => {
      if (where.id === 'stu-1' && where.companyId === 'comp-1') {
        return { id: 'stu-1', firstName: 'طالب' };
      }
      return null;
    };

    mockPrisma.educationPackage.findFirst = async ({ where }) => {
      if (where.id === 'pkg-1' && where.companyId === 'comp-1') {
        return { id: 'pkg-1', companyId: 'comp-1', hoursCount: 10 };
      }
      return null;
    };

    mockPrisma.educationTeacher.findFirst = async ({ where }) => {
      if (where.id === 'tea-1' && where.companyId === 'comp-1') {
        return { id: 'tea-1', name: 'أحمد' };
      }
      return null;
    };

    let capturedCreateData = null;
    mockPrisma.educationEnrollment.create = async ({ data }) => {
      capturedCreateData = data;
      return { id: 'enr-1', ...data };
    };

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        studentId: 'stu-1',
        packageId: 'pkg-1',
        teacherId: 'tea-1',
        amountPaid: '100',
        paymentStatus: 'PAID',
        expiresAt: '', // empty string from frontend
      },
    };

    let statusCode = 200;
    let jsonResult = null;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (data) => {
        jsonResult = data;
        return res;
      },
    };

    await enrollmentController.create(req, res);

    assert.strictEqual(statusCode, 200);
    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedCreateData.expiresAt, null);
    assert.strictEqual(capturedCreateData.paymentStatus, 'COMPLETED');
    assert.strictEqual(capturedCreateData.amountPaid, 100);
    assert.strictEqual(capturedCreateData.totalHours, 10);
    assert.strictEqual(capturedCreateData.remainingHours, 10);
    assert.strictEqual(capturedCreateData.teacherId, 'tea-1');
  });

  it('enrollment create rejects student belonging to different tenant (IDOR prevention)', async () => {
    mockPrisma.educationStudent.findFirst = async () => null; // not found in comp-1

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        studentId: 'stu-foreign',
        packageId: 'pkg-1',
      },
    };

    let statusCode = 200;
    let jsonResult = null;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (data) => {
        jsonResult = data;
        return res;
      },
    };

    await enrollmentController.create(req, res);

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResult.success, false);
    assert.strictEqual(jsonResult.error, 'الطالب غير موجود');
  });

  it('enrollment create safely parses valid ISO date string for expiresAt', async () => {
    mockPrisma.educationStudent.findFirst = async () => ({ id: 'stu-1' });
    mockPrisma.educationPackage.findFirst = async () => ({
      id: 'pkg-1',
      companyId: 'comp-1',
      hoursCount: 5,
    });

    let capturedCreateData = null;
    mockPrisma.educationEnrollment.create = async ({ data }) => {
      capturedCreateData = data;
      return { id: 'enr-2', ...data };
    };

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        studentId: 'stu-1',
        packageId: 'pkg-1',
        amountPaid: 50,
        paymentStatus: 'PENDING',
        expiresAt: '2026-12-31',
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await enrollmentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.ok(capturedCreateData.expiresAt instanceof Date);
    assert.strictEqual(capturedCreateData.paymentStatus, 'COMPLETED');
  });

  it('enrollment update safely handles empty string expiresAt and empty teacherId', async () => {
    mockPrisma.educationEnrollment.findFirst = async () => ({
      id: 'enr-1',
      companyId: 'comp-1',
      paymentStatus: 'PENDING',
      amountPaid: 0,
      finalAmount: 500,
    });

    let capturedUpdateData = null;
    mockPrisma.educationEnrollment.update = async ({ data }) => {
      capturedUpdateData = data;
      return { id: 'enr-1', ...data };
    };

    const req = {
      user: { companyId: 'comp-1' },
      params: { id: 'enr-1' },
      body: {
        paymentStatus: 'PENDING',
        expiresAt: '',
        teacherId: '', // unassign teacher
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await enrollmentController.update(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedUpdateData.expiresAt, null);
    assert.strictEqual(capturedUpdateData.paymentStatus, 'PENDING');
    assert.strictEqual(capturedUpdateData.amountPaid, undefined);
    assert.strictEqual(capturedUpdateData.teacherId, null);
    assert.strictEqual(capturedUpdateData.isActive, undefined); // verified not passed
  });

  it('student create auto-creates customer guardian when customerId is not provided', async () => {
    mockPrisma.customer.findFirst = async () => null;
    let capturedCustomerData = null;
    mockPrisma.customer.create = async ({ data }) => {
      capturedCustomerData = data;
      return { id: 'cust-auto-1', ...data };
    };

    let capturedStudentData = null;
    mockPrisma.educationStudent.create = async ({ data }) => {
      capturedStudentData = data;
      return { id: 'stu-new-1', ...data };
    };

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'سفيان',
        lastName: 'أحمد',
        phone: '01011112222',
        guardianName: 'محمد أحمد',
        guardianPhone: '01099998888',
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedCustomerData.firstName, 'محمد');
    assert.strictEqual(capturedCustomerData.lastName, 'أحمد');
    assert.strictEqual(capturedCustomerData.phone, '01099998888');
    assert.strictEqual(capturedStudentData.customerId, 'cust-auto-1');
    assert.strictEqual(capturedStudentData.firstName, 'سفيان');
    assert.strictEqual(capturedStudentData.lastName, 'أحمد');
  });

  it('student create and update keep the age and a branch of the same company', async () => {
    mockPrisma.customer.findFirst = async () => ({ id: 'cust-1' });
    mockPrisma.customer.update = async ({ data }) => ({ id: 'cust-1', ...data });
    mockPrisma.$queryRawUnsafe = async (sql, id, companyId) => (id === 'b-1' && companyId === 'comp-1' ? [{ id }] : []);
    const saved = [];
    mockPrisma.educationStudent.create = async ({ data }) => { saved.push(data); return { id: 'stu-1', ...data }; };
    mockPrisma.educationStudent.update = async ({ data }) => { saved.push(data); return { id: 'stu-1', ...data }; };
    const call = async (fn, body) => {
      const out = { status: 200 };
      const res = { status: (code) => { out.status = code; return res; }, json: (d) => { out.body = d; } };
      await fn({ user: { companyId: 'comp-1' }, params: { id: 'stu-1' }, body }, res);
      return out;
    };
    const base = { firstName: 'ليلى', guardianName: 'منى', guardianPhone: '01099998888' };

    assert.strictEqual((await call(studentController.create, { ...base, age: 9, branchId: 'b-1' })).status, 200);
    assert.deepStrictEqual([saved[0].age, saved[0].branchId], [9, 'b-1']);
    assert.strictEqual((await call(studentController.create, { ...base, branchId: 'b-other' })).status, 400);
    assert.strictEqual(saved.length, 1);

    mockPrisma.educationStudent.findFirst = async () => ({ id: 'stu-1', companyId: 'comp-1', customerId: 'cust-1' });
    await call(studentController.update, { age: null, branchId: null });
    assert.deepStrictEqual([saved[1].age, saved[1].branchId], [null, null]);
    await call(studentController.update, { firstName: 'ليلى' });
    assert.deepStrictEqual([saved[2].age, saved[2].branchId], [undefined, undefined]);
    mockPrisma.educationStudent.findFirst = async () => null;
  });

  it('student create auto-creates self-guardian when isSelfGuardian is true', async () => {
    mockPrisma.customer.findFirst = async () => null;
    let capturedCustomerData = null;
    mockPrisma.customer.create = async ({ data }) => {
      capturedCustomerData = data;
      return { id: 'cust-self-1', ...data };
    };

    mockPrisma.educationStudent.create = async ({ data }) => ({ id: 'stu-self-1', ...data });

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'طالب',
        lastName: 'جامعي',
        phone: '01055556666',
        isSelfGuardian: true,
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedCustomerData.firstName, 'طالب');
    assert.strictEqual(capturedCustomerData.lastName, 'جامعي');
    assert.strictEqual(capturedCustomerData.phone, '01055556666');
  });

  it('student create saves guardianEmail and guardianPassword on customer', async () => {
    mockPrisma.customer.findFirst = async () => null;
    let capturedCustomerData = null;
    mockPrisma.customer.create = async ({ data }) => {
      capturedCustomerData = data;
      return { id: 'cust-email-1', ...data };
    };

    mockPrisma.educationStudent.create = async ({ data }) => ({ id: 'stu-email-1', ...data });

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'علي',
        lastName: 'حسن',
        guardianName: 'حسن محمود',
        guardianPhone: '01011112222',
        guardianEmail: 'parent@example.com',
        guardianPassword: 'SecretPassword123',
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedCustomerData.email, 'parent@example.com');
    assert.ok(capturedCustomerData.password);
  });

  it('student update saves guardianEmail and guardianPassword on customer', async () => {
    mockPrisma.educationStudent.findFirst = async () => ({
      id: 'stu-upd-1',
      companyId: 'comp-1',
      customerId: 'cust-upd-1',
    });

    let updatedCustomerData = null;
    mockPrisma.customer.update = async ({ where, data }) => {
      updatedCustomerData = data;
      return { id: where.id, ...data };
    };

    mockPrisma.educationStudent.update = async ({ data }) => ({ id: 'stu-upd-1', ...data });

    const req = {
      user: { companyId: 'comp-1' },
      params: { id: 'stu-upd-1' },
      body: {
        firstName: 'علي المعدل',
        guardianEmail: 'new_parent@example.com',
        guardianPassword: 'NewPassword456',
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.update(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(updatedCustomerData.email, 'new_parent@example.com');
    assert.ok(updatedCustomerData.password);
  });

  it('student create with existing customerId updates guardianEmail and guardianPassword on existing customer', async () => {
    mockPrisma.customer.findFirst = async () => ({
      id: 'cust-exist-1',
      firstName: 'محمود',
      companyId: 'comp-1',
    });

    let updatedCustomerData = null;
    mockPrisma.customer.update = async ({ where, data }) => {
      updatedCustomerData = data;
      return { id: where.id, ...data };
    };

    mockPrisma.educationStudent.create = async ({ data }) => ({ id: 'stu-exist-1', ...data });

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'عمر',
        customerId: 'cust-exist-1',
        guardianEmail: 'existing_parent@example.com',
        guardianPassword: 'ValidPassword123',
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(updatedCustomerData.email, 'existing_parent@example.com');
    assert.ok(updatedCustomerData.password);
  });

  it('student create rejects invalid guardianEmail format', async () => {
    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'عمر',
        customerId: 'cust-exist-1',
        guardianEmail: 'not-an-email',
      },
    };

    let statusCode = 200;
    let jsonResult = null;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResult.success, false);
    assert.match(jsonResult.error, /البريد الإلكتروني/);
  });

  it('student create rejects guardianPassword shorter than 6 chars', async () => {
    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'عمر',
        customerId: 'cust-exist-1',
        guardianPassword: '123',
      },
    };

    let statusCode = 200;
    let jsonResult = null;
    const res = {
      status: (code) => {
        statusCode = code;
        return res;
      },
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(statusCode, 400);
    assert.strictEqual(jsonResult.success, false);
    assert.match(jsonResult.error, /كلمة مرور/);
  });

  it('student create auto-generates valid guardian default email (parent.PHONE@maxp.online) when guardianEmail is omitted', async () => {
    mockPrisma.customer.findFirst = async () => null;
    mockPrisma.educationStudent.findFirst = async () => null;
    let capturedCustomerData = null;
    mockPrisma.customer.create = async ({ data }) => {
      capturedCustomerData = data;
      return { id: 'cust-email-1', ...data };
    };
    mockPrisma.educationStudent.create = async ({ data }) => ({ id: 'stu-email-1', ...data });

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'يوسف',
        phone: '01012345678',
        guardianName: 'أحمد محمود',
        guardianPhone: '01012345678',
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedCustomerData.email, 'parent.01012345678@maxp.online');
    assert.strictEqual(jsonResult.data.credentials.email, 'parent.01012345678@maxp.online');
  });

  it('student create replaces malformed truncated placeholder @student.maxp.online with proper default guardian email', async () => {
    mockPrisma.customer.findFirst = async () => null;
    mockPrisma.educationStudent.findFirst = async () => null;
    let capturedCustomerData = null;
    mockPrisma.customer.create = async ({ data }) => {
      capturedCustomerData = data;
      return { id: 'cust-email-2', ...data };
    };
    mockPrisma.educationStudent.create = async ({ data }) => ({ id: 'stu-email-2', ...data });

    const req = {
      user: { companyId: 'comp-1' },
      body: {
        firstName: 'كريم',
        code: 'STU-99',
        guardianName: 'محمود',
        guardianPhone: '01234567890',
        guardianEmail: '@student.maxp.online', // Truncated placeholder from UI
      },
    };

    let jsonResult = null;
    const res = {
      status: () => res,
      json: (data) => {
        jsonResult = data;
      },
    };

    await studentController.create(req, res);

    assert.strictEqual(jsonResult.success, true);
    assert.strictEqual(capturedCustomerData.email, 'parent.01234567890@maxp.online');
    assert.strictEqual(jsonResult.data.credentials.email, 'parent.01234567890@maxp.online');
  });
});