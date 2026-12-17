export type DeviceType = 'OFFICE' | 'PERSONAL';

export interface ShiftLockInput {
  deviceType: DeviceType;
  nowIso: string;
  scheduledEndAtIso: string | null;
  isOvertimeActive?: boolean;
  overtimeUntilIso?: string | null;
  manualShiftEnded?: boolean;
}

export interface ShiftLockResult {
  locked: boolean;
  reason: 'OFFICE' | 'NO_SCHEDULE' | 'BEFORE_END' | 'OVERTIME' | 'MANUAL_ENDED' | 'AFTER_END' | 'BAD_INPUT';
}

export function computeShiftLock(i: ShiftLockInput): ShiftLockResult {
  if (!i || typeof i !== 'object') {
    return { locked: false, reason: 'BAD_INPUT' };
  }

  if (i.deviceType !== 'OFFICE' && i.deviceType !== 'PERSONAL') {
    return { locked: false, reason: 'BAD_INPUT' };
  }

  // OFFICE devices are never auto-locked by shift schedule
  if (i.deviceType === 'OFFICE') {
    return { locked: false, reason: 'OFFICE' };
  }

  // PERSONAL device logic:
  // 1. Active approved overtime keeps the device unlocked
  if (i.isOvertimeActive === true) {
    return { locked: false, reason: 'OVERTIME' };
  }

  // 2. Validate nowIso
  if (typeof i.nowIso !== 'string' || !i.nowIso.trim()) {
    return { locked: false, reason: 'BAD_INPUT' };
  }

  const nowTime = Date.parse(i.nowIso);
  if (isNaN(nowTime)) {
    return { locked: false, reason: 'BAD_INPUT' };
  }

  // 3. Approved extra-shift window keeps the personal device unlocked until it ends
  if (i.overtimeUntilIso) {
    const untilTime = Date.parse(i.overtimeUntilIso);
    if (!isNaN(untilTime) && nowTime < untilTime) {
      return { locked: false, reason: 'OVERTIME' };
    }
  }

  // 4. Manual shift ended (only wins when no approved overtime window is active)
  if (i.manualShiftEnded === true) {
    return { locked: true, reason: 'MANUAL_ENDED' };
  }

  // 5. Missing schedule (null / undefined)
  if (i.scheduledEndAtIso === null || i.scheduledEndAtIso === undefined) {
    return { locked: false, reason: 'NO_SCHEDULE' };
  }

  if (typeof i.scheduledEndAtIso !== 'string' || !i.scheduledEndAtIso.trim()) {
    return { locked: false, reason: 'BAD_INPUT' };
  }

  const endTime = Date.parse(i.scheduledEndAtIso);
  if (isNaN(endTime)) {
    return { locked: false, reason: 'BAD_INPUT' };
  }

  // 6. Check if current time has reached or passed scheduled shift end
  if (nowTime >= endTime) {
    return { locked: true, reason: 'AFTER_END' };
  }

  return { locked: false, reason: 'BEFORE_END' };
}
