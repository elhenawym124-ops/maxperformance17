import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ActivityEntry, CompanyOption } from '@shared/contract';
import { ActivityView } from './ActivityView';

const list = vi.fn();
let changedHandler: (() => void) | null = null;
const unsubscribe = vi.fn();
const onChanged = vi.fn((cb: () => void) => {
  changedHandler = cb;
  return unsubscribe;
});

vi.mock('@/lib/desktopTransport', () => ({
  bridge: () => ({ activity: { list, onChanged }, window: { isMaximized: async () => false } }),
}));

const c1: CompanyOption = { id: 'c1', name: 'الشركة الأولى', logo: null };
const c2: CompanyOption = { id: 'c2', name: 'الشركة الثانية', logo: null };

const atDay = (daysAgo: number, hour = 10, minute = 5) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

const sampleEntries: ActivityEntry[] = [
  { id: '1', at: atDay(0, 11, 20), companyId: 'c1', kind: 'browser', action: 'type', target: 'input[name=q]', count: 12, where: 'https://example.com/search', ok: true },
  { id: '2', at: atDay(0, 10, 5), companyId: 'c2', kind: 'local_mcp', action: 'call_tool', target: 'sync_orders', where: 'قاعدة المخزن', ok: true },
  { id: '3', at: atDay(1, 9, 0), companyId: 'c1', kind: 'browser', action: 'click', target: 'حفظ', where: 'https://example.com/edit', ok: true },
  { id: '4', at: atDay(5, 8, 15), companyId: 'c1', kind: 'browser', action: 'open', target: '', where: 'https://old.example/', ok: false, error: 'انتهت المهلة' },
];

beforeEach(() => {
  vi.clearAllMocks();
  changedHandler = null;
});

it('renders grouped rows, sentences, LTR selector and where, and older date heading', async () => {
  list.mockResolvedValue({ success: true, entries: sampleEntries });
  render(<ActivityView companies={[c1]} />);

  expect(await screen.findByText('كتب نصًا بطول 12 في حقل')).toBeInTheDocument();
  expect(screen.getByText('اليوم')).toBeInTheDocument();
  expect(screen.getByText('أمس')).toBeInTheDocument();
  expect(screen.getByText(new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(sampleEntries[3].at)))).toBeInTheDocument();

  const selector = screen.getByText('input[name=q]');
  expect(selector).toHaveAttribute('dir', 'ltr');
  expect(selector).toHaveClass('font-mono', 'truncate');

  const where = screen.getByText('https://example.com/search');
  expect(where).toHaveAttribute('dir', 'ltr');
  expect(where).toHaveClass('font-mono', 'truncate', 'text-end');

  const tool = screen.getByText('شغّل الأداة «sync_orders» من «قاعدة المخزن»');
  expect(tool.closest('li')?.querySelector('.font-mono.truncate')).toBeNull();
  expect(screen.getByText('ضغط على «حفظ»')).toBeInTheDocument();
  expect(screen.getByText('فتح صفحة')).toBeInTheDocument();
});

it('shows failure label and error message in text-destructive', async () => {
  list.mockResolvedValue({ success: true, entries: [sampleEntries[3]] });
  render(<ActivityView companies={[c1]} />);

  const failure = await screen.findByText(/لم يكتمل/);
  expect(failure).toHaveTextContent('لم يكتمل — انتهت المهلة');
  expect(failure).toHaveClass('text-destructive');
});

it('shows company name only when there are multiple companies', async () => {
  list.mockResolvedValue({ success: true, entries: [sampleEntries[0], sampleEntries[1]] });
  const { rerender } = render(<ActivityView companies={[c1]} />);

  await screen.findByText('كتب نصًا بطول 12 في حقل');
  expect(screen.queryByText(/الشركة الأولى/)).toBeNull();
  expect(screen.queryByText(/الشركة الثانية/)).toBeNull();

  rerender(<ActivityView companies={[c1, c2]} />);
  expect(screen.getByText('· الشركة الأولى')).toBeInTheDocument();
  expect(screen.getByText('· الشركة الثانية')).toBeInTheDocument();
});

