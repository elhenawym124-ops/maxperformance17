// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrustPolicyDialog } from './TrustPolicyDialog';

const createTrustPolicy = vi.fn();
const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('@/lib/desktopTransport', () => ({ bridge: () => ({ control: { createTrustPolicy } }) }));
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TrustPolicyDialog', () => {
  it('saves with tool, agentId, maxValue, dailyLimit and calls onSaved and onClose', async () => {
    createTrustPolicy.mockResolvedValue({ success: true, policy: { id: 'p-1' } });
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <TrustPolicyDialog
        open={true}
        onClose={onClose}
        tool="discount_create"
        label="إنشاء خصم"
        agentId="agent-1"
        companyId="company-2"
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByLabelText('السقف الأقصى (مبلغ أو نسبة)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('الحد اليومي للعمليات'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل السياسة' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createTrustPolicy).toHaveBeenCalledWith(
      {
        tool: 'discount_create',
        agentId: 'agent-1',
        maxValue: 500,
        dailyLimit: 12,
      },
      'company-2',
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows error and does not call onSaved or onClose when server refuses', async () => {
    createTrustPolicy.mockResolvedValue({ success: false, error: 'للمالك فقط' });
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <TrustPolicyDialog
        open={true}
        onClose={onClose}
        tool="discount_create"
        label="إنشاء خصم"
        agentId="agent-1"
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'تفعيل السياسة' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('للمالك فقط');
    expect(toastError).toHaveBeenCalledWith('للمالك فقط');
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
