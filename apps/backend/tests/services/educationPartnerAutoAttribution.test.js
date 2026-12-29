const { refFromUrl, pickCandidates, autoAttributeStudents } = require('../../services/educationPartners/autoAttribution');

const partners = [
  { id: 'p1', code: 'NOOR12', couponId: 'c1', isActive: true },
  { id: 'p2', code: 'ALI9', couponId: null, isActive: true },
  { id: 'p3', code: 'OFF1', couponId: 'c3', isActive: false },
];

describe('education partner automatic linking', () => {
  test('reads the partner code from a booking address', () => {
    expect(refFromUrl('https://x.maxp.online/education/demo/abc?ref=noor12&utm_source=partner')).toBe('NOOR12');
    expect(refFromUrl('/education/demo/abc?utm_source=a&ref=ALI9')).toBe('ALI9');
    expect(refFromUrl('https://x.maxp.online/education/demo/abc')).toBeNull();
    expect(refFromUrl(null)).toBeNull();
  });

  test('a partner code use links the student from the payment that came with it', () => {
    const paid = new Date('2026-12-10T09:00:00Z');
    const out = pickCandidates({
      partners,
      redemptions: [{ studentId: 's1', couponId: 'c1', paymentId: 'pay1', createdAt: new Date('2026-12-10T09:00:05Z') }],
      paymentsById: new Map([['pay1', { paidAt: paid }]]),
    });
    expect(out).toEqual([{ studentId: 's1', partnerId: 'p1', at: paid, channel: 'COUPON' }]);
  });

  test('a converted booking from the partner link links the student from the booking day', () => {
    const at = new Date('2026-12-01T10:00:00Z');
    const out = pickCandidates({
      partners,
      attendees: [{ convertedStudentId: 's2', landingUrl: 'https://x/education/demo/d1?ref=ali9', createdAt: at }],
    });
    expect(out).toEqual([{ studentId: 's2', partnerId: 'p2', at, channel: 'LINK' }]);
  });

  test('the earliest trace wins; linked students, paused partners and unknown codes are left alone', () => {
    const out = pickCandidates({
      partners,
      redemptions: [
        { studentId: 's3', couponId: 'c1', paymentId: null, createdAt: new Date('2026-12-20') },
        { studentId: 's4', couponId: 'c1', paymentId: null, createdAt: new Date('2026-12-20') },
        { studentId: 's5', couponId: 'c3', paymentId: null, createdAt: new Date('2026-12-20') },
      ],
      attendees: [
        { convertedStudentId: 's3', landingUrl: '?ref=ALI9', createdAt: new Date('2026-12-02') },
        { convertedStudentId: 's6', landingUrl: '?ref=NOPE', createdAt: new Date('2026-12-02') },
      ],
      linkedStudentIds: new Set(['s4']),
    });
    expect(out).toEqual([{ studentId: 's3', partnerId: 'p2', at: new Date('2026-12-02'), channel: 'LINK' }]);
  });

  test('a student staff took off a partner is not linked again', async () => {
    const created = [];
    const tx = {
      educationPartnerStudent: { findMany: async () => [], createMany: async ({ data }) => { created.push(...data); return { count: data.length }; } },
      educationCouponRedemption: { findMany: async () => ['kept', 'removed'].map((studentId) => ({ studentId, couponId: 'c1', paymentId: null, createdAt: new Date('2026-12-10') })) },
      educationDemoAttendee: { findMany: async () => [] },
      educationPayment: { findMany: async () => [] },
      educationStudent: { findMany: async ({ where }) => where.id.in.map((id) => ({ id })) },
      educationPartnerAttributionLog: {
        findMany: async ({ where }) => { expect(where.toPartnerId).toBeNull(); return [{ studentId: 'removed' }]; },
        createMany: async () => ({}),
      },
    };
    expect(await autoAttributeStudents(tx, 'co1', partners)).toBe(1);
    expect(created.map((r) => r.studentId)).toEqual(['kept']);
  });
});
