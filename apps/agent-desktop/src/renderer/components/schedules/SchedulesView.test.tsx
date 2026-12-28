import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AgentRecord, ScheduleItem } from '@shared/contract';
import { SchedulesView } from './SchedulesView';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn() } }));

const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const tracking: ScheduleItem = {
  source: 'agent', id: 's1', agentId: 'a1', taskType: 'COMPETITOR', instruction: 'راجع أسعار المنافسين', scheduleType: 'DAILY', targetTime: '09:00',
  enabled: true, nextRunAt: soon(5), lastRunAt: soon(-19), lastResult: 'السعر نزل',
};
const broadcast: ScheduleItem = {
  source: 'broadcast', id: 'b1', agentId: null, taskType: 'BROADCAST_MESSENGER', instruction: 'أهلًا', scheduleType: 'DAILY', targetTime: '20:00',
  enabled: true, nextRunAt: soon(2), lastRunAt: null, maxRecipients: 240,
};
let schedules: ScheduleItem[];
const list = vi.fn(async () => ({ success: true, schedules }));
const setEnabled = vi.fn();
const run = vi.fn();
const update = vi.fn();
const remove = vi.fn();
const onAsk = vi.fn();

beforeEach(() => {
  schedules = [tracking, broadcast];
  vi.clearAllMocks();
  setEnabled.mockResolvedValue({ success: true });
  run.mockResolvedValue({ success: true });
  update.mockResolvedValue({ success: true });
  remove.mockResolvedValue({ success: true });
  Object.assign(window, { electronAPI: { schedules: { list, setEnabled, run, update, remove }, window: { isMaximized: async () => false } } });
});
afterEach(() => vi.useRealTimers());

const open = async () => {
  render(<SchedulesView agents={[{ id: 'a1', name: 'عباس', role: 'X' } as AgentRecord]} onAsk={onAsk} />);
  await screen.findByRole('switch', { name: 'إيقاف متابعة المنافسين' });
};
const details = () => within(screen.getByRole('complementary', { name: 'تفاصيل المهمة' }));

it('opens on what runs soonest, and never offers to send a broadcast by hand', async () => {
  await open();
  expect(details().getByText('رسائل ماسنجر الجماعية')).toBeInTheDocument();
  expect(details().getByText(/240/)).toBeInTheDocument();
  expect(details().queryByRole('button', { name: 'تشغيل الآن' })).toBeNull();
  expect(details().queryByRole('button', { name: 'تعديل' })).toBeNull();
  expect(details().queryByRole('button', { name: 'حذف' })).toBeNull();
});

it('pauses one and reads its new state from the server', async () => {
  await open();
  schedules = [{ ...tracking, enabled: false, nextRunAt: null }, broadcast];
  fireEvent.click(screen.getByRole('switch', { name: 'إيقاف متابعة المنافسين' }));
  expect(setEnabled).toHaveBeenCalledWith('agent', 's1', false);
  expect(await screen.findByRole('switch', { name: 'تشغيل متابعة المنافسين' })).not.toBeChecked();
  expect(screen.getByText('متوقفة')).toBeInTheDocument();
});

it('waits for a run started by hand, then shows what it said', async () => {
  await open();
  fireEvent.click(screen.getByText('متابعة المنافسين'));
  expect(details().getByText('السعر نزل')).toBeInTheDocument();
  vi.useFakeTimers();
  await act(async () => fireEvent.click(details().getByRole('button', { name: 'تشغيل الآن' })));
  expect(run).toHaveBeenCalledWith('agent', 's1');
  expect(screen.getByText('يعمل الآن')).toBeInTheDocument();
  expect(details().getByRole('button', { name: 'تشغيل الآن' })).toBeDisabled();

  await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
  expect(screen.getByText('يعمل الآن')).toBeInTheDocument();
  schedules = [{ ...tracking, lastRunAt: new Date().toISOString(), lastResult: 'منافس جديد' }, broadcast];
  await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
  expect(screen.queryByText('يعمل الآن')).toBeNull();
  expect(details().getByText('منافس جديد')).toBeInTheDocument();
  const calls = list.mock.calls.length;
  await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
  expect(list).toHaveBeenCalledTimes(calls);
});

it('says when the list cannot be read, and tries again', async () => {
  list.mockResolvedValueOnce({ success: false, error: 'تعذر الاتصال بالخادم' } as never);
  render(<SchedulesView agents={[]} onAsk={onAsk} />);
  expect(await screen.findByText('تعذر الاتصال بالخادم')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
  await waitFor(() => expect(screen.getAllByRole('switch')).toHaveLength(2));
});

it('edits the time only, and keeps what was typed when the server refuses', async () => {
  update.mockResolvedValue({ success: false, error: 'تعذر الحفظ' });
  await open();
  fireEvent.click(screen.getByText('متابعة المنافسين'));
  fireEvent.click(details().getByRole('button', { name: 'تعديل' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'تعديل المهمة' }));
  const time = dialog.getByLabelText('الساعة (بتوقيت القاهرة)');
  expect(time).toHaveValue('09:00');
  fireEvent.change(time, { target: { value: '' } });
  expect(dialog.getByRole('button', { name: 'حفظ' })).toBeDisabled();
  fireEvent.change(time, { target: { value: '10:30' } });
  fireEvent.click(dialog.getByRole('button', { name: 'حفظ' }));
  await waitFor(() => {
    expect(update).toHaveBeenCalledWith('agent', 's1', { targetTime: '10:30' });
    expect(toastError).toHaveBeenCalledWith('تعذر الحفظ');
  });
  expect(update).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('dialog', { name: 'تعديل المهمة' })).toBeInTheDocument();
  expect(dialog.getByLabelText('الساعة (بتوقيت القاهرة)')).toHaveValue('10:30');
});

it('does not name a day the server did not give', async () => {
  schedules = [{ ...tracking, scheduleType: 'WEEKLY' }];
  await open();
  fireEvent.click(details().getByRole('button', { name: 'تعديل' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'تعديل المهمة' }));
  expect(dialog.getByLabelText('اليوم')).toHaveValue('');
  fireEvent.change(dialog.getByLabelText('اليوم'), { target: { value: 'SUNDAY' } });
  fireEvent.click(dialog.getByRole('button', { name: 'حفظ' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'تعديل المهمة' })).toBeNull());
  expect(update).toHaveBeenCalledWith('agent', 's1', { dayOfWeek: 'SUNDAY' });
});

it('offers only the event that really happens', async () => {
  const create = vi.fn().mockResolvedValue({ success: true });
  Object.assign(window.electronAPI!.schedules, { create });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'أتمتة جديدة' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'إنشاء أتمتة أو مهمة مجدولة' }));
  fireEvent.change(dialog.getByLabelText('أقل تغيّر (%)'), { target: { value: '10' } });
  fireEvent.click(dialog.getByRole('button', { name: 'حفظ وتفعيل' }));
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'competitor.price_changed', threshold: 10 })));
});

it('asks before deleting, then removes the task and shows the next one', async () => {
  await open();
  fireEvent.click(screen.getByText('متابعة المنافسين'));
  fireEvent.click(details().getByRole('button', { name: 'حذف' }));
  expect(remove).not.toHaveBeenCalled();
  expect(details().getByText('حذف هذه المهمة نهائيًا؟')).toBeInTheDocument();
  schedules = [broadcast];
  fireEvent.click(details().getByRole('button', { name: 'حذف' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('agent', 's1'));
  expect(await details().findByText('رسائل ماسنجر الجماعية')).toBeInTheDocument();
  expect(details().queryByText('حذف هذه المهمة نهائيًا؟')).toBeNull();
});
