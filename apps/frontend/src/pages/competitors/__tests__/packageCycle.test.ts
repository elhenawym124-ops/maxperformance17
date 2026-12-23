import { packageCycleLabel } from '../packageCycle';

describe('packageCycleLabel', () => {
  it('reads the cycle from the JSON string the API returns', () => {
    expect(packageCycleLabel('{"cycle":"one_time"}')).toBe('دفعة واحدة');
    expect(packageCycleLabel('{"cycle":"yearly"}')).toBe('سنوي');
    expect(packageCycleLabel('{"cycle":"monthly"}')).toBe('شهري');
  });

  it('reads the cycle from an object', () => {
    expect(packageCycleLabel({ cycle: 'yearly' })).toBe('سنوي');
  });

  it('does not claim a cycle that was never saved', () => {
    for (const metadata of [null, undefined, {}, 'not json', 'null', '{"cycle":"weekly"}']) {
      expect(packageCycleLabel(metadata)).toBe('-');
    }
  });
});
