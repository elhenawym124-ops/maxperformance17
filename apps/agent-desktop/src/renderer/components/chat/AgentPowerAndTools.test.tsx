import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentRecord } from '@shared/contract';
import { AgentPowerDialog } from './AgentPowerDialog';
import { AgentToolsDialog } from './AgentToolsDialog';
import { CreateAgentDialog } from '@/components/team/CreateAgentDialog';

const saveFiles = vi.fn(async (_agentId: string, _payload: Record<string, unknown>) => ({ success: true }));
const listModels = vi.fn(async () => ({
  success: true,
  models: [
    { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', provider: 'DEEPSEEK', providerLabel: 'DeepSeek', isPreferred: true },
    { id: 'deepseek-reasoner', label: 'DeepSeek Reasoner', provider: 'DEEPSEEK', providerLabel: 'DeepSeek' },
  ],
}));
const listToolsCatalog = vi.fn(async () => ({
  success: true,
  tools: [
    { name: 'company_snapshot', description: 'Snapshot', group: 'analytics' },
    { name: 'desktop_workspace_list', description: 'List workspace files', group: 'desktop' },
    { name: 'desktop_workspace_read', description: 'Read workspace file', group: 'desktop' },
    { name: 'desktop_local_mcp_call', description: 'Call local MCP', group: 'desktop' },
    { name: 'agent_spawn', description: 'Spawn agent', group: 'orchestration' },
  ],
}));
const profile = vi.fn(async () => ({
  success: true,
  profile: {
    model: 'deepseek-v4.1-flash',
    config: { soul_tone: 'formal', reasoning_effort: 'low' },
    allowedTools: ['company_snapshot'],
    runtimeTools: ['company_snapshot'],
  },
}));
const templates = vi.fn(async () => ({
  success: true,
  templates: [{ slug: 'super-orchestrator-agent', name: 'عمر — القائد التنفيذي الشامل', role: 'SUPER_ORCHESTRATOR' }],
}));
const create = vi.fn(async () => ({
  success: true,
  agent: { id: 'a-super', name: 'عمر — القائد التنفيذي الشامل', role: 'SUPER_ORCHESTRATOR', model: 'deepseek-reasoner' },
}));

const sampleAgent: AgentRecord = {
  id: 'agent-1',
  name: 'عمر — القائد التنفيذي الشامل',
  role: 'SUPER_ORCHESTRATOR',
  model: 'deepseek-v4.1-flash',
  allowedTools: ['company_snapshot'],
  skills: ['read-company-state'],
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(window, {
    electronAPI: {
      agents: { saveFiles, listModels, listToolsCatalog, profile, templates, create },
    },
  });
});

it('updates model and reasoning_effort via AgentPowerDialog while preserving existing config', async () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(<AgentPowerDialog open onClose={onClose} agent={sampleAgent} agentName="عمر" onSaved={onSaved} />);

  const modelSelect = await screen.findByLabelText('النموذج الذكي');
  await waitFor(() => expect(modelSelect.querySelectorAll('option').length).toBeGreaterThanOrEqual(3));

  fireEvent.change(modelSelect, { target: { value: 'deepseek-reasoner' } });
  await userEvent.click(screen.getByRole('radio', { name: /استدلال عميق/ }));
  await userEvent.click(screen.getByRole('button', { name: 'حفظ الإعدادات' }));

  await waitFor(() =>
    expect(saveFiles).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({
        model: 'deepseek-reasoner',
        config: { soul_tone: 'formal', reasoning_effort: 'high' },
        allowedTools: ['company_snapshot'],
      }),
    ),
  );
  expect(onSaved).toHaveBeenCalledWith({
    model: 'deepseek-reasoner',
    config: { soul_tone: 'formal', reasoning_effort: 'high' },
  });
  expect(onClose).toHaveBeenCalled();
});

it('filters and enables the desktop + MCP bundle in AgentToolsDialog', async () => {
  const onToolsUpdated = vi.fn();
  const onClose = vi.fn();
  render(<AgentToolsDialog open onClose={onClose} agent={sampleAgent} agentName="عمر" onToolsUpdated={onToolsUpdated} />);

  await screen.findByText('لقطة أداء الشركة');
  await userEvent.click(screen.getByRole('tab', { name: 'الديسكتوب و MCP' }));
  await userEvent.click(screen.getByRole('button', { name: 'تفعيل الكل' }));
  await userEvent.click(screen.getByRole('button', { name: 'حفظ الأدوات' }));

  await waitFor(() => expect(saveFiles).toHaveBeenCalledOnce());
  const savedArgs = saveFiles.mock.calls[0]?.[1] as { allowedTools: string[] };
  expect(savedArgs.allowedTools).toEqual(
    expect.arrayContaining(['company_snapshot', 'desktop_workspace_list', 'desktop_workspace_read', 'desktop_local_mcp_call']),
  );
  expect(onToolsUpdated).toHaveBeenCalledWith(savedArgs.allowedTools);
  expect(onClose).toHaveBeenCalled();
});

it('creates a Super Orchestrator with explicit model and deep reasoning from CreateAgentDialog', async () => {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  render(<CreateAgentDialog open onClose={onClose} onCreated={onCreated} />);

  const templateSelect = await screen.findByRole('combobox', { name: 'قالب الوكيل' });
  await waitFor(() => expect(templateSelect.querySelectorAll('option')).toHaveLength(2));
  fireEvent.change(templateSelect, { target: { value: 'super-orchestrator-agent' } });

  const modelSelect = screen.getByLabelText('النموذج الذكي (اختياري)');
  await waitFor(() => expect(modelSelect.querySelectorAll('option').length).toBeGreaterThanOrEqual(3));
  fireEvent.change(modelSelect, { target: { value: 'deepseek-reasoner' } });
  fireEvent.change(screen.getByLabelText('مستوى التفكير'), { target: { value: 'high' } });

  fireEvent.click(screen.getByRole('button', { name: 'إضافة الوكيل' }));

  await waitFor(() =>
    expect(create).toHaveBeenCalledWith({
      name: 'عمر — القائد التنفيذي الشامل',
      templateSlug: 'super-orchestrator-agent',
      role: 'SUPER_ORCHESTRATOR',
      description: null,
      model: 'deepseek-reasoner',
      config: { reasoning_effort: 'high' },
    }),
  );
  expect(onCreated).toHaveBeenCalled();
});
