import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentRecord, AgentTemplate } from '@shared/contract';
import { CreateAgentDialog } from './CreateAgentDialog';

const templates: AgentTemplate[] = [
  { slug: 'shipping', name: 'مساعد الشحن', role: 'SHIPPING', description: 'يتابع الشحنات' },
  { slug: 'support', name: 'خدمة العملاء', role: 'SUPPORT' },
];
const created: AgentRecord = { id: 'a-new', name: 'وكيل الشحن', role: 'SHIPPING' };
const listTemplates = vi.fn();
const createAgent = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  listTemplates.mockResolvedValue({ success: true, templates });
  createAgent.mockResolvedValue({ success: true, agent: created });
  Object.assign(window, { electronAPI: { agents: { templates: listTemplates, create: createAgent } } });
});

const openDialog = (onCreated = vi.fn(), onClose = vi.fn()) => {
  render(<CreateAgentDialog open onClose={onClose} onCreated={onCreated} />);
  return { onCreated, onClose };
};

it('loads the templates and offers the custom option', async () => {
  openDialog();
  const select = await screen.findByRole('combobox', { name: 'قالب الوكيل' });
  await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(3));
  expect(select).toHaveDisplayValue('مخصص');
  expect(listTemplates).toHaveBeenCalledOnce();
});

it('sends the trimmed name and template slug, then reports the new agent', async () => {
  const { onCreated, onClose } = openDialog();
  const select = await screen.findByRole('combobox', { name: 'قالب الوكيل' });
  await waitFor(() => expect(select.querySelectorAll('option')).toHaveLength(3));

  fireEvent.change(select, { target: { value: 'shipping' } });
  const name = screen.getByLabelText('الاسم');
  expect(name).toHaveValue('مساعد الشحن');
  fireEvent.change(name, { target: { value: '  وكيل الشحن  ' } });
  fireEvent.change(screen.getByLabelText('الوصف (اختياري)'), { target: { value: '  يتابع الطلبات  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'إضافة الوكيل' }));

  await waitFor(() =>
    expect(createAgent).toHaveBeenCalledWith({
      name: 'وكيل الشحن',
      templateSlug: 'shipping',
      role: 'SHIPPING',
      description: 'يتابع الطلبات',
    }),
  );
  expect(onCreated).toHaveBeenCalledWith(created);
  expect(onClose).toHaveBeenCalled();
});

it('submits from the Enter key', async () => {
  openDialog();
  await screen.findByRole('combobox', { name: 'قالب الوكيل' });
  await userEvent.type(screen.getByLabelText('الاسم'), 'وكيل مخصص{Enter}');
  await waitFor(() =>
    expect(createAgent).toHaveBeenCalledWith(expect.objectContaining({ name: 'وكيل مخصص', templateSlug: null, role: 'CUSTOM' })),
  );
});

it('shows the Arabic wallet message for an insufficient balance', async () => {
  createAgent.mockResolvedValueOnce({ success: false, error: 'Insufficient balance', code: 'INSUFFICIENT_WALLET_BALANCE' });
  const { onCreated, onClose } = openDialog();
  await screen.findByRole('combobox', { name: 'قالب الوكيل' });
  fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'وكيل الشحن' } });
  fireEvent.click(screen.getByRole('button', { name: 'إضافة الوكيل' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('رصيد المحفظة لا يكفي لإضافة هذا الوكيل');
  expect(screen.queryByText('Insufficient balance')).toBeNull();
  expect(onCreated).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
