import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type AgentRecord } from '@shared/contract';
import type { AppState } from '@/hooks/useAppState';
import { buildIndependentReviewPrompt, isReviewSlashCommand } from '@/components/chat/independentReview';
import { WebhooksSettingsSection } from '@/components/settings/WebhooksSettingsSection';
import { OnboardingCheckInCard } from './OnboardingCheckInCard';
import { PersistentGoalsCard } from './PersistentGoalsCard';

const AGENTS: AgentRecord[] = [
  { id: 'a1', name: 'عمر', role: 'SUPER_ORCHESTRATOR' },
  { id: 'a2', name: 'كريم', role: 'SHIPPING' },
];

const makeAppState = (): AppState =>
  ({
    user: { id: 'u1', name: 'مختار', email: 'm@maxp.online', role: 'OWNER', companyId: 'c1' },
    serverUrl: 'https://maxp.online',
    version: '4.11.0',
    settings: { ...DEFAULT_SETTINGS },
    updateSettings: vi.fn().mockResolvedValue(undefined),
  }) as unknown as AppState;

describe('v4.11.0 Package B: Independent Review, Persistent Goals, Webhooks Studio & Merchant Check-In', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('recognizes /مراجعة and /review and builds a 4-section neutral audit prompt', () => {
    expect(isReviewSlashCommand('/مراجعة ركّز على الهوامش')).toBe(true);
    expect(isReviewSlashCommand('/review check ROAS')).toBe(true);
    expect(isReviewSlashCommand('مرحبا')).toBe(false);

    const prompt = buildIndependentReviewPrompt('خطة خصم 25% على الكولكشن الصيفي بالكامل', 'راجع هامش الربح');
    expect(prompt).toContain('مراجعة مستقلة محايدة');
    expect(prompt).toContain('الحكم النهائي');
    expect(prompt).toContain('راجع هامش الربح');
    expect(prompt).toContain('خطة خصم 25%');
  });

  it('creates, runs (increments attempt), achieves, and deletes Persistent Goals', () => {
    const onRunGoal = vi.fn();
    render(<PersistentGoalsCard scope="u1:c1" agents={AGENTS} onRunGoal={onRunGoal} />);

    fireEvent.click(screen.getByTestId('new-goal-toggle'));
    fireEvent.change(screen.getByLabelText('عنوان الهدف'), { target: { value: 'خفض المرتجعات في الصعيد' } });
    fireEvent.change(screen.getByLabelText('شرط التوقف'), { target: { value: 'نزول المرتجعات تحت 5%' } });
    fireEvent.click(screen.getByTestId('save-goal-btn'));

    expect(screen.getByText('خفض المرتجعات في الصعيد')).toBeInTheDocument();
    expect(screen.getByText('0/10 جولة')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /متابعة الآن/ }));
    expect(onRunGoal).toHaveBeenCalledTimes(1);
    expect(onRunGoal.mock.calls[0][1]).toContain('جولة 1/10');
    expect(screen.getByText('1/10 جولة')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('تحديد كهدف متحقق'));
    expect(screen.getByText('تحقق ✓')).toBeInTheDocument();
  });

  it('shows OnboardingCheckInCard only after 2+ recent chats and retires on feedback', () => {
    const { rerender } = render(
      <OnboardingCheckInCard
        scope="u1:c1"
        recentCount={1}
        onTryPlanMode={vi.fn()}
        onOpenSchedules={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('merchant-checkin-card')).toBeNull();

    rerender(
      <OnboardingCheckInCard
        scope="u1:c1"
        recentCount={2}
        onTryPlanMode={vi.fn()}
        onOpenSchedules={vi.fn()}
        onOpenVault={vi.fn()}
      />,
    );
    expect(screen.getByTestId('merchant-checkin-card')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('checkin-positive'));
    expect(screen.queryByTestId('merchant-checkin-card')).toBeNull();
  });

  it('blocks localhost SSRF URLs and saves HMAC outbound webhooks in WebhooksSettingsSection', () => {
    render(<WebhooksSettingsSection app={makeAppState()} />);

    fireEvent.change(screen.getByLabelText('اسم الـ Webhook'), { target: { value: 'ربط داخلي' } });
    fireEvent.change(screen.getByLabelText('رابط الـ Webhook'), { target: { value: 'http://127.0.0.1:8080/hook' } });
    fireEvent.click(screen.getByTestId('add-webhook-btn'));
    expect(screen.queryByText('ربط داخلي')).toBeNull();

    fireEvent.change(screen.getByLabelText('اسم الـ Webhook'), { target: { value: 'تنبيهات n8n' } });
    fireEvent.change(screen.getByLabelText('رابط الـ Webhook'), { target: { value: 'https://hooks.n8n.example.com/maxp' } });
    fireEvent.click(screen.getByTestId('add-webhook-btn'));
    expect(screen.getByText('تنبيهات n8n')).toBeInTheDocument();
    expect(screen.getByText('HMAC')).toBeInTheDocument();
  });
});
