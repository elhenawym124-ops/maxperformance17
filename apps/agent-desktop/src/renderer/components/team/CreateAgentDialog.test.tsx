import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentCatalogOverview, AgentRecord, AgentTemplate } from '@shared/contract';
import { CreateAgentDialog } from './CreateAgentDialog';

const catalogOverview: AgentCatalogOverview = {
  walletBalance: 1200,
  categories: [
    { id: 'all', label: 'الكل' },
    { id: 'executive', label: 'الإدارة التنفيذية' },
    { id: 'operations', label: 'الطلبات والشحن' },
  ],
  agents: [
    {
      slug: 'super-orchestrator-agent',
      name: 'عمر — القائد التنفيذي الشامل',
      role: 'SUPER_ORCHESTRATOR',
      category: 'executive',
      position: 'القائد التنفيذي الشامل',
      summary: 'إدارة العمليات الشاملة وأدوات الديسكتوب والفريق.',
      capabilities: ['لقطة أداء الشركة', 'أدوات الديسكتوب وMCP'],
      tier: 'pro',
      priceMonthly: 890,
      isHired: false,
      featured: true,
    },
    {
      slug: 'shipping',
      name: 'مساعد الشحن',
      role: 'SHIPPING',
      category: 'operations',
      position: 'متابعة الشحنات',
      summary: 'يتابع الشحنات المتأخرة والمرتجعات.',
      capabilities: ['تتبع الشحنات'],
      tier: 'free',
      priceMonthly: 0,
      isHired: true,
    },
  ],
};

const fallbackTemplates: AgentTemplate[] = [
  { slug: 'shipping', name: 'مساعد الشحن', role: 'SHIPPING', description: 'يتابع الشحنات' },
  { slug: 'support', name: 'خدمة العملاء', role: 'SUPPORT' },
];
const created: AgentRecord = { id: 'a-new', name: 'وكيل الشحن', role: 'SHIPPING' };
const listCatalog = vi.fn();
const listTemplates = vi.fn();
const createAgent = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  listCatalog.mockResolvedValue({ success: true, ...catalogOverview });
  listTemplates.mockResolvedValue({ success: true, templates: fallbackTemplates });
  createAgent.mockResolvedValue({ success: true, agent: created });
  Object.assign(window, {
    electronAPI: { agents: { catalog: listCatalog, templates: listTemplates, create: createAgent } },
  });
});

const openDialog = (onCreated = vi.fn(), onClose = vi.fn()) => {
  render(<CreateAgentDialog open onClose={onClose} onCreated={onCreated} />);
  return { onCreated, onClose };
};

it('renders visual catalog cards with categories, wallet balance, and zero raw model picker', async () => {
  openDialog();
  expect(await screen.findByText('عمر — القائد التنفيذي الشامل')).toBeInTheDocument();
  expect(screen.getByText('1,200')).toBeInTheDocument();
  expect(screen.getByText('ج.م')).toBeInTheDocument();
  expect(screen.getByText('موظّف')).toBeInTheDocument();
  expect(screen.queryByLabelText(/النموذج الذكي/)).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'الطلبات والشحن' }));
  expect(screen.queryByText('عمر — القائد التنفيذي الشامل')).toBeNull();
  expect(screen.getByText('مساعد الشحن')).toBeInTheDocument();
});

it('hires a ready template with customized name and thinking level', async () => {
  const { onCreated, onClose } = openDialog();
  const card = await screen.findByRole('button', { name: /مساعد الشحن/ });
  await userEvent.click(card);

  const nameInput = screen.getByLabelText('اسم الوكيل');
  expect(nameInput).toHaveValue('مساعد الشحن');
  fireEvent.change(nameInput, { target: { value: '  وكيل الشحن  ' } });
  fireEvent.change(screen.getByLabelText('مستوى التفكير'), { target: { value: 'high' } });
  await userEvent.click(screen.getByRole('button', { name: 'توظيف الوكيل' }));

  await waitFor(() =>
    expect(createAgent).toHaveBeenCalledWith({
      name: 'وكيل الشحن',
      templateSlug: 'shipping',
      role: 'SHIPPING',
      description: 'يتابع الشحنات المتأخرة والمرتجعات.',
      config: { reasoning_effort: 'high' },
    }),
  );
  expect(onCreated).toHaveBeenCalledWith(created);
  expect(onClose).toHaveBeenCalled();
});

it('builds a custom agent with selected Arabic capability bundles and thinking level', async () => {
  const { onCreated, onClose } = openDialog();
  await screen.findByText('عمر — القائد التنفيذي الشامل');

  await userEvent.click(screen.getByRole('tab', { name: /بناء وكيل مخصص/ }));
  await userEvent.type(screen.getByLabelText('اسم الوكيل'), 'مراجع الأرباح');
  await userEvent.type(screen.getByLabelText('مهمة الوكيل (اختياري)'), 'فحص المرتجعات والهامش اليومي');
  await userEvent.click(screen.getByRole('checkbox', { name: /أدوات الديسكتوب/ }));
  fireEvent.change(screen.getByLabelText('مستوى التفكير'), { target: { value: 'high' } });
  await userEvent.click(screen.getByRole('button', { name: 'إنشاء الوكيل' }));

  await waitFor(() => expect(createAgent).toHaveBeenCalledOnce());
  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'مراجع الأرباح',
      templateSlug: null,
      role: 'CUSTOM',
      description: 'فحص المرتجعات والهامش اليومي',
      config: { reasoning_effort: 'high' },
      allowedTools: expect.arrayContaining(['company_snapshot', 'desktop_workspace_list', 'desktop_local_mcp_call']),
    }),
  );
  expect(onCreated).toHaveBeenCalledWith(created);
  expect(onClose).toHaveBeenCalled();
});

it('falls back to templates() when catalog() is absent and maps insufficient wallet error', async () => {
  Object.assign(window, { electronAPI: { agents: { templates: listTemplates, create: createAgent } } });
  createAgent.mockResolvedValueOnce({ success: false, error: 'Insufficient balance', code: 'INSUFFICIENT_WALLET_BALANCE' });
  const { onCreated, onClose } = openDialog();

  const card = await screen.findByRole('button', { name: /مساعد الشحن/ });
  await userEvent.click(card);
  await userEvent.click(screen.getByRole('button', { name: 'توظيف الوكيل' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('رصيد المحفظة لا يكفي لإضافة هذا الوكيل');
  expect(onCreated).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
