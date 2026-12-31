import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentRecord } from '@shared/contract';
import { ExecutivePlaybooks } from './ExecutivePlaybooks';
import { AgentHubView } from '@/components/agents/AgentHubView';

const omar: AgentRecord = {
  id: 'agent-omar',
  name: 'عمر',
  role: 'SUPER_ORCHESTRATOR',
  status: 'ACTIVE',
  allowedTools: ['company_snapshot', 'desktop_workspace_write'],
  skills: ['read-company-state'],
};

const createSchedule = vi.fn(async () => ({ success: true, schedule: { id: 'sch-1' } }));
const saveFiles = vi.fn(async () => ({ success: true }));

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(window, {
    electronAPI: {
      schedules: { list: vi.fn(async () => ({ success: true, schedules: [] })), create: createSchedule },
      agents: {
        sessions: vi.fn(async () => ({ success: true, sessions: [] })),
        instructions: vi.fn(async () => ({
          success: true,
          files: {
            SOUL: 'أنا عمر',
            AGENTS: '',
            TOOLS: '',
            PERSONA: 'متجر سوان',
            MERCHANT_RULES: '- لا خصومات بدون موافقة',
          },
        })),
        listGuardrails: vi.fn(async () => ({ success: true, rules: [] })),
        listToolsCatalog: vi.fn(async () => ({ success: true, tools: [] })),
        profile: vi.fn(async () => ({ success: true, profile: { config: {}, allowedTools: [] } })),
        saveFiles,
      },
      knowledge: { listLearned: vi.fn(async () => ({ success: true, rules: [] })) },
    },
  });
});

it('runs a playbook with one click and schedules it daily via bridge().schedules.create', async () => {
  const onRun = vi.fn();
  render(<ExecutivePlaybooks agent={omar} onRun={onRun} />);

  const runButtons = screen.getAllByRole('button', { name: /تشغيل الآن/ });
  await userEvent.click(runButtons[0]);
  expect(onRun).toHaveBeenCalledWith('agent-omar', expect.stringContaining('desktop_workspace_write'));

  await userEvent.click(screen.getByRole('button', { name: /جدولة التقرير اليومي الشامل/ }));
  await waitFor(() =>
    expect(createSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        scheduleType: 'DAILY',
        agentId: 'agent-omar',
        targetTime: '09:00',
      }),
    ),
  );
  expect(screen.getByText('مجدول')).toBeInTheDocument();
});

it('unifies AgentHubView with guided Arabic instructions, MERCHANT_RULES.md, and capability/thinking actions', async () => {
  render(
    <AgentHubView
      agent={omar}
      onStartChat={vi.fn()}
      onOpenSession={vi.fn()}
    />,
  );

  // Header shows thinking & capabilities buttons + overview renders Omar playbooks
  expect(screen.getByRole('button', { name: /الذكاء والتفكير/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /حزم القدرات/ })).toBeInTheDocument();
  expect(screen.getByText('التقرير اليومي الشامل + حفظ CSV')).toBeInTheDocument();

  // Instructions tab opens in guided Arabic mode with MERCHANT_RULES.md
  await userEvent.click(screen.getByRole('tab', { name: 'التعليمات' }));
  expect(await screen.findByRole('tab', { name: 'تعديل مبسّط' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('tab', { name: 'قواعد متجرك الخاصة' }));
  expect(screen.getByRole('textbox')).toHaveValue('- لا خصومات بدون موافقة');
  await userEvent.click(screen.getByRole('button', { name: 'حفظ التعليمات' }));

  await waitFor(() =>
    expect(saveFiles).toHaveBeenCalledWith(
      'agent-omar',
      expect.objectContaining({
        files: expect.objectContaining({ 'MERCHANT_RULES.md': '- لا خصومات بدون موافقة' }),
      }),
    ),
  );
});
