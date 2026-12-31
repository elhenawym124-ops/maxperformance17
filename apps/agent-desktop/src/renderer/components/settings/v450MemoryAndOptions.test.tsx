import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/contract';
import { AgentHubView } from '@/components/agents/AgentHubView';
import { computeWordDiff, MemoryDiffBlock } from '@/components/approvals/MemoryDiffBlock';
import { UnifiedMessageBubble } from '@/components/chat/UnifiedMessageBubble';
import { SettingsView } from '@/components/settings/SettingsView';
import type { AppState } from '@/hooks/useAppState';
import type { UpdaterState } from '@/hooks/useUpdater';

const makeApp = (overrides: Partial<AppState['settings']> = {}): AppState =>
  ({
    user: { id: 'u1', name: 'مختار', email: 'm@maxp.online', role: 'OWNER', companyId: 'c1', companyName: 'سوان' },
    serverUrl: 'https://maxp.online',
    branding: { name: 'سوان', logo: null, primaryColor: null, secondaryColor: null, themeMode: 'light' },
    version: '4.5.0',
    settings: { ...DEFAULT_SETTINGS, ...overrides },
    login: vi.fn(),
    logout: vi.fn(),
    switchCompany: vi.fn(),
    updateSettings: vi.fn(async () => true),
  }) as unknown as AppState;

