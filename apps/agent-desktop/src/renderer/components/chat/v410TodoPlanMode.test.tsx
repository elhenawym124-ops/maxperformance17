import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TodoPlanSnapshot } from '@shared/contract';
import { LiveTodoPlanBar } from './LiveTodoPlanBar';
import {
  buildExecuteApprovedPlanPrompt,
  buildPlanModePrompt,
  extractTodoPlanFromMessages,
  isPlanSlashCommand,
  normalizeTodoPlan,
  shouldAcceptTodoUpdate,
} from './todoPlan';
import { UnifiedChatComposer } from './UnifiedChatComposer';

describe('v4.10.0 Agent Planning (/خطة Plan Mode) & Live Todo Checklist Bar', () => {
  it('detects /خطة and /plan slash commands and builds prompt-cache-safe Plan Mode directives', () => {
    expect(isPlanSlashCommand('/خطة رفع مبيعات العيد')).toBe(true);
    expect(isPlanSlashCommand('/plan launch Eid campaign')).toBe(true);
    expect(isPlanSlashCommand('اعرض مبيعات اليوم')).toBe(false);

    const wrapped = buildPlanModePrompt('/خطة تخفيض المرتجعات 20%');
    expect(wrapped).toContain('وضع التخطيط فقط');
    expect(wrapped).toContain('manage_todo');
    expect(wrapped).toContain('تخفيض المرتجعات 20%');
  });

  it('normalizes status aliases, enforces monotonic revisions, and hydrates persisted plans from history', () => {
    const rev1 = normalizeTodoPlan({
      title: 'خطة إطلاق سوان',
      revision: 1,
      tasks: [
        { id: 1, title: 'جرد المقاسات', status: 'completed' },
        { id: 2, title: 'تجهيز الإعلان', status: 'active' },
      ],
    });
    expect(rev1?.completed_tasks).toBe(1);
    expect(rev1?.tasks[0].status).toBe('DONE');
    expect(rev1?.tasks[1].status).toBe('IN_PROGRESS');

    const stale = normalizeTodoPlan({ title: 'قديمة', revision: 0, tasks: [{ id: 1, title: 'x', status: 'PENDING' }] });
    const rev2 = normalizeTodoPlan({ title: 'خطة إطلاق سوان', revision: 2, tasks: [{ id: 1, title: 'جرد المقاسات', status: 'DONE' }] });
    expect(shouldAcceptTodoUpdate(rev2, rev1)).toBe(false);
    expect(shouldAcceptTodoUpdate(rev1, rev2)).toBe(true);
    expect(shouldAcceptTodoUpdate(rev1, stale)).toBe(true);

    const hydrated = extractTodoPlanFromMessages([
      {
        id: 'm1',
        role: 'agent',
        text: '### 📋 خطة مراجعة الشحنات:\n- ✅ **خطوة 1:** جلب المتأخرات `[DONE]`\n- ⏳ **خطوة 2:** إرسال تنبيه لبوسطة `[IN_PROGRESS]`',
      },
    ]);
    expect(hydrated?.title).toBe('خطة مراجعة الشحنات');
    expect(hydrated?.tasks).toHaveLength(2);
    expect(hydrated?.completed_tasks).toBe(1);
  });

  it('renders LiveTodoPlanBar with progress, subtasks, collapse toggle, and 1-click execute CTA', () => {
    const plan: TodoPlanSnapshot = {
      title: 'خطة حملة العيد',
      total_tasks: 3,
      completed_tasks: 1,
      in_progress_tasks: 1,
      revision: 2,
      tasks: [
        { id: 1, title: 'مراجعة المخزون المتاح', status: 'DONE' },
        { id: 2, title: 'إعداد خصم الكولكشن', status: 'IN_PROGRESS' },
        { id: 3, title: 'تجهيز كوبي واتساب', status: 'PENDING', parent: 2 },
      ],
    };
    const onExecute = vi.fn();
    const onDismiss = vi.fn();

    render(
      <LiveTodoPlanBar
        plan={plan}
        awaitingExecution={true}
        onExecutePlan={onExecute}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByTestId('live-todo-plan-bar')).toBeInTheDocument();
    expect(screen.getByText('خطة حملة العيد')).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('تجهيز كوبي واتساب')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('execute-approved-plan-btn'));
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(buildExecuteApprovedPlanPrompt(plan)).toContain('manage_todo');

    fireEvent.click(screen.getByLabelText('إخفاء قائمة المهام'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders Plan Mode toggle and read-only banner inside UnifiedChatComposer', () => {
    const onTogglePlanMode = vi.fn();
    render(
      <UnifiedChatComposer
        agentName="عمر"
        mode="manager"
        onModeChange={vi.fn()}
        input=""
        setInput={vi.fn()}
        attachments={[]}
        setAttachments={vi.fn()}
        sending={false}
        onSend={vi.fn()}
        onStop={vi.fn()}
        planMode={true}
        onTogglePlanMode={onTogglePlanMode}
      />,
    );

    expect(screen.getByTestId('plan-mode-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('plan-mode-toggle'));
    expect(onTogglePlanMode).toHaveBeenCalledTimes(1);
  });
});