it('shows new entries when onChanged fires and unsubscribes on unmount', async () => {
  list.mockResolvedValueOnce({ success: true, entries: [] });
  list.mockResolvedValueOnce({ success: true, entries: [sampleEntries[2]] });
  const { unmount } = render(<ActivityView companies={[c1]} />);

  await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
  expect(onChanged).toHaveBeenCalledTimes(1);

  await act(async () => {
    changedHandler?.();
  });
  expect(await screen.findByText('ضغط على «حفظ»')).toBeInTheDocument();
  expect(list).toHaveBeenCalledTimes(2);

  unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

it('shows empty state with role="status"', async () => {
  list.mockResolvedValue({ success: true, entries: [] });
  render(<ActivityView companies={[c1]} />);

  const empty = await screen.findByRole('status');
  expect(empty).toHaveTextContent('لم ينفّذ أي وكيل شيئًا على هذا الجهاز بعد');
});

it('shows error and retry button when loading fails', async () => {
  list.mockResolvedValueOnce({ success: false, error: 'تعذر القراءة' });
  list.mockResolvedValueOnce({ success: true, entries: [sampleEntries[0]] });
  render(<ActivityView companies={[c1]} />);

  expect(await screen.findByText('تعذر القراءة')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));

  expect(await screen.findByText('كتب نصًا بطول 12 في حقل')).toBeInTheDocument();
  expect(list).toHaveBeenCalledTimes(2);
});

it('reads again once the list of companies arrives', async () => {
  list.mockResolvedValueOnce({ success: true, entries: [sampleEntries[0]] });
  list.mockResolvedValueOnce({ success: true, entries: [sampleEntries[0], sampleEntries[1]] });
  const { rerender } = render(<ActivityView companies={[]} />);
  await screen.findByText('كتب نصًا بطول 12 في حقل');

  rerender(<ActivityView companies={[c1, c2]} />);
  expect(await screen.findByText('شغّل الأداة «sync_orders» من «قاعدة المخزن»')).toBeInTheDocument();
  expect(list).toHaveBeenCalledTimes(2);
});

it('puts each row under its own day, newest day first', async () => {
  list.mockResolvedValue({ success: true, entries: sampleEntries });
  const { container } = render(<ActivityView companies={[c1]} />);
  await screen.findByText('اليوم');

  const sections = Array.from(container.querySelectorAll('section'));
  expect(sections.map((section) => section.querySelectorAll('li').length)).toEqual([2, 1, 1]);
  expect(sections[0]).toHaveTextContent('اليوم');
  expect(sections[1]).toHaveTextContent('أمس');
  expect(sections[1]).toHaveTextContent('ضغط على «حفظ»');
});

it('never puts a field name with Arabic letters in the Latin code font', async () => {
  list.mockResolvedValue({
    success: true,
    entries: [{ id: '9', at: atDay(0), companyId: 'c1', kind: 'browser', action: 'type', target: 'input[aria-label="ابحث في الطلبات"]', count: 3, where: '', ok: true }],
  });
  const { container } = render(<ActivityView companies={[c1]} />);
  await screen.findByText('كتب نصًا بطول 3 في حقل');
  expect(container.textContent).not.toContain('ابحث في الطلبات');
});

it('names the agent on the rows that have one, in the Arabic font', async () => {
  list.mockResolvedValue({ success: true, entries: [{ ...sampleEntries[2], agent: 'ياسمين' }, sampleEntries[3]] });
  render(<ActivityView companies={[c1]} />);

  // Apart from the dot before it, so a Latin name does not pull the dot to its other side.
  const name = await screen.findByText('ياسمين');
  expect(name.tagName).toBe('BDI');
  expect(name.parentElement).toHaveTextContent('· ياسمين');
  expect(name.closest('li')).toHaveTextContent('ضغط على «حفظ»');
  expect(name.closest('.font-mono')).toBeNull();
  expect(document.querySelectorAll('bdi')).toHaveLength(1);
});