const updater: UpdaterState = { stage: 'idle', checking: false, check: vi.fn(), install: vi.fn() };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v4.5.0 Memory Diff, Recall Indicator, Settings Search, Voice & Doctor', () => {
  it('computes surgical word-level Before/After diff and renders highlighted spans', () => {
    const diff = computeWordDiff('شحن القاهرة 50 جنيه عبر أرامكس', 'شحن القاهرة 60 جنيه عبر بوسطة');
    expect(diff.beforeTokens.some((t) => t.kind === 'removed' && t.text.includes('50'))).toBe(true);
    expect(diff.afterTokens.some((t) => t.kind === 'added' && t.text.includes('60'))).toBe(true);

    render(<MemoryDiffBlock before="شحن القاهرة 50 جنيه" after="شحن القاهرة 60 جنيه" />);
    expect(screen.getByTestId('memory-diff-before')).toHaveTextContent('50');
    expect(screen.getByTestId('memory-diff-after')).toHaveTextContent('60');
  });

  it('renders the Memory Recall Indicator pill on agent messages with recalled facts', () => {
    render(
      <UnifiedMessageBubble
        message={{
          id: 'm1',
          role: 'agent',
          text: 'بناءً على سياستك المعتمدة، الشحن مجاني فوق 1500 جنيه.',
          telemetry: {
            model: 'deepseek-flash',
            cacheHitRatio: 0.82,
            memoryRecalledCount: 3,
          },
        }}
      />,
    );
    expect(screen.getByTestId('memory-recall-badge')).toHaveTextContent('استرجع 3 حقائق من الذاكرة');
  });

  it('supports Settings search, Memory panel CRUD, Voice vocabulary, and System Doctor', async () => {
    const memoryList = vi.fn(async () => ({
      success: true as const,
      facts: [
        {
          id: 'f1',
          type: 'AGENT_NOTE' as const,
          content: 'شحن القاهرة 55 جنيه عبر بوسطة',
        },
      ],
      capacity: {
        agentNotesChars: 30,
        userProfileChars: 0,
        memoryCharLimit: 2200,
        userCharLimit: 1375,
        totalFacts: 1,
      },
    }));
    const memoryRemove = vi.fn(async () => ({ success: true as const, id: 'f1' }));
    const diagnosticsRun = vi.fn(async () => ({
      success: true as const,
      report: {
        checkedAt: '2026-12-31T05:00:00Z',
        appVersion: '4.5.0',
        platform: 'win32',
        serverUrl: 'https://maxp.online',
        checks: [
          { id: 'server', label: 'اتصال الخادم (API)', status: 'ok' as const, detail: 'متصل', latencyMs: 42 },
          { id: 'memory', label: 'خدمة الذاكرة طويلة المدى', status: 'ok' as const, detail: 'جاهزة', latencyMs: 18 },
        ],
      },
    }));

    (window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      ...(window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI,
      app: { getPlatform: vi.fn(async () => 'win32'), getVersion: vi.fn(async () => '4.5.0'), isShortcutActive: vi.fn(async () => true), showLog: vi.fn(), onServerReachable: () => () => {} },
      memory: { list: memoryList, create: vi.fn(), update: vi.fn(), remove: memoryRemove },
      diagnostics: { run: diagnosticsRun },
    };

    const onSectionChange = vi.fn();
    const app = makeApp();
    const { rerender } = render(
      <SettingsView
        app={app}
        updater={updater}
        section="account"
        onSectionChange={onSectionChange}
        onOpenWhatsNew={vi.fn()}
      />,
    );

    // Search Settings -> jump to Doctor
    const searchInput = screen.getByLabelText('ابحث في الإعدادات');
    fireEvent.change(searchInput, { target: { value: 'تشخيص' } });
    fireEvent.click(screen.getByRole('option', { name: /تشخيص النظام/ }));
    expect(onSectionChange).toHaveBeenCalledWith('doctor');

    // Memory section renders facts & allows /forget delete
    rerender(
      <SettingsView
        app={app}
        updater={updater}
        section="memory"
        onSectionChange={onSectionChange}
        onOpenWhatsNew={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByText('شحن القاهرة 55 جنيه عبر بوسطة')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('نسيان الذكرى'));
    await waitFor(() => expect(memoryRemove).toHaveBeenCalledWith('f1'));

    // Voice section updates custom STT vocabulary
    rerender(
      <SettingsView
        app={app}
        updater={updater}
        section="voice"
        onSectionChange={onSectionChange}
        onOpenWhatsNew={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /بوسطة/ }));
    expect(app.updateSettings).toHaveBeenCalledWith({ voiceCustomVocabulary: 'بوسطة' });

    // System Doctor renders checks with latency
    rerender(
      <SettingsView
        app={app}
        updater={updater}
        section="doctor"
        onSectionChange={onSectionChange}
        onOpenWhatsNew={vi.fn()}
      />,
    );
    await waitFor(() => expect(screen.getByTestId('system-doctor-list')).toHaveTextContent('42ms'));
  });

  it('shows Needs Attention strip and Memory tab in AgentHubView', async () => {
    (window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      ...(window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI,
      agents: {
        sessions: vi.fn(async () => ({ success: true, sessions: [] })),
        instructions: vi.fn(async () => ({ success: true, files: { SOUL: '', AGENTS: '', TOOLS: '', PERSONA: '' } })),
        listGuardrails: vi.fn(async () => ({ success: true, rules: [] })),
      },
      schedules: {
        list: vi.fn(async () => ({
          success: true,
          schedules: [{ id: 's1', source: 'agent', agentId: 'a1', enabled: false, scheduleType: 'DAILY' }],
        })),
      },
      knowledge: {
        listLearned: vi.fn(async () => ({
          success: true,
          rules: [{ id: 'r1', ruleTitle: 'قاعدة شحن', ruleInstructions: '...', enabled: false, status: 'pending' }],
        })),
      },
      memory: {
        list: vi.fn(async () => ({ success: true, facts: [], capacity: null })),
        create: vi.fn(),
        update: vi.fn(),
        remove: vi.fn(),
      },
    };

    const onOpenApprovals = vi.fn();
    render(
      <AgentHubView
        agent={{ id: 'a1', name: 'وكيل المبيعات', role: 'SALES' }}
        onStartChat={vi.fn()}
        onOpenSession={vi.fn()}
        onOpenApprovals={onOpenApprovals}
        onOpenSchedules={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByTestId('agent-hub-attention')).toBeInTheDocument());
    expect(screen.getByTestId('agent-hub-attention')).toHaveTextContent('1 قاعدة متعلّمة تنتظر المراجعة');
    expect(screen.getByRole('tab', { name: 'الذاكرة' })).toBeInTheDocument();
  });
});
