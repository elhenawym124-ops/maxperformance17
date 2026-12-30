import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AutomaticPanel } from './AutomaticPanel';

const control = { listAutomatic: vi.fn(), toggleTrustPolicy: vi.fn(), deleteTrustPolicy: vi.fn() };
const knowledge = { toggleLearned: vi.fn() };
const toastError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/desktopTransport', () => ({ bridge: () => ({ control, knowledge }) }));
vi.mock('sonner', () => ({ toast: { error: toastError } }));

const policy = { id: 'p1', companyId: 'c1', agentId: null, tool: 'order_refund', maxValue: 1500, dailyLimit: 20, enabled: true };
const rule = {
  id: 'r1', companyId: 'c2', companyName: 'سوان', elsewhere: true, name: 'كتيب المبيعات', enabled: true,
  instructions: '# كتيب المبيعات (c2)\n> Hermes\n\n## القواعد:\n- [الشحن] اذكر المصاريف',
};
const show = (data: object) => {
  control.listAutomatic.mockResolvedValue({ success: true, policies: [], rules: [], missing: [], ...data });
  render(<AutomaticPanel agents={[]} />);
};

beforeEach(() => vi.clearAllMocks());

it('stops an automatic approval, and only then offers to delete it', async () => {
  control.toggleTrustPolicy.mockResolvedValue({ success: true });
  control.deleteTrustPolicy.mockResolvedValue({ success: true });
  show({ policies: [policy] });
  const off = await screen.findByRole('switch', { name: /^إيقاف/ });
  expect(screen.getByText('1,500')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^حذف/ })).toBeNull();

  fireEvent.click(off);
  fireEvent.click(await screen.findByRole('button', { name: /^حذف/ }));
  await screen.findByText(/لا يعمل شيء تلقائيًا/);
  expect(control.toggleTrustPolicy).toHaveBeenCalledWith('p1', false, undefined);
  expect(control.deleteTrustPolicy).toHaveBeenCalledWith('p1', undefined);
});

it('stops a rule in its own company and hides the heading written for the model', async () => {
  knowledge.toggleLearned.mockResolvedValue({ success: true });
  show({ rules: [rule] });
  expect(await screen.findByText('الشحن: اذكر المصاريف')).toBeInTheDocument();
  expect(screen.queryByText(/Hermes/)).toBeNull();
  fireEvent.click(screen.getByRole('switch'));
  await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
  expect(knowledge.toggleLearned).toHaveBeenCalledWith('r1', false, 'c2');
});

it('stays on when the server refuses', async () => {
  control.toggleTrustPolicy.mockResolvedValue({ success: false, error: 'للمالك فقط' });
  show({ policies: [policy] });
  fireEvent.click(await screen.findByRole('switch'));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith('للمالك فقط'));
  expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
});

it('does not claim that nothing runs when a company could not be read', async () => {
  show({ missing: ['سوان'] });
  expect(await screen.findByRole('alert')).toHaveTextContent('سوان');
  expect(screen.queryByText(/لا يعمل شيء تلقائيًا/)).toBeNull();
});

it('displays wildcard full-permissions policies with percent/daily spend caps and unlimited count clearly', async () => {
  show({
    policies: [
      { id: 'p-full', companyId: 'c1', agentId: null, tool: '*', maxValue: null, dailyAmountLimit: 10000, dailyLimit: null, allowAllTools: true, enabled: true },
      { id: 'p-disc', companyId: 'c1', agentId: null, tool: 'discount_create', maxValue: 500, maxPercent: 25, dailyLimit: 10, enabled: true },
    ],
  });
  expect(await screen.findByText('كامل الصلاحيات (بلا استثناء)')).toBeInTheDocument();
  expect(screen.getByText('10,000')).toBeInTheDocument();
  expect(screen.getByText(/بدون حد يومي/)).toBeInTheDocument();
  expect(screen.getByText('25%')).toBeInTheDocument();
});
