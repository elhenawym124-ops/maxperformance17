import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PromptQueuePanel } from './PromptQueuePanel';

describe('PromptQueuePanel', () => {
  it('renders queued prompts and handles steer, remove, and clear actions', () => {
    const onSteer = vi.fn();
    const onRemove = vi.fn();
    const onClear = vi.fn();
    const items = [
      { id: 'q1', text: 'حلّل مبيعات اليوم' },
      { id: 'q2', text: 'اعمل تقرير PDF' },
    ];
    render(<PromptQueuePanel items={items} onSteer={onSteer} onRemove={onRemove} onClear={onClear} />);

    expect(screen.getByText('في الانتظار (2)')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'توجيه فوري' })[0]);
    expect(onSteer).toHaveBeenCalledWith(items[0]);

    fireEvent.click(screen.getAllByRole('button', { name: 'إزالة من الطابور' })[1]);
    expect(onRemove).toHaveBeenCalledWith('q2');

    fireEvent.click(screen.getByRole('button', { name: 'مسح الكل' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
