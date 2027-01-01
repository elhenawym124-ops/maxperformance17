import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClarifyBatchCard } from './ClarifyBatchCard';
import {
  ContextStatusStrip,
  loadPinnedContext,
  prependPinnedContextBlock,
  togglePinnedContextItem,
} from './ContextPinAndMeter';
import { GlobalEstopButton } from '@/components/shell/GlobalEstopButton';

describe('v4.10.0 Package A UI: ClarifyBatchCard, Context Pin & Meter, and Global ESTOP', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('collects multi-question single and multi-select choices in ClarifyBatchCard and submits one formatted reply', () => {
    const onSubmit = vi.fn();
    const onDismiss = vi.fn();

    render(
      <ClarifyBatchCard
        batch={{
          title: 'تفاصيل حملة العيد',
          questions: [
            { id: 'discount', question: 'نسبة الخصم؟', choices: ['10%', '15%', '20%'] },
            { id: 'channels', question: 'القنوات؟', choices: ['واتساب', 'ميتا'], multi_select: true },
          ],
        }}
        onSubmit={onSubmit}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByTestId('clarify-submit-btn')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '15%' }));
    fireEvent.click(screen.getByRole('button', { name: 'واتساب' }));
    fireEvent.click(screen.getByRole('button', { name: 'ميتا' }));

    fireEvent.click(screen.getByTestId('clarify-submit-btn'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = onSubmit.mock.calls[0][0] as string;
    expect(sent).toContain('15%');
    expect(sent).toContain('واتساب، ميتا');
  });

  it('persists pinned context messages, prepends them to prompts, and expands Context Breakdown Meter', () => {
    const scope = 'a1:s1';
    const first = togglePinnedContextItem(scope, { id: 'm1', text: 'جدول الأسعار المعتمد: الشحن 45 جنيه والخصم 10%' });
    expect(first.pinned).toBe(true);
    expect(loadPinnedContext(scope)).toHaveLength(1);

    const wrapped = prependPinnedContextBlock(first.items, 'احسب هامش الربح الآن');
    expect(wrapped).toContain('[سياق مثبّت من التاجر');
    expect(wrapped).toContain('الشحن 45 جنيه');

    const onUnpin = vi.fn();
    render(
      <ContextStatusStrip
        pins={first.items}
        telemetry={{ promptTokens: 42000, tokenBudget: 50000, cacheHitRatio: 0.72, offeredToolCount: 14, memoryRecalledCount: 3 }}
        onUnpin={onUnpin}
        onClearPins={vi.fn()}
      />,
    );

    expect(screen.getByTestId('context-status-strip')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('context-breakdown-toggle'));
    expect(screen.getByTestId('context-breakdown-panel')).toBeInTheDocument();
    expect(screen.getByText('72%')).toBeInTheDocument();
  });

  it('engages Global ESTOP (pauses agents + browser kill switch) and resumes cleanly', async () => {
    const setPause = vi.fn().mockResolvedValue({ success: true, paused: true });
    const setKillSwitch = vi.fn().mockResolvedValue({ success: true });
    const onEngaged = vi.fn();

    (window as unknown as { electronAPI: unknown }).electronAPI = {
      control: {
        getPause: vi.fn().mockResolvedValue({ success: true, paused: false }),
        setPause,
      },
      browser: { setKillSwitch },
    };

    render(<GlobalEstopButton onEngaged={onEngaged} />);
    fireEvent.click(screen.getByTestId('global-estop-trigger'));
    expect(screen.getByTestId('global-estop-popover')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب الإيقاف الطارئ'), { target: { value: 'مراجعة أسعار طارئة' } });
    fireEvent.click(screen.getByTestId('global-estop-confirm'));

    await waitFor(() => expect(screen.getByTestId('global-estop-resume')).toBeInTheDocument());
    expect(setPause).toHaveBeenCalledWith(true, 'مراجعة أسعار طارئة');
    expect(setKillSwitch).toHaveBeenCalledWith(true);
    expect(onEngaged).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('global-estop-resume'));
    await waitFor(() => expect(screen.getByTestId('global-estop-trigger')).toBeInTheDocument());
    expect(setPause).toHaveBeenCalledWith(false);
    expect(setKillSwitch).toHaveBeenCalledWith(false);
  });
});
