// Dev-only in-browser mock of the Electron bridge so the UI can be verified at localhost:5188.
// Never shipped: main.tsx loads it only behind import.meta.env.DEV.
import type { ApiRequest, ApiResult, AuthState, LoginInput, LoginResult, SessionUser } from '../shared/types';

export function installDevMock(): void {
  if (window.maxpOps) return;

  const now = new Date();
  const at = (dayOffset: number, h: number, m = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, h, m).toISOString();
  const dayStart = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 0, 0, 0).toISOString();
  const dayEnd = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 23, 59, 59).toISOString();

  const ALL_PERMS = [
    'education.view',
    'education.students.view',
    'education.students.manage',
    'education.groups.view',
    'education.groups.manage',
    'education.sessions.manage',
    'education.financials.view',
    'education.financials.collect',
    'education.financials.manage',
    'education.reports.view',
    'education.packages.manage',
    'education.demoday.manage',
  ];

  const makeUser = (withEducation: boolean): SessionUser => ({
    id: 'u_mock_1',
    email: 'ops@codetreps.demo',
    firstName: 'سارة',
    lastName: 'عادل',
    role: 'TEAM_LEADER',
    companyId: 'c_mock_codetreps',
    permissions: ALL_PERMS,
    company: {
      id: 'c_mock_codetreps',
      name: 'كود تريبس — المركز التعليمي',
      slug: 'codetreps',
      currency: 'EGP',
      logo: null,
      activeApps: withEducation ? ['education-app', 'whatsapp-business'] : ['whatsapp-business'],
      installedAppSlugs: withEducation ? ['education-app', 'whatsapp-business'] : ['whatsapp-business'],
      installedApps: withEducation
        ? [
            { slug: 'education-app', status: 'ACTIVE', isExpired: false },
            { slug: 'whatsapp-business', status: 'ACTIVE', isExpired: false },
          ]
        : [{ slug: 'whatsapp-business', status: 'ACTIVE', isExpired: false }],
    },
  });

  const studentDefs: Array<[string, string, string, number, string, string, string, string]> = [
    ['s1', 'آدم', 'مصطفى', 9, 'Grade 4', '01001234567', 'المستوى 10 — Python Pro', 'e106'],
    ['s2', 'ملك', 'أحمد', 7, 'Grade 2', '01102345678', 'المستوى 3 — Scratch', 'e201'],
    ['s3', 'يوسف', 'عمرو', 12, 'Grade 7', '01203456789', 'المستوى 12 — Web & JS', 'e305'],
    ['s4', 'سلمى', 'خالد', 8, 'Grade 3', '01004567890', 'المستوى 5 — Scratch', 'e402'],
    ['s5', 'عمر', 'زياد', 10, 'Grade 5', '01105678901', 'المستوى 8 — Python', 'e508'],
    ['s6', 'لين', 'طارق', 6, 'Grade 1', '01206789012', 'المستوى 1 — Scratch', 'e601'],
    ['s7', 'زياد', 'حسن', 11, 'Grade 6', '01007890123', 'المستوى 11 — Python Pro', 'e702'],
    ['s8', 'جنى', 'إبراهيم', 13, 'Grade 8', '01108901234', 'المستوى 14 — Web & JS', 'e801'],
  ];

  const students: any[] = studentDefs.map(([id, firstName, lastName, age, grade, phone, packageName, enrollmentId], i) => ({
    id,
    code: `CT-0${106 + i * 7}`,
    firstName,
    lastName,
    age,
    grade,
    phone,
    isActive: true,
    currentLevel: 10 - i,
    notes: null,
    createdAt: at(-40 + i * 3, 10),
    customer: {
      id: `cust_${id}`,
      firstName: `${lastName} الأب`,
      lastName: '',
      phone,
      phone2: null,
      email: null,
    },
    enrollments:
      i < 6
        ? [
            {
              id: enrollmentId,
              remainingHours: i % 3 === 0 ? 6 : i % 3 === 1 ? 2 : 8,
              totalHours: 8,
              amountPaid: i % 2 === 0 ? 500 : 1000,
              finalAmount: 1000,
              paymentStatus: i % 2 === 0 ? 'PARTIAL' : 'COMPLETED',
              package: { id: `pkg_${i}`, name: packageName, price: 1000, hoursCount: 8 },
              teacher: { id: 't1', name: i % 2 === 0 ? 'مها حسن' : 'محمود سالم' },
            },
          ]
        : [],
  }));

  const groupSessionsSeed = [
    {
      id: 'gs1',
      groupId: 'g106',
      scheduledAt: at(0, 18, 0),
      plannedDuration: 90,
      actualDuration: 90,
      status: 'SCHEDULED',
      sessionType: 'GROUP',
      groupName: 'Group 106 — Level 10',
      groupCode: 'G106',
      room: 'Gleem Hall (15)',
      presentCount: 0,
      absentCount: 0,
      teacher: { id: 't1', name: 'مها حسن' },
      subject: { id: 'sub1', name: 'Python' },
      student: null,
      enrollment: null,
    },
    {
      id: 'gs2',
      groupId: 'g50',
      scheduledAt: at(0, 12, 0),
      plannedDuration: 90,
      actualDuration: 90,
      status: 'COMPLETED',
      sessionType: 'GROUP',
      groupName: 'Group 50 — Level 1',
      groupCode: 'G50',
      room: 'Hall A (8)',
      presentCount: 7,
      absentCount: 1,
      teacher: { id: 't2', name: 'محمود سالم' },
      subject: { id: 'sub2', name: 'Scratch' },
      student: null,
      enrollment: null,
    },
    {
      id: 'gs3',
      groupId: 'g102',
      scheduledAt: at(-1, 19, 0),
      plannedDuration: 90,
      actualDuration: 90,
      status: 'COMPLETED',
      sessionType: 'GROUP',
      groupName: 'Group 102 — Level 12',
      groupCode: 'G102',
      room: 'Gleem Lab (12)',
      presentCount: 5,
      absentCount: 0,
      teacher: { id: 't1', name: 'مها حسن' },
      subject: { id: 'sub3', name: 'Web & JS' },
      student: null,
      enrollment: null,
    },
    {
      id: 'gs_overdue',
      groupId: 'g50',
      scheduledAt: at(-1, 10, 0),
      plannedDuration: 90,
      actualDuration: 90,
      status: 'SCHEDULED',
      sessionType: 'GROUP',
      groupName: 'Group 50 — Level 1',
      groupCode: 'G50',
      room: 'Hall A (8)',
      presentCount: 0,
      absentCount: 0,
      teacher: { id: 't2', name: 'محمود سالم' },
      subject: { id: 'sub2', name: 'Scratch' },
      student: null,
      enrollment: null,
    },
  ];

  const privateSessionsSeed = [
    {
      id: 'ps1',
      scheduledAt: at(0, 16, 0),
      plannedDuration: 60,
      status: 'SCHEDULED',
      sessionType: 'PRIVATE',
      student: { id: 's1', code: 'CT-0106', firstName: 'آدم', lastName: 'مصطفى' },
      teacher: { id: 't2', name: 'محمود سالم' },
      subject: { id: 'sub4', name: 'Python Pro' },
      enrollment: { id: 'e106', remainingHours: 6 },
    },
    {
      id: 'ps2',
      scheduledAt: at(0, 14, 0),
      plannedDuration: 60,
      actualDuration: 60,
      status: 'CONFIRMED',
      sessionType: 'PRIVATE',
      student: { id: 's2', code: 'CT-0113', firstName: 'ملك', lastName: 'أحمد' },
      teacher: { id: 't1', name: 'مها حسن' },
      subject: { id: 'sub2', name: 'Scratch' },
      enrollment: { id: 'e201', remainingHours: 2 },
    },
    {
      id: 'ps3',
      scheduledAt: at(1, 17, 0),
      plannedDuration: 60,
      status: 'SCHEDULED',
      sessionType: 'PRIVATE',
      student: { id: 's3', code: 'CT-0120', firstName: 'يوسف', lastName: 'عمرو' },
      teacher: { id: 't2', name: 'محمود سالم' },
      subject: { id: 'sub3', name: 'Web & JS' },
      enrollment: { id: 'e305', remainingHours: 8 },
    },
    {
      id: 'ps4',
      scheduledAt: at(-1, 16, 0),
      plannedDuration: 60,
      status: 'CANCELLED',
      sessionType: 'PRIVATE',
      student: { id: 's4', code: 'CT-0127', firstName: 'سلمى', lastName: 'خالد' },
      teacher: { id: 't1', name: 'مها حسن' },
      subject: { id: 'sub2', name: 'Scratch' },
      enrollment: { id: 'e402', remainingHours: 8 },
    },
    {
      id: 'ps5',
      scheduledAt: at(2, 17, 30),
      plannedDuration: 60,
      status: 'SCHEDULED',
      sessionType: 'PRIVATE',
      student: { id: 's5', code: 'CT-0134', firstName: 'عمر', lastName: 'زياد' },
      teacher: { id: 't2', name: 'محمود سالم' },
      subject: { id: 'sub4', name: 'Python' },
      enrollment: { id: 'e508', remainingHours: 8 },
    },
  ];

  let sessions: any[] = [...groupSessionsSeed, ...privateSessionsSeed];
  const attendanceState: Record<string, Record<string, any>> = {};
  const mockPackages = [
    { id: 'pkg_1', name: 'باقة المستوى 1 — Scratch', price: 800, hoursCount: 8, levelNumber: 1, isActive: true },
    { id: 'pkg_2', name: 'باقة المستوى 10 — Python Pro', price: 1000, hoursCount: 8, levelNumber: 10, isActive: true },
    { id: 'pkg_3', name: 'باقة المستوى 12 — Web & JS', price: 1000, hoursCount: 8, levelNumber: 12, isActive: true },
  ];
  const mockTeachers = [
    { id: 't1', name: 'مها حسن', phone: '01000000001', isActive: true },
    { id: 't2', name: 'محمود سالم', phone: '01000000002', isActive: true },
    { id: 't3', name: 'أحمد فتحي', phone: '01000000003', isActive: true },
  ];

  const groupMembers = (prefix: string, names: string[]) =>
    names.map((name, i) => ({
      id: `${prefix}-m${i + 1}`,
      studentId: `gm_${prefix}_${i + 1}`,
      studentName: name,
      status: 'ACTIVE',
      guardianPhone: `0100000${1000 + i}`,
      paymentStatus: 'PAID',
    }));

  const groups: Record<string, any> = {
    g106: {
      id: 'g106',
      name: 'Group 106 — Level 10',
      teacherId: 't1',
      teacherName: 'مها حسن',
      subjectId: 'sub1',
      subjectName: 'Python',
      room: 'Gleem Hall (15)',
      members: groupMembers('g106', ['آدم مصطفى', 'عمر زياد', 'زياد حسن', 'يوسف عمرو', 'جنى إبراهيم', 'لين طارق']),
      sessions: groupSessionsSeed.filter((s) => s.groupId === 'g106'),
    },
    g50: {
      id: 'g50',
      name: 'Group 50 — Level 1',
      teacherId: 't2',
      teacherName: 'محمود سالم',
      subjectId: 'sub2',
      subjectName: 'Scratch',
      room: 'Hall A (8)',
      members: groupMembers('g50', ['ملك أحمد', 'سلمى خالد', 'لين طارق', 'عمر زياد']),
      sessions: groupSessionsSeed.filter((s) => s.groupId === 'g50'),
    },
    g102: {
      id: 'g102',
      name: 'Group 102 — Level 12',
      teacherId: 't1',
      teacherName: 'مها حسن',
      subjectId: 'sub3',
      subjectName: 'Web & JS',
      room: 'Gleem Lab (12)',
      members: groupMembers('g102', ['يوسف عمرو', 'جنى إبراهيم', 'زياد حسن']),
      sessions: groupSessionsSeed.filter((s) => s.groupId === 'g102'),
    },
  };

  const roomsData = {
    generatedAt: new Date().toISOString(),
    at: new Date().toISOString(),
    serverNow: new Date().toISOString(),
    summary: { totalRooms: 5, occupiedRooms: 2, freeRooms: 2, unassignedGroups: 1 },
    branches: [
      {
        id: 'b1',
        name: 'فرع جليم',
        city: 'الإسكندرية',
        address: 'شارع جليم',
        occupiedCount: 2,
        totalRooms: 3,
        rooms: [
          {
            id: 'r1',
            name: 'Gleem Hall (15)',
            type: 'THEORY',
            capacity: 15,
            isActive: true,
            groupsCount: 2,
            isOccupied: true,
            current: { groupName: 'Group 106 — Level 10', teacherName: 'مها حسن', startTime: '18:00', endTime: '19:30', members: 6, capacity: 15 },
            next: { groupName: 'Group 102 — Level 12', teacherName: 'مها حسن', startTime: '19:30', endTime: '21:00' },
            fillPercent: 40,
          },
          {
            id: 'r2',
            name: 'Gleem Lab (12)',
            type: 'LAB',
            capacity: 12,
            isActive: true,
            groupsCount: 1,
            isOccupied: false,
            current: null,
            next: { groupName: 'Group 102 — Level 12', teacherName: 'مها حسن', startTime: '19:00', endTime: '20:30' },
            fillPercent: 0,
          },
          {
            id: 'r3',
            name: 'Gleem Studio',
            type: 'LAB',
            capacity: 10,
            isActive: true,
            groupsCount: 0,
            isOccupied: false,
            current: null,
            next: null,
            fillPercent: 0,
          },
        ],
      },
      {
        id: 'b2',
        name: 'فرع فؤاد',
        city: 'الإسكندرية',
        address: 'شارع فؤاد',
        occupiedCount: 0,
        totalRooms: 2,
        rooms: [
          {
            id: 'r4',
            name: 'Hall A (8)',
            type: 'THEORY',
            capacity: 8,
            isActive: true,
            groupsCount: 1,
            isOccupied: false,
            current: null,
            next: null,
            fillPercent: 0,
          },
          {
            id: 'r5',
            name: 'Lab 2 (8)',
            type: 'LAB',
            capacity: 8,
            isActive: true,
            groupsCount: 0,
            isOccupied: false,
            current: null,
            next: null,
            fillPercent: 0,
          },
        ],
      },
    ],
    unassigned: [
      { groupId: 'g5', groupName: 'Group 5 — Level 3', teacherName: 'محمود سالم', members: 4, capacity: 12, room: null, current: null, next: null },
    ],
  };

  let payments = [
    { id: 'pay1', paymentNumber: 'EDU-PAY-202612-0011', receiptNumber: '1042', studentName: 'آدم مصطفى', amount: 500, method: 'CASH', source: 'ADMIN', status: 'COMPLETED', paidAt: at(0, 13, 20), cashierName: 'سارة عادل' },
    { id: 'pay2', paymentNumber: 'EDU-PAY-202612-0010', receiptNumber: '1041', studentName: 'ملك أحمد', amount: 1000, method: 'INSTAPAY', source: 'ADMIN', status: 'COMPLETED', paidAt: at(0, 11, 5), cashierName: 'سارة عادل' },
    { id: 'pay3', paymentNumber: 'EDU-PAY-202612-0009', receiptNumber: '1040', studentName: 'يوسف عمرو', amount: 1000, method: 'CASH', source: 'RENEWAL', status: 'COMPLETED', paidAt: at(-1, 18, 40), cashierName: 'سارة عادل' },
    { id: 'pay4', paymentNumber: 'EDU-PAY-202612-0008', receiptNumber: '1039', studentName: 'عمر زياد', amount: 850, method: 'CARD', source: 'ADMIN', status: 'COMPLETED', paidAt: at(-2, 15, 10), cashierName: 'سارة عادل' },
    { id: 'pay5', paymentNumber: 'EDU-PAY-202612-0007', receiptNumber: '1038', studentName: 'سلمى خالد', amount: 300, method: 'CASH', source: 'GROUP', status: 'COMPLETED', paidAt: at(-3, 17, 30), cashierName: 'سارة عادل' },
    { id: 'pay6', paymentNumber: 'EDU-PAY-202612-0006', receiptNumber: '1037', studentName: 'لين طارق', amount: 500, method: 'TRANSFER', source: 'INSTALLMENT', status: 'PARTIALLY_REVERSED', paidAt: at(-4, 12, 0), cashierName: 'سارة عادل' },
    { id: 'pay7', paymentNumber: 'EDU-PAY-202612-0005', receiptNumber: '1036', studentName: 'زياد حسن', amount: 1000, method: 'WALLET', source: 'PARENT_WALLET', status: 'COMPLETED', paidAt: at(-5, 10, 45), cashierName: 'سارة عادل' },
  ];

  const summary = {
    period: { from: at(-30, 0), to: new Date().toISOString() },
    today: { amount: 1500, count: 2 },
    month: { amount: 18400, count: 16 },
    range: { amount: 18400, count: 16 },
    byMethod: {
      CASH: { amount: 9200, count: 9 },
      INSTAPAY: { amount: 4200, count: 3 },
      CARD: { amount: 3100, count: 2 },
      WALLET: { amount: 1900, count: 2 },
    },
    outstanding: { amount: 6200, count: 4 },
    overdueInstallments: { amount: 800, count: 2 },
    pendingTopups: 0,
  };

  const dues = {
    enrollments: [
      { kind: 'ENROLLMENT', enrollmentId: 'e106', studentId: 's1', studentName: 'آدم مصطفى', studentCode: 'CT-0106', phone: '01001234567', packageName: 'المستوى 10 — Python Pro', subjectName: 'Python Pro', total: 1000, paid: 500, remaining: 500, overdueCount: 1, overdueAmount: 500, dueTodayCount: 0, dueTodayAmount: 0, windowCount: 1, windowAmount: 500, nextDueDate: at(-3, 0) },
      { kind: 'ENROLLMENT', enrollmentId: 'e508', studentId: 's5', studentName: 'عمر زياد', studentCode: 'CT-0134', phone: '01105678901', packageName: 'المستوى 8 — Python', subjectName: 'Python', total: 1000, paid: 700, remaining: 300, overdueCount: 1, overdueAmount: 300, dueTodayCount: 0, dueTodayAmount: 0, windowCount: 1, windowAmount: 300, nextDueDate: at(-1, 0) },
      { kind: 'ENROLLMENT', enrollmentId: 'e305', studentId: 's3', studentName: 'يوسف عمرو', studentCode: 'CT-0120', phone: '01203456789', packageName: 'المستوى 12 — Web & JS', subjectName: 'Web & JS', total: 1000, paid: 1000, remaining: 0, overdueCount: 0, overdueAmount: 0, dueTodayCount: 0, dueTodayAmount: 0, windowCount: 0, windowAmount: 0, nextDueDate: null },
    ].filter((d) => d.remaining > 0),
    groupRenewals: [
      { kind: 'GROUP', groupMemberId: 'gm_1', groupId: 'g50', groupName: 'Group 50 — Level 1', studentId: 's4', studentName: 'سلمى خالد', phone: '01004567890', feeAmount: 800, discountAmount: 0, feeType: 'MONTHLY', paid: 400, remaining: 400, paymentStatus: 'PARTIAL', nextRenewalDate: at(-2, 0) },
      { kind: 'GROUP', groupMemberId: 'gm_2', groupId: 'g102', groupName: 'Group 102 — Level 12', studentId: 's7', studentName: 'زياد حسن', phone: '01007890123', feeAmount: 1000, discountAmount: 100, feeType: 'MONTHLY', paid: 0, remaining: 900, paymentStatus: 'PENDING', nextRenewalDate: at(0, 0) },
    ],
    range: { from: null, to: null },
    totals: {
      enrollmentsRemaining: 800,
      enrollmentsCount: 2,
      groupRenewalsRemaining: 1300,
      groupRenewalsCount: 2,
      overdueAmount: 800,
      overdueStudents: 2,
      dueTodayAmount: 0,
      dueTodayCount: 0,
      windowAmount: 0,
      windowCount: 0,
    },
  };

  const renewalsReport = {
    months: 6,
    totals: { renewals: 9, amount: 8600 },
    monthly: Array.from({ length: 6 }, (_, i) => ({
      month: `2026-${String(7 + i).padStart(2, '0')}`,
      count: [1, 2, 1, 2, 2, 1][i],
      amount: [1000, 1900, 900, 1900, 1900, 1000][i],
    })),
    mrr: 1750,
    activeSubscriptions: 4,
    expiringIn7Days: 1,
    activeWithoutExpiry: 0,
  };

  let promises: any[] = [
    {
      id: 'pr_seed',
      companyId: 'c_mock_codetreps',
      studentId: 's5',
      studentName: 'عمر زياد',
      enrollmentId: 'e508',
      groupMemberId: null,
      amount: 300,
      promisedDate: at(-1, 0),
      status: 'OPEN',
      notes: 'وعد الأب بالسداد',
      createdAt: at(-2, 12),
    },
  ];

  const demoEvents = [
    {
      id: 'demo1',
      title: 'ديمو داي — Python للمبتدئين',
      scheduledAt: at(2, 16, 0),
      durationMinutes: 60,
      status: 'SCHEDULED',
      locationType: 'ONLINE',
      meetingLink: 'https://meet.maxp.online/demo-py',
      subjectName: 'Python',
      teacherName: 'محمود سالم',
      branchName: null,
      capacity: 20,
      totalAttendees: 12,
      attendedCount: 0,
      convertedCount: 0,
    },
    {
      id: 'demo2',
      title: 'ديمو داي — Scratch',
      scheduledAt: at(-4, 17, 0),
      durationMinutes: 60,
      status: 'COMPLETED',
      locationType: 'ONSITE',
      room: 'Hall A (8)',
      subjectName: 'Scratch',
      teacherName: 'مها حسن',
      branchName: 'فرع فؤاد',
      capacity: 15,
      totalAttendees: 10,
      attendedCount: 8,
      convertedCount: 2,
    },
  ];
  const demoAttendees: Record<string, any[]> = {
    demo1: [
      { id: 'da10', studentName: 'سلمى عادل', phone: '01001110010', attendanceStatus: 'REGISTERED', conversionStatus: 'PENDING' },
      { id: 'da11', studentName: 'عمر وليد', phone: '01001110011', attendanceStatus: 'REGISTERED', conversionStatus: 'PENDING' },
    ],
    demo2: [
      { id: 'da1', studentName: 'كريم سمير', phone: '01001110001', attendanceStatus: 'ATTENDED', conversionStatus: 'PENDING' },
      { id: 'da2', studentName: 'ملك هشام', phone: '01001110002', attendanceStatus: 'ATTENDED', conversionStatus: 'PENDING' },
      { id: 'da3', studentName: 'زياد طارق', phone: '01001110003', attendanceStatus: 'ATTENDED', conversionStatus: 'CONVERTED' },
      { id: 'da4', studentName: 'لينا محمود', phone: '01001110004', attendanceStatus: 'ATTENDED', conversionStatus: 'PENDING' },
      { id: 'da5', studentName: 'يوسف عادل', phone: '01001110005', attendanceStatus: 'ATTENDED', conversionStatus: 'PENDING' },
      { id: 'da6', studentName: 'جنى إبراهيم', phone: '01001110006', attendanceStatus: 'ATTENDED', conversionStatus: 'PENDING' },
      { id: 'da7', studentName: 'سارة نبيل', phone: '01001110007', attendanceStatus: 'ATTENDED', conversionStatus: 'CONVERTED' },
      { id: 'da8', studentName: 'أحمد فتحي', phone: '01001110008', attendanceStatus: 'ATTENDED', conversionStatus: 'PENDING' },
    ],
  };

  let opsIssues: any[] = [
    {
      id: 'iss1',
      title: 'شكوى من تأخر رد الاستقبال',
      description: 'ولي أمر اشتكى من عدم الرد على المكالمة',
      category: 'COMPLAINT',
      severity: 'HIGH',
      status: 'OPEN',
      studentName: 'وليد سمير',
      phone: '01009990001',
      createdAt: at(-1, 11),
      createdByName: 'سارة عادل',
    },
  ];

  let cashierShift: any = null;
  let currentUser: SessionUser | null = null;
  let loggedIn = false;

  const ok = (body: any): ApiResult => ({ ok: true, status: 200, body });
  const fail = (status: number, error: string): ApiResult => ({ ok: false, status, error });

  const handleRequest = (req: ApiRequest): ApiResult => {
    const m = req.method;
    const p = req.path;
    const q: any = req.params || {};
    const body: any = req.body || {};

    if (m === 'GET' && p === '/api/v1/education/sessions') {
      let rows = [...sessions];
      if (q.from) rows = rows.filter((s) => new Date(s.scheduledAt).getTime() >= new Date(q.from).getTime());
      if (q.to) rows = rows.filter((s) => new Date(s.scheduledAt).getTime() <= new Date(q.to).getTime());
      if (q.status) rows = rows.filter((s) => s.status === q.status);
      rows.sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime());
      return ok({ success: true, data: rows });
    }

    const confirm = p.match(/^\/api\/v1\/education\/sessions\/([^/]+)\/confirm$/);
    if (m === 'PUT' && confirm) {
      const s = sessions.find((x) => x.id === confirm[1]);
      if (!s) return fail(404, 'الحصة غير موجودة');
      if (s.status !== 'SCHEDULED') return fail(400, 'يمكن تأكيد الحصص المجدولة فقط');
      s.status = 'CONFIRMED';
      return ok({ success: true, data: s });
    }
    const cancel = p.match(/^\/api\/v1\/education\/sessions\/([^/]+)\/cancel$/);
    if (m === 'PUT' && cancel) {
      const s = sessions.find((x) => x.id === cancel[1]);
      if (!s) return fail(404, 'الحصة غير موجودة');
      if (s.status !== 'SCHEDULED') return fail(400, 'يمكن إلغاء الحصص المجدولة فقط');
      s.status = 'CANCELLED';
      return ok({ success: true, data: s });
    }

    if (m === 'GET' && p === '/api/v1/education/groups/rooms/live') {
      return ok({ success: true, data: roomsData });
    }
    if (m === 'POST' && /^\/api\/v1\/education\/groups\/[^/]+\/sessions$/.test(p)) {
      const groupId = p.split('/')[5];
      const s = sessions.find((x) => x.id === body.sessionId) || sessions.find((x) => x.groupId === groupId && x.status === 'SCHEDULED');
      if (s) {
        const list: any[] = Array.isArray(body.attendanceList) ? body.attendanceList : [];
        s.status = 'COMPLETED';
        s.presentCount = list.filter((a) => a.status === 'PRESENT').length;
        s.absentCount = list.filter((a) => a.status === 'ABSENT').length;
      }
      return ok({ success: true, data: { sessionId: body.sessionId || (s && s.id), message: 'تم تسجيل المحاضرة وتوثيق الحضور والغياب بنجاح' } });
    }

    const attGet = p.match(/^\/api\/v1\/education\/groups\/sessions\/([^/]+)\/attendance$/);
    if (m === 'GET' && attGet) {
      return ok({ success: true, data: Object.values(attendanceState[attGet[1]] || {}) });
    }
    const attCheckIn = p.match(/^\/api\/v1\/education\/groups\/sessions\/([^/]+)\/attendance\/check-in$/);
    if (m === 'POST' && attCheckIn) {
      const studentId = String(body.studentId || '').trim();
      if (!studentId) return fail(400, 'الطالب مطلوب');
      const bucket = (attendanceState[attCheckIn[1]] ||= {});
      const existing = bucket[studentId];
      if (existing?.checkInAt) {
        return ok({ success: true, data: existing, message: 'الطالب مسجل الدخول بالفعل' });
      }
      const row = existing
        ? Object.assign(existing, { checkInAt: new Date().toISOString() })
        : (bucket[studentId] = {
            studentId,
            status: 'PRESENT',
            checkInAt: new Date().toISOString(),
            checkOutAt: null,
            pickedUpBy: null,
          });
      return ok({ success: true, data: row, message: 'تم تسجيل دخول الطالب' });
    }
    const attCheckOut = p.match(/^\/api\/v1\/education\/groups\/sessions\/([^/]+)\/attendance\/check-out$/);
    if (m === 'POST' && attCheckOut) {
      const studentId = String(body.studentId || '').trim();
      const pickedUpBy = String(body.pickedUpBy || '').trim();
      const bucket = attendanceState[attCheckOut[1]] || {};
      const existing = bucket[studentId];
      if (!existing?.checkInAt) return fail(400, 'لم يتم تسجيل دخول الطالب بعد');
      if (pickedUpBy.length < 2) return fail(400, 'اسم مستلم الطفل مطلوب');
      if (!existing.checkOutAt) {
        existing.checkOutAt = new Date().toISOString();
        existing.pickedUpBy = pickedUpBy;
      }
      return ok({ success: true, data: existing, message: 'تم تسجيل خروج الطالب' });
    }

    if (m === 'GET' && p === '/api/v1/education/demo-day') {
      return ok({ success: true, data: demoEvents });
    }
    const demoGet = p.match(/^\/api\/v1\/education\/demo-day\/([^/]+)$/);
    if (m === 'GET' && demoGet) {
      const ev = demoEvents.find((e) => e.id === demoGet[1]);
      if (!ev) return fail(404, 'الفعالية غير موجودة');
      return ok({ success: true, data: { ...ev, attendees: demoAttendees[ev.id] || [] } });
    }
    if (m === 'GET' && p === '/api/v1/education/packages') {
      return ok({ success: true, data: mockPackages });
    }
    const convertAttendee = p.match(/^\/api\/v1\/education\/demo-day\/attendees\/([^/]+)\/convert$/);
    if (m === 'POST' && convertAttendee) {
      let attendee: any = null;
      let eventId = '';
      for (const [eid, list] of Object.entries(demoAttendees)) {
        const found = list.find((x) => x.id === convertAttendee[1]);
        if (found) {
          attendee = found;
          eventId = eid;
          break;
        }
      }
      if (!attendee) return fail(404, 'الحاضر غير موجود');
      if (String(attendee.conversionStatus || '').toUpperCase() === 'CONVERTED') {
        return fail(409, 'تم تحويل هذا الحاضر إلى طالب بالفعل');
      }
      const event = demoEvents.find((e) => e.id === eventId);
      const wasAttended = String(attendee.attendanceStatus || '').toUpperCase() === 'ATTENDED';
      attendee.attendanceStatus = 'ATTENDED';
      attendee.conversionStatus = 'CONVERTED';
      if (event) {
        if (!wasAttended) event.attendedCount = Number(event.attendedCount || 0) + 1;
        event.convertedCount = Number(event.convertedCount || 0) + 1;
      }
      const code = `CT-0${320 + Math.floor(Math.random() * 60)}`;
      return ok({
        success: true,
        message: 'تم تحويل العميل المحتمل إلى طالب بنجاح',
        data: {
          student: { id: `s_${Date.now()}`, code, firstName: attendee.studentName },
          enrollment: body.packageId ? { id: `e_${Date.now()}` } : null,
          groupMember: null,
          credentials: null,
        },
      });
    }

    if (m === 'GET' && p === '/api/v1/education/groups/ops-issues') {
      const status = String(q.status || 'OPEN').toUpperCase();
      const studentId = String(q.studentId || '').trim();
      let rows = status === 'ALL' ? opsIssues : opsIssues.filter((x) => x.status === status);
      if (studentId) rows = rows.filter((x) => x.studentId === studentId);
      return ok({ success: true, data: rows });
    }
    if (m === 'POST' && p === '/api/v1/education/groups/ops-issues') {
      const title = String(body.title || '').trim();
      if (!title) return fail(400, 'العنوان مطلوب');
      const studentId = body.studentId ? String(body.studentId).trim() : '';
      const student = studentId ? students.find((s) => s.id === studentId) : null;
      if (studentId && !student) return fail(400, 'الطالب غير موجود');
      const created = {
        id: `iss_${Date.now()}`,
        title,
        description: body.description || null,
        category: String(body.category || 'NOTE').toUpperCase(),
        severity: String(body.severity || 'MEDIUM').toUpperCase(),
        status: 'OPEN',
        studentId: student?.id || null,
        studentName: student
          ? `${student.firstName || ''} ${student.lastName || ''}`.trim()
          : body.studentName || null,
        phone: student ? student.phone || student.customer?.phone || body.phone || null : body.phone || null,
        createdAt: new Date().toISOString(),
        createdByName: 'سارة عادل',
      };
      opsIssues = [created, ...opsIssues];
      return ok({ success: true, data: created, message: 'تم تسجيل الملاحظة' });
    }
    const issuePatch = p.match(/^\/api\/v1\/education\/groups\/ops-issues\/([^/]+)$/);
    if (m === 'PATCH' && issuePatch) {
      const target = opsIssues.find((x) => x.id === issuePatch[1]);
      if (!target) return fail(404, 'الملاحظة غير موجودة');
      if (body.status) target.status = String(body.status).toUpperCase();
      if (body.resolutionNote !== undefined) target.resolutionNote = body.resolutionNote;
      target.updatedAt = new Date().toISOString();
      return ok({ success: true, data: target, message: 'تم تحديث الملاحظة' });
    }

    const remindGroupMatch = p.match(/^\/api\/v1\/education\/groups\/([^/]+)\/remind-due$/);
    if (m === 'POST' && remindGroupMatch) {
      return ok({
        success: true,
        message: 'تم إرسال 1 تذكير',
        data: { requested: 1, sent: 1, skippedNoPhone: 0, skippedRecent: 0, failures: [] },
      });
    }

    const groupGet = p.match(/^\/api\/v1\/education\/groups\/([^/]+)$/);
    if (m === 'GET' && groupGet) {
      const g = groups[groupGet[1]];
      return g ? ok({ success: true, data: g }) : fail(404, 'المجموعة غير موجودة');
    }

    if (m === 'GET' && p === '/api/v1/education/teachers') {
      return ok({ success: true, data: mockTeachers });
    }
    const reassign = p.match(/^\/api\/v1\/education\/sessions\/([^/]+)\/reassign-teacher$/);
    if (m === 'POST' && reassign) {
      const teacher = mockTeachers.find((t) => t.id === body.teacherId && t.isActive);
      if (!teacher) return fail(400, 'المدرس البديل غير موجود أو غير نشط');
      const target = sessions.find((s) => s.id === reassign[1]);
      if (!target) return fail(404, 'الحصة غير موجودة');
      if (target.sessionType === 'GROUP' && target.status === 'COMPLETED') {
        return fail(409, 'لا يمكن تغيير مدرس حصة مكتملة');
      }
      if (target.sessionType !== 'GROUP' && target.status !== 'SCHEDULED') {
        return fail(409, 'يمكن تغيير مدرس الحصة المجدولة فقط');
      }
      if (target.teacher?.id === teacher.id) {
        return ok({ success: true, data: { id: target.id, teacherId: teacher.id, teacherName: teacher.name }, message: 'نفس المدرس مسند بالفعل' });
      }
      target.teacher = { id: teacher.id, name: teacher.name };
      return ok({
        success: true,
        data: { id: target.id, teacherId: teacher.id, teacherName: teacher.name },
        message: `تم إسناد ${teacher.name} بديلًا لهذه الحصة`,
      });
    }

    if (m === 'GET' && p === '/api/v1/education/students') {
      const search = String(q.search || '').trim().toLowerCase();
      let rows = students;
      if (search) {
        rows = rows.filter((s) =>
          [s.firstName, s.lastName, s.code, s.phone, s.customer.phone, s.customer.firstName]
            .join(' ')
            .toLowerCase()
            .includes(search)
        );
      }
      const page = Math.max(1, Number(q.page) || 1);
      const pageSize = Math.max(1, Number(q.pageSize) || 20);
      const slice = rows.slice((page - 1) * pageSize, page * pageSize);
      return ok({
        success: true,
        data: slice,
        items: slice,
        total: rows.length,
        totalAll: students.length,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(rows.length / pageSize)),
      });
    }
    if (m === 'POST' && p === '/api/v1/education/students') {
      const firstName = String(body.firstName || '').trim();
      if (!firstName) return fail(400, 'اسم الطالب مطلوب');
      const stamp = Date.now();
      const created = {
        id: `s_${stamp}`,
        code: `CT-0${210 + students.length}`,
        firstName,
        lastName: String(body.lastName || '').trim(),
        age: null,
        grade: body.grade || null,
        phone: body.phone || null,
        isActive: true,
        currentLevel: null,
        notes: body.notes || null,
        createdAt: new Date().toISOString(),
        customer: {
          id: `cust_${stamp}`,
          firstName: String(body.guardianName || '').trim(),
          lastName: '',
          phone: String(body.guardianPhone || ''),
          phone2: null,
          email: null,
        },
        enrollments: [],
      };
      students.unshift(created);
      return ok({ success: true, data: { ...created, credentials: { email: null } } });
    }

    if (m === 'GET' && p === '/api/v1/education/finance/payments/summary') {
      return ok({ success: true, data: summary });
    }
    if (m === 'GET' && p === '/api/v1/education/finance/payments') {
      const search = String(q.q || '').trim().toLowerCase();
      let rows = payments;
      if (search) rows = rows.filter((x) => `${x.studentName} ${x.receiptNumber} ${x.paymentNumber}`.toLowerCase().includes(search));
      if (q.from) rows = rows.filter((x) => new Date(x.paidAt).getTime() >= new Date(q.from).getTime());
      if (q.to) rows = rows.filter((x) => new Date(x.paidAt).getTime() <= new Date(q.to).getTime());
      const page = Math.max(1, Number(q.page) || 1);
      const limit = Math.max(1, Number(q.limit) || 25);
      const slice = rows.slice((page - 1) * limit, page * limit);
      return ok({ success: true, data: slice, pagination: { total: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)) } });
    }
    if (m === 'POST' && p === '/api/v1/education/finance/payments') {
      const amount = Number(body.amount) || 0;
      if (amount <= 0) return fail(400, 'المبلغ غير صحيح');
      const created = {
        id: `pay_${Date.now()}`,
        paymentNumber: `EDU-PAY-202612-${String(payments.length + 12).padStart(4, '0')}`,
        receiptNumber: String(1042 + payments.length),
        studentName:
          (dues.enrollments.find((e) => e.enrollmentId === body.enrollmentId)?.studentName ||
            dues.groupRenewals.find((g) => g.groupMemberId === body.groupMemberId)?.studentName) ||
          'طالب',
        amount,
        method: String(body.method || 'CASH').toUpperCase(),
        source: 'ADMIN',
        status: 'COMPLETED',
        paidAt: new Date().toISOString(),
        cashierName: 'سارة عادل',
      };
      payments = [created, ...payments];
      if (body.enrollmentId) {
        const d = dues.enrollments.find((e) => e.enrollmentId === body.enrollmentId);
        if (d) {
          d.paid += amount;
          d.remaining = Math.max(0, d.remaining - amount);
          d.overdueAmount = Math.max(0, d.overdueAmount - amount);
        }
      }
      if (body.groupMemberId) {
        const g = dues.groupRenewals.find((x) => x.groupMemberId === body.groupMemberId);
        if (g) {
          g.paid += amount;
          g.remaining = Math.max(0, g.remaining - amount);
        }
      }
      return ok({ success: true, data: created });
    }
    if (m === 'GET' && p === '/api/v1/education/finance/dues') {
      return ok({ success: true, data: dues });
    }
    if (m === 'GET' && p === '/api/v1/education/finance/promises') {
      const status = String(q.status || 'OPEN').toUpperCase();
      const todayMs = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
      const rows = status === 'ALL' ? promises : promises.filter((x) => x.status === status);
      return ok({
        success: true,
        data: rows.map((x) => ({
          ...x,
          isOverdue: x.status === 'OPEN' && new Date(x.promisedDate).getTime() < todayMs,
        })),
      });
    }
    if (m === 'POST' && p === '/api/v1/education/finance/promises') {
      const amount = Number(body.amount) || 0;
      if (amount <= 0) return fail(400, 'المبلغ غير صحيح');
      if (Boolean(body.enrollmentId) === Boolean(body.groupMemberId)) {
        return fail(400, 'حدد الاشتراك أو عضوية المجموعة (واحد فقط)');
      }
      if (!body.promisedDate || Number.isNaN(new Date(body.promisedDate).getTime())) {
        return fail(400, 'تاريخ الوعد غير صالح');
      }
      let studentName = 'طالب';
      let studentId: string | null = null;
      if (body.enrollmentId) {
        const d = dues.enrollments.find((e: any) => e.enrollmentId === body.enrollmentId);
        if (!d) return fail(404, 'الاشتراك غير موجود');
        studentName = d.studentName;
        studentId = d.studentId;
      } else {
        const g = dues.groupRenewals.find((x: any) => x.groupMemberId === body.groupMemberId);
        if (!g) return fail(404, 'عضوية المجموعة غير موجودة');
        studentName = g.studentName;
        studentId = g.studentId;
      }
      const created = {
        id: `pr_${Date.now()}`,
        companyId: 'c_mock_codetreps',
        studentId,
        studentName,
        enrollmentId: body.enrollmentId || null,
        groupMemberId: body.groupMemberId || null,
        amount,
        promisedDate: new Date(body.promisedDate).toISOString(),
        status: 'OPEN',
        notes: body.notes || null,
        createdAt: new Date().toISOString(),
        isOverdue: false,
      };
      promises = [created, ...promises];
      return ok({ success: true, data: created, message: 'تم تسجيل وعد السداد' });
    }
    const promisePatch = p.match(/^\/api\/v1\/education\/finance\/promises\/([^/]+)$/);
    if (m === 'PATCH' && promisePatch) {
      const target = promises.find((x) => x.id === promisePatch[1]);
      if (!target) return fail(404, 'وعد السداد غير موجود');
      const status = String(body.status || '').toUpperCase();
      if (!['OPEN', 'KEPT', 'BROKEN', 'CANCELLED'].includes(status)) {
        return fail(400, 'حالة وعد السداد غير صالحة');
      }
      target.status = status;
      return ok({ success: true, data: target, message: 'تم تحديث وعد السداد' });
    }
    if (m === 'GET' && p === '/api/v1/education/finance/shifts/current') {
      if (!cashierShift || cashierShift.status !== 'OPEN') {
        return ok({ success: true, data: { shift: null, live: null } });
      }
      const todayCash = payments
        .filter((x) => x.status === 'COMPLETED' && x.method === 'CASH' && new Date(x.paidAt).toDateString() === new Date().toDateString())
        .reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
      return ok({
        success: true,
        data: {
          shift: cashierShift,
          live: { collected: todayCash, reversed: 0, net: todayCash, expected: (Number(cashierShift.openingBalance) || 0) + todayCash },
        },
      });
    }
    if (m === 'POST' && p === '/api/v1/education/finance/shifts/open') {
      if (cashierShift && cashierShift.status === 'OPEN') return fail(409, 'يوجد شيفت مفتوح بالفعل لهذا الكاشير');
      const openingBalance = Number(body.openingBalance) || 0;
      if (openingBalance < 0) return fail(400, 'رصيد الافتتاح غير صالح');
      cashierShift = {
        id: `shift_${Date.now()}`,
        companyId: 'c_mock_codetreps',
        cashierId: 'u_mock_1',
        cashierName: 'سارة عادل',
        status: 'OPEN',
        openedAt: new Date().toISOString(),
        openingBalance,
      };
      return ok({ success: true, data: cashierShift });
    }
    const shiftClose = p.match(/^\/api\/v1\/education\/finance\/shifts\/([^/]+)\/close$/);
    if (m === 'POST' && shiftClose) {
      if (!cashierShift || cashierShift.id !== shiftClose[1]) return fail(404, 'الشيفت غير موجود');
      if (cashierShift.status === 'CLOSED') return fail(409, 'الشيفت مغلق بالفعل');
      const todayCash = payments
        .filter((x) => x.status === 'COMPLETED' && x.method === 'CASH' && new Date(x.paidAt).toDateString() === new Date().toDateString())
        .reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
      const expectedCash = (Number(cashierShift.openingBalance) || 0) + todayCash;
      const closingBalance = Number(body.closingBalance) || 0;
      if (closingBalance < 0) return fail(400, 'رصيد الإغلاق غير صالح');
      const difference = Math.round((closingBalance - expectedCash) * 100) / 100;
      cashierShift = {
        ...cashierShift,
        status: 'CLOSED',
        closedAt: new Date().toISOString(),
        closingBalance,
        expectedCash,
        difference,
        notes: body.notes || null,
      };
      return ok({ success: true, data: cashierShift, reconciliation: null });
    }
    if (m === 'POST' && p === '/api/v1/education/finance/statement-due/notify') {
      const studentId = String(body.studentId || '');
      const dueRow = dues.enrollments.find((e: any) => e.studentId === studentId);
      if (!dueRow) return fail(404, 'لا يوجد مبلغ متبقي على هذا الطالب');
      return ok({ success: true, data: { detected: 1, sent: 1, skipped: 0, failed: 0, items: [] } });
    }
    if (m === 'GET' && p === '/api/v1/education/finance/absence-alerts') {
      return ok({
        success: true,
        data: [
          {
            studentId: 's2',
            studentName: 'ملك أحمد',
            studentPhone: '01102345678',
            parentName: 'أحمد الأب',
            parentPhone: '01102345678',
            groupName: 'Group 50 — Level 1',
            streak: 3,
            lastSessionAt: at(-3, 17),
            threshold: 3,
            windowDays: 45,
          },
        ],
      });
    }
    if (m === 'GET' && p === '/api/v1/education/enrollments/renewals-report') {
      return ok({ success: true, data: renewalsReport });
    }

    return fail(404, `Mock: مسار غير معروف (${m} ${p})`);
  };

  const statusListeners = new Set<(data: any) => void>();

  window.maxpOps = {
    login: async (input: LoginInput): Promise<LoginResult> => {
      await new Promise((r) => setTimeout(r, 250));
      if (!input.email.trim() || !input.password.trim()) return { success: false, error: 'بيانات الدخول غير صحيحة' };
      currentUser = makeUser(!input.email.toLowerCase().includes('noeducation'));
      loggedIn = true;
      return { success: true, user: currentUser };
    },
    logout: async () => {
      loggedIn = false;
      currentUser = null;
      return true;
    },
    getAuthState: async (): Promise<AuthState> => ({
      isLoggedIn: loggedIn,
      user: currentUser,
      serverUrl: 'https://maxp.online',
    }),
    request: async (req: ApiRequest): Promise<ApiResult> => {
      await new Promise((r) => setTimeout(r, 180));
      if (!loggedIn) return fail(401, 'انتهت الجلسة، سجّل الدخول مرة أخرى');
      return handleRequest(req);
    },
    getVersion: async () => '1.10.0-dev',
    windowMinimize: async () => true,
    windowToggleMaximize: async () => false,
    windowClose: async () => true,
    windowIsMaximized: async () => false,
    checkForUpdates: async () => ({ success: true }),
    quitAndInstallUpdate: async () => {},
    onUpdateStatus: (cb) => {
      statusListeners.add(cb);
      return () => statusListeners.delete(cb);
    },
    saveCsv: async ({ filename, content }) => {
      try {
        const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || 'report.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return { success: true, path: filename || 'report.csv' };
      } catch (err: any) {
        return { success: false, error: err?.message || 'تعذر حفظ الملف' };
      }
    },
    // PDF rendering is a native Electron capability; the browser mock only acknowledges the action.
    savePdf: async ({ filename }) => ({ success: true, path: filename || 'education-ops-report.pdf' }),
  };

  void dayStart;
  void dayEnd;
}
