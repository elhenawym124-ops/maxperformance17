import { educationScopeConfig } from "../educationScope";

/**
 * قالب «لينك موقع الديمو داي» لازم يظهر في مركز القوالب ضمن تبويب الديمو داي
 * وبنص افتراضي فيه متغيّر {{locationLink}} اللي بيتبعت للحضور المؤكدين.
 */
const scheduleRows = [
  {
    id: 'education_demo_day_location',
    eventType: 'education_demo_day_location',
    enabled: true,
    activeChannel: 'AUTO',
    delayValue: 0,
    delayUnit: 'HOURS',
    label: 'لينك موقع الديمو داي',
    trigger: 'إرسال رابط الموقع يدويًا للحضور المؤكدين',
    category: 'demoday',
  },
];

const api = {
  get: async (url: string) => {
    if (url.includes('/education/notifications/schedule')) return { data: { success: true, data: scheduleRows } };
    return { data: { success: true, templates: [] } };
  },
  put: async () => ({ data: { success: true } }),
  post: async () => ({ data: { success: true } }),
};

describe('educationScope — demo day location link template', () => {
  it('lists the location event with its demoday category and link variable', async () => {
    const rows = await educationScopeConfig.loadEvents(api as never);
    const row = rows.find((r) => r.code === 'education_demo_day_location');

    expect(row).toBeDefined();
    expect(row?.statusType).toBe('demoday');
    expect(row?.name).toBe('لينك موقع الديمو داي');
    expect(row?.template?.content).toContain('{{locationLink}}');
    expect(row?.template?.content).toContain('{{eventLocation}}');
    expect(educationScopeConfig.variables.some((v) => v.var === '{{locationLink}}')).toBe(true);
  });
});
