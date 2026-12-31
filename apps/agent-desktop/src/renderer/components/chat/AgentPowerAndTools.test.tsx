import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentRecord } from '@shared/contract';
import { AgentPowerDialog } from './AgentPowerDialog';
import { AgentToolsDialog } from './AgentToolsDialog';
import { AgentRow } from '@/components/shell/AgentRow';

const saveFiles = vi.fn(async (_agentId: string, _payload: Record<string, unknown>) => ({ success: true }));
const listToolsCatalog = vi.fn(async () => ({
  success: true,
  tools: [
    { name: 'company_snapshot', description: 'Snapshot', group: 'analytics' },
    { name: 'sales_revenue', description: 'Revenue', group: 'analytics' },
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
      agents: { saveFiles, listToolsCatalog, profile },
    },
  });
});

it('updates reasoning_effort via AgentPowerDialog without exposing raw LLM model dropdown', async () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(<AgentPowerDialog open onClose={onClose} agent={sampleAgent} agentName="عمر" onSaved={onSaved} />);

  const deepOption = await screen.findByRole('radio', { name: /استدلال عميق/ });
  expect(screen.queryByLabelText(/النموذج الذكي/)).toBeNull();

  await userEvent.click(deepOption);
  await userEvent.click(screen.getByRole('button', { name: 'حفظ الإعدادات' }));

  await waitFor(() =>
    expect(saveFiles).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({
        config: { soul_tone: 'formal', reasoning_effort: 'high' },
        allowedTools: ['company_snapshot'],
      }),
    ),
  );
  expect(onSaved).toHaveBeenCalledWith({
    config: { soul_tone: 'formal', reasoning_effort: 'high' },
  });
  expect(onClose).toHaveBeenCalled();
});

it('defaults AgentToolsDialog to Arabic capability bundles and supports advanced per-tool mode', async () => {
  const onToolsUpdated = vi.fn();
  const onClose = vi.fn();
  render(<AgentToolsDialog open onClose={onClose} agent={sampleAgent} agentName="عمر" onToolsUpdated={onToolsUpdated} />);

  const desktopSwitch = await screen.findByRole('switch', { name: /تفعيل حزمة أدوات الديسكتوب/ });
  await userEvent.click(desktopSwitch);

  await userEvent.click(screen.getByRole('tab', { name: /وضع متقدم/ }));
  expect(await screen.findByText('لقطة أداء الشركة')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'حفظ القدرات' }));

  await waitFor(() => expect(saveFiles).toHaveBeenCalledOnce());
  const savedArgs = saveFiles.mock.calls[0]?.[1] as { allowedTools: string[] };
  expect(savedArgs.allowedTools).toEqual(
    expect.arrayContaining(['company_snapshot', 'desktop_workspace_list', 'desktop_workspace_read', 'desktop_local_mcp_call']),
  );
  expect(onToolsUpdated).toHaveBeenCalledWith(savedArgs.allowedTools);
  expect(onClose).toHaveBeenCalled();
});

it('renders AgentRow cleanly without nested duplicate conversation list under the agent card', () => {
  render(
    <AgentRow
      agent={sampleAgent}
      collapsed={false}
      active
      waiting={false}
      unread={false}
      onSelect={vi.fn()}
      onOpenChat={vi.fn()}
      chats={[
        { id: 's1', agentId: 'agent-1', title: 'محادثة مكررة لا يجب عرضها هنا', updatedAt: new Date().toISOString(), preview: 'هلا' },
      ]}
    />,
  );

  expect(screen.getByText('عمر')).toBeInTheDocument();
  expect(screen.getByText('القائد التنفيذي الشامل')).toBeInTheDocument();
  expect(screen.queryByText('محادثة مكررة لا يجب عرضها هنا')).toBeNull();
  expect(screen.queryByRole('button', { name: /طي محادثات/ })).toBeNull();
});
