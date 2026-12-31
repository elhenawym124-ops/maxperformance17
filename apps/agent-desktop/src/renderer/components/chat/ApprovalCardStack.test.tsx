import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApprovalCardStack } from './ApprovalCardStack';
import type { UnifiedApprovalDraft } from './types';

const DRAFTS: UnifiedApprovalDraft[] = [
  { id: 'ap-1', tool: 'update_product_price', args: { productId: 'p1', price: 250 } },
  { id: 'ap-2', tool: 'create_discount_coupon', args: { code: 'SAVE10', percent: 10 } },
];

describe('ApprovalCardStack', () => {
  it('renders nothing when no approvals are pending', () => {
    const { container } = render(
      <ApprovalCardStack pending={[]} busyIds={[]} onDecide={vi.fn()} onExpandAll={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows stacked counter, cycles between queued approvals, and expands side panel', () => {
    const onExpandAll = vi.fn();
    render(
      <ApprovalCardStack pending={DRAFTS} busyIds={[]} onDecide={vi.fn()} onExpandAll={onExpandAll} />,
    );

    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'الطلب التالي' }));
    expect(screen.getByText('2 / 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /مراجعة \(2\)/ }));
    expect(onExpandAll).toHaveBeenCalledTimes(1);
  });
});
