import React, { useState } from 'react';
import type { ScheduleChanges, ScheduleItem } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { DAY_OPTIONS } from './timetable';

export interface EditScheduleDialogProps {
  item: ScheduleItem | null;
  onClose: () => void;
  onSave: (changes: ScheduleChanges) => Promise<boolean>;
}

const EditForm: React.FC<EditScheduleDialogProps & { item: ScheduleItem }> = ({ item, onClose, onSave }) => {
  const initialTime = item.targetTime ?? '';
  const initialDay = item.dayOfWeek ?? '';
  const initialMinutes = item.intervalMinutes != null ? String(item.intervalMinutes) : '';
  const initialThreshold = item.threshold != null ? String(item.threshold) : '';
  const initialInstruction = item.instruction ?? '';
  const [targetTime, setTargetTime] = useState(initialTime);
  const [dayOfWeek, setDayOfWeek] = useState(initialDay);
  const [intervalMinutes, setIntervalMinutes] = useState(initialMinutes);
  const [threshold, setThreshold] = useState(initialThreshold);
  const [instruction, setInstruction] = useState(initialInstruction);
  const [saving, setSaving] = useState(false);

  const hasTime = item.scheduleType === 'DAILY' || item.scheduleType === 'WEEKLY';
  const incomplete =
    (hasTime && !targetTime) ||
    (item.scheduleType === 'INTERVAL' && intervalMinutes !== initialMinutes && !(Number(intervalMinutes) >= 15)) ||
    (Boolean(initialInstruction.trim()) && !instruction.trim());

  const save = async () => {
    if (saving || incomplete) return;
    const changes: ScheduleChanges = {};
    if (hasTime && targetTime !== initialTime) changes.targetTime = targetTime;
    if (item.scheduleType === 'WEEKLY' && dayOfWeek !== initialDay) changes.dayOfWeek = dayOfWeek;
    if (item.scheduleType === 'INTERVAL' && intervalMinutes !== initialMinutes) changes.intervalMinutes = Number(intervalMinutes);
    if (item.scheduleType === 'EVENT' && threshold !== initialThreshold) changes.threshold = threshold ? Number(threshold) : null;
    if (instruction.trim() !== initialInstruction.trim()) changes.instruction = instruction.trim();
    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    if (await onSave(changes)) onClose();
    else setSaving(false);
  };

  return (
    <div className="space-y-3.5 p-4">
      {item.scheduleType === 'WEEKLY' && (
        <div>
          <label htmlFor="edit-schedule-day" className="mb-1 block text-[12px] font-medium text-foreground">
            اليوم
          </label>
          <select
            id="edit-schedule-day"
            value={dayOfWeek}
            onChange={(e) => setDayOfWeek(e.target.value)}
            className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-sm text-foreground"
          >
            {!initialDay && <option value="" />}
            {DAY_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {hasTime && (
        <div>
          <label htmlFor="edit-schedule-time" className="mb-1 block text-[12px] font-medium text-foreground">
            الساعة (بتوقيت القاهرة)
          </label>
          <input
            id="edit-schedule-time"
            type="time"
            value={targetTime}
            onChange={(e) => setTargetTime(e.target.value)}
            className="h-9 w-40 rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
          />
        </div>
      )}

      {item.scheduleType === 'INTERVAL' && (
        <div>
          <label htmlFor="edit-schedule-minutes" className="mb-1 block text-[12px] font-medium text-foreground">
            كل كم دقيقة
          </label>
          <input
            id="edit-schedule-minutes"
            type="number"
            min={15}
            value={intervalMinutes}
            onChange={(e) => setIntervalMinutes(e.target.value)}
            className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
          />
        </div>
      )}

      {item.scheduleType === 'EVENT' && (
        <div>
          <label htmlFor="edit-schedule-threshold" className="mb-1 block text-[12px] font-medium text-foreground">
            الحد / القيمة
          </label>
          <input
            id="edit-schedule-threshold"
            type="number"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
          />
        </div>
      )}

      <div>
        <label htmlFor="edit-schedule-instruction" className="mb-1 block text-[12px] font-medium text-foreground">
          المطلوب
        </label>
        <textarea
          id="edit-schedule-instruction"
          rows={3}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          className="w-full rounded-lg border border-border/70 bg-surface p-2.5 text-sm text-foreground focus:border-petrol focus:outline-none"
        />
      </div>

      <div className="flex justify-end gap-2">
        <Button size="md" variant="ghost" onClick={onClose}>
          إلغاء
        </Button>
        <Button size="md" disabled={saving || incomplete} onClick={() => void save()}>
          {saving ? 'جارٍ الحفظ…' : 'حفظ'}
        </Button>
      </div>
    </div>
  );
};

export const EditScheduleDialog: React.FC<EditScheduleDialogProps> = ({ item, onClose, onSave }) => (
  <Dialog open={item !== null} onClose={onClose} title="تعديل المهمة" className="max-w-lg">
    {item && <EditForm key={`${item.source}:${item.id}`} item={item} onClose={onClose} onSave={onSave} />}
  </Dialog>
);
