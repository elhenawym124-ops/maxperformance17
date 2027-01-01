import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRecord, ScheduleItem } from '@shared/contract';
import { LiveToolSteps } from '@/components/chat/LiveToolSteps';
import { PromptQueuePanel } from '@/components/chat/PromptQueuePanel';
import { parseNaturalRoutine } from './nlRoutineParser';
import { computeRoutineResultDiff, RoutinesInbox } from './RoutinesInbox';

const AGENTS: AgentRecord[] = [
  { id: 'a1', name: 'عمر', role: 'SUPER_ORCHESTRATOR' },
];

const SCHEDULES: ScheduleItem[] = [
  {
    id: 's1',
    source: 'agent',
    agentId: 'a1',
    taskType: 'daily_brief',
    instruction: 'ملخص المبيعات اليومي',
    scheduleType: 'DAILY',
    enabled: true,
    targetTime: '09:00',
    nextRunAt: '2027-01-02T09:00:00Z',
    lastRunAt: '2027-01-01T09:00:00Z',
    lastResult: 'مبيعات اليوم 42,000 جنيه\nمرتجعات بوسطة 2.1%',
    lastFailed: false,
  },
  {
    id: 's2',
    source: 'agent',
    agentId: 'a1',
    taskType: 'competitor_check',
    instruction: 'فحص أسعار المنافسين',
    scheduleType: 'DAILY',
    enabled: true,
    targetTime: '11:00',
    nextRunAt: '2027-01-02T11:00:00Z',
    lastRunAt: '2027-01-01T11:00:00Z',
    lastResult: 'تعذر الوصول للموقع',
    lastFailed: true,
  },
];

describe('v4.13.0 Competitor Intelligence & Hermes Desktop UX Upgrades', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('parses natural-language Arabic & English routine instructions cleanly', () => {
    const morning = parseNaturalRoutine('كل يوم 9 الصبح راجع مرتجعات بوسطة وابعتلي الخلاصة');
    expect(morning).not.toBeNull();
    expect(morning?.mode).toBe('DAILY');
    expect(morning?.targetTime).toBe('09:00');
    expect(morning?.instruction).toContain('مرتجعات بوسطة');

    const evening = parseNaturalRoutine('يومياً الساعة 8:30 مساءً لخص مبيعات اليوم');
    expect(evening?.targetTime).toBe('20:30');

    const evt = parseNaturalRoutine('لو منافس نزل سعره 10% قارن واقترح عرض بديل');
    expect(evt?.mode).toBe('EVENT');
    expect(evt?.threshold).toBe('10');
  });

  it('supports Unread filter, Failed badge, Archive, and result diff in RoutinesInbox v2', () => {
    const diff = computeRoutineResultDiff(
      'مبيعات اليوم 35,000 جنيه\nمرتجعات بوسطة 2.1%',
      'مبيعات اليوم 42,000 جنيه\nمرتجعات بوسطة 2.1%\nتنبيه نفاذ مقاس 39',
    );
    expect(diff).toContain('مبيعات اليوم 42,000 جنيه');
    expect(diff).toContain('تنبيه نفاذ مقاس 39');
    expect(diff).not.toContain('مرتجعات بوسطة 2.1%');

    render(
      <RoutinesInbox
        scope="u1:c1"
        schedules={SCHEDULES}
        agents={AGENTS}
        onReplyInChat={vi.fn()}
      />,
    );

    expect(screen.getByTestId('inbox-filter-unread')).toHaveTextContent('غير المقروء (2)');
    expect(screen.getByText('فشل')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('inbox-filter-unread'));
    expect(screen.getByTestId('inbox-filter-unread')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('inbox-archive-agent:s2'));
    expect(screen.getByTestId('inbox-filter-all')).toHaveTextContent('الكل (1)');
  });

  it('renders a compact 2-row faded live trail in LiveToolSteps and expands all steps on click', () => {
    const steps = [
      { callId: '1', name: 'web_search', status: 'success' as const, durationMs: 400 },
      { callId: '2', name: 'competitor_read_store', status: 'success' as const, durationMs: 900 },
      { callId: '3', name: 'competitor_transcribe_video', status: 'success' as const, durationMs: 1200 },
      { callId: '4', name: 'competitor_battlecard', status: 'running' as const },
    ];

    render(<LiveToolSteps steps={steps} live />);
    const expandBtn = screen.getByTestId('tool-trail-expand');
    expect(expandBtn).toHaveTextContent('+2');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    fireEvent.click(expandBtn);
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });

  it('renders queued attachment image thumbnails inside PromptQueuePanel', () => {
    render(
      <PromptQueuePanel
        items={[
          {
            id: 'q1',
            text: 'قارن الصورة دي بصفحة المنافس',
            attachments: [{ name: 'shot.jpg', previewUrl: 'data:image/jpeg;base64,abc' }],
          },
        ]}
        onSteer={vi.fn()}
        onRemove={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByTestId('queued-attachment-preview')).toBeInTheDocument();
    expect(screen.getByAltText('shot.jpg')).toBeInTheDocument();
  });
});
