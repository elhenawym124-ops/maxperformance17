/**
 * وصف مكان الديمو داي في رسائل أولياء الأمور.
 * القاعة بتتخزن أحيانًا نفس اسم الفرع، فما ينفعش يطلع «فرع جليم — فرع جليم».
 */

jest.mock('../../services/sharedDatabase', () => ({
  getSharedPrismaClient: jest.fn(() => ({})),
  safeQuery: jest.fn((fn) => fn()),
}));

const { buildDemoDayLocationLabel } = require('../../services/educationNotificationService');

describe('buildDemoDayLocationLabel', () => {
  it('does not repeat the branch name when the room equals it', () => {
    expect(buildDemoDayLocationLabel({ branchName: 'فرع جليم', room: 'فرع جليم' })).toBe('فرع جليم');
  });

  it('keeps branch and room when they differ', () => {
    expect(buildDemoDayLocationLabel({ branchName: 'فرع جليم', room: 'قاعة 1' })).toBe('فرع جليم — قاعة 1');
  });

  it('prefers the classroom name over the free-text room', () => {
    expect(buildDemoDayLocationLabel({ branchName: 'فرع جليم', classroomName: 'معمل البرمجة', room: 'فرع جليم' }))
      .toBe('فرع جليم — معمل البرمجة');
  });

  it('uses the meeting link for online events', () => {
    expect(buildDemoDayLocationLabel({ locationType: 'ONLINE', meetingLink: 'https://zoom.us/j/1' })).toBe('https://zoom.us/j/1');
    expect(buildDemoDayLocationLabel({ locationType: 'ONLINE', meetingLink: null })).toContain('أونلاين');
  });

  it('falls back to the center when nothing is set', () => {
    expect(buildDemoDayLocationLabel({ locationType: 'OFFLINE' })).toBe('مقر المركز الرئيسي');
    expect(buildDemoDayLocationLabel(null)).toBe('');
  });
});
