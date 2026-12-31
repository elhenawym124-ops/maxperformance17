import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AgentRow } from './AgentRow';
import { SplitPane } from './SplitPane';

describe('v4.2.0 Dual Chat Split & Multi-Window controls', () => {
  it('renders SplitPane headerExtra agent switcher and handles swap & close', () => {
    const onSwap = vi.fn();
    const onClose = vi.fn();
    const onChange = vi.fn();

    render(
      <SplitPane
        primary={<div>Primary Agent</div>}
        secondary={<div>Secondary Agent</div>}
        secondaryTitle="محادثة: ندى"
        headerExtra={
          <select aria-label="اختيار الوكيل الثاني" value="a2" onChange={(e) => onChange(e.target.value)}>
            <option value="a1">كريم</option>
            <option value="a2">ندى</option>
          </select>
        }
        onSwap={onSwap}
        onClose={onClose}
      />,
    );

    expect(screen.getByText('محادثة: ندى')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('اختيار الوكيل الثاني'), { target: { value: 'a1' } });
    expect(onChange).toHaveBeenCalledWith('a1');

    fireEvent.click(screen.getByRole('button', { name: 'تبديل الشاشتين' }));
    expect(onSwap).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق العرض المقسّم' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('exposes Dual Chat Split and New Window micro-actions on AgentRow', () => {
    const onOpenSplitChat = vi.fn();
    const onOpenInNewWindow = vi.fn();

    render(
      <AgentRow
        agent={{ id: 'a1', name: 'كريم', role: 'sales' }}
        collapsed={false}
        active={false}
        waiting={false}
        unread={false}
        onSelect={vi.fn()}
        onOpenSplitChat={onOpenSplitChat}
        onOpenInNewWindow={onOpenInNewWindow}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'فتح كريم في عرض مقسّم' }));
    expect(onOpenSplitChat).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'فتح كريم في نافذة جديدة' }));
    expect(onOpenInNewWindow).toHaveBeenCalledTimes(1);
  });
});
