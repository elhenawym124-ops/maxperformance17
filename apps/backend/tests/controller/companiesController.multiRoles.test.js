const mockPrisma = {
  user: {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  userCompany: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn().mockResolvedValue(1),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
  role: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
  },
  userCompanyRole: {
    findMany: jest.fn().mockResolvedValue([]),
    deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
    createMany: jest.fn().mockResolvedValue({ count: 0 }),
  },
  activityLog: {
    create: jest.fn(),
  },
};

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
}));

jest.mock('../../services/hr/employeeService', () => ({
  syncWithEmployeeTable: jest.fn().mockResolvedValue(undefined),
}));

const { getCompanyUsers, getSingleUser, updateUser } = require('../../controller/companiesController');

const createResponse = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('companiesController multi-role support (esc_f3fbe53fff80)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('getCompanyUsers returns primary and additional roles and filters by custom/additional role safely', async () => {
    mockPrisma.userCompany.findMany.mockResolvedValue([
      {
        id: 'uc-1',
        userId: 'u-1',
        companyId: 'comp-1',
        role: 'COMPANY_ADMIN',
        roleId: 'r-admin',
        isActive: true,
        roleRef: { id: 'r-admin', key: 'COMPANY_ADMIN', name: 'مدير الشركة' },
        additionalRoles: [
          {
            role: { id: 'r-fin', key: 'FINANCE_MANAGER', name: 'مدير مالي', isActive: true },
          },
        ],
        user: {
          id: 'u-1',
          firstName: 'Habiba',
          lastName: 'Sobhy',
          email: 'habiba@h2m.com',
          phone: null,
          avatar: null,
          isActive: true,
          isEmailVerified: true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          settings: null,
          employeeNumber: 'EMP-1',
          contractType: 'FULL_TIME',
          hireDate: null,
          baseSalary: null,
          departmentId: null,
          positionId: 'pos-1',
          employees: {
            id: 'emp-1',
            status: 'ACTIVE',
            employeeNumber: 'EMP-1',
            department: null,
            position: { id: 'pos-1', title: 'مدير الحضور والانصراف' },
          },
          departmentRelation: null,
          positionRelation: { id: 'pos-1', title: 'مدير الحضور والانصراف', level: 1 },
        },
      },
    ]);

    const req = {
      params: { companyId: 'comp-1' },
      query: { role: 'FINANCE_MANAGER' },
    };
    const res = createResponse();

    await getCompanyUsers(req, res);

    expect(mockPrisma.userCompany.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            {
              OR: [
                { roleRef: { key: 'FINANCE_MANAGER' } },
                { additionalRoles: { some: { role: { key: 'FINANCE_MANAGER', isActive: true } } } },
              ],
            },
          ],
        }),
      })
    );

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.users[0].roles).toEqual([
      { id: 'r-admin', key: 'COMPANY_ADMIN', name: 'مدير الشركة', isPrimary: true },
      { id: 'r-fin', key: 'FINANCE_MANAGER', name: 'مدير مالي', isPrimary: false },
    ]);
    expect(payload.data.users[0].additionalRoleIds).toEqual(['r-fin']);
  });

  it('updateUser syncs additionalRoleIds without overwriting primary role or HR position', async () => {
    mockPrisma.userCompany.findFirst
      .mockResolvedValueOnce({
        id: 'uc-1',
        userId: 'u-1',
        companyId: 'comp-1',
        role: 'COMPANY_ADMIN',
        roleId: 'r-admin',
        user: { id: 'u-1', email: 'habiba@h2m.com' },
      })
      .mockResolvedValueOnce({
        id: 'uc-1',
        userId: 'u-1',
        companyId: 'comp-1',
        role: 'COMPANY_ADMIN',
        roleId: 'r-admin',
        isActive: true,
        roleRef: { id: 'r-admin', key: 'COMPANY_ADMIN', name: 'مدير الشركة' },
        additionalRoles: [
          { role: { id: 'r-fin', key: 'FINANCE_MANAGER', name: 'مدير مالي', isActive: true } },
        ],
        user: {
          id: 'u-1',
          firstName: 'Habiba',
          lastName: 'Sobhy',
          email: 'habiba@h2m.com',
          phone: null,
          avatar: null,
          isEmailVerified: true,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          settings: null,
          employeeNumber: 'EMP-1',
          contractType: 'FULL_TIME',
          hireDate: null,
          baseSalary: null,
          departmentId: null,
          positionId: 'pos-1',
          departmentRelation: null,
          positionRelation: { id: 'pos-1', title: 'مدير الحضور والانصراف', level: 1 },
          isActive: true,
        },
      });

    mockPrisma.user.update.mockResolvedValue({
      id: 'u-1',
      email: 'habiba@h2m.com',
    });

    mockPrisma.role.findFirst.mockResolvedValue({ id: 'r-admin' });
    mockPrisma.role.findUnique.mockResolvedValue({
      id: 'r-admin',
      permissions: [{ permission: { key: 'hr.attendance' } }],
    });
    mockPrisma.role.findMany.mockResolvedValue([
      {
        id: 'r-fin',
        key: 'FINANCE_MANAGER',
        name: 'مدير مالي',
        companyId: 'comp-1',
        isActive: true,
        permissions: [{ permission: { key: 'accounting.view' } }],
      },
    ]);

    const req = {
      params: { companyId: 'comp-1', userId: 'u-1' },
      user: { id: 'owner-1', role: 'OWNER' },
      body: {
        role: 'COMPANY_ADMIN',
        additionalRoleIds: ['r-fin'],
      },
    };
    const res = createResponse();

    await updateUser(req, res);

    expect(mockPrisma.userCompanyRole.deleteMany).toHaveBeenCalledWith({
      where: { userCompanyId: 'uc-1' },
    });
    expect(mockPrisma.userCompanyRole.createMany).toHaveBeenCalledWith({
      data: [{ userCompanyId: 'uc-1', roleId: 'r-fin' }],
      skipDuplicates: true,
    });
    const body = res.json.mock.calls[0][0];
    expect(body.success).toBe(true);
    expect(body.data.roles).toHaveLength(2);
    expect(body.data.securityNotice).toContain('تنبيه أمني');
  });

  it('getSingleUser returns assigned roles list', async () => {
    mockPrisma.userCompany.findFirst.mockResolvedValue({
      id: 'uc-1',
      role: 'AGENT',
      roleId: 'r-hr',
      isActive: true,
      roleRef: { id: 'r-hr', key: 'HR_ATTENDANCE', name: 'مدير الحضور والانصراف' },
      additionalRoles: [
        { role: { id: 'r-fin', key: 'FINANCE_MANAGER', name: 'مدير مالي', isActive: true } },
      ],
      user: {
        id: 'u-1',
        firstName: 'Habiba',
        lastName: 'Sobhy',
        email: 'habiba@h2m.com',
        phone: null,
        avatar: null,
        isActive: true,
        isEmailVerified: true,
        lastLoginAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        settings: null,
        employeeNumber: null,
        contractType: null,
        hireDate: null,
        baseSalary: null,
        departmentId: null,
        positionId: null,
        departmentRelation: null,
        positionRelation: null,
      },
    });

    const res = createResponse();
    await getSingleUser({ params: { companyId: 'comp-1', userId: 'u-1' }, user: { id: 'owner-1' } }, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.roles).toEqual([
      { id: 'r-hr', key: 'HR_ATTENDANCE', name: 'مدير الحضور والانصراف', isPrimary: true },
      { id: 'r-fin', key: 'FINANCE_MANAGER', name: 'مدير مالي', isPrimary: false },
    ]);
  });
});
