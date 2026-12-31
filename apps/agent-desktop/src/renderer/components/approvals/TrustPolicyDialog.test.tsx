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
  it('hides monetary ceiling inputs for non-monetary count_only tools like report_platform_request', async () => {
    createTrustPolicy.mockResolvedValue({ success: true, policy: { id: 'p-nonfin' } });
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <TrustPolicyDialog
        open={true}
        onClose={onClose}
        tool="report_platform_request"
        label="رفع طلب للمنصة"
        agentId="agent-reem"
        agentName="ريم"
        onSaved={onSaved}
      />,
    );

    expect(screen.queryByLabelText(/السقف الأقصى/)).toBeNull();
    expect(screen.queryByLabelText(/النسبة/)).toBeNull();
    fireEvent.change(screen.getByLabelText('الحد اليومي للعمليات'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: '7 أيام' }));
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل السياسة' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createTrustPolicy).toHaveBeenCalledWith(
      {
        tool: 'report_platform_request',
        agentId: 'agent-reem',
        dailyLimit: 5,
        expiresInDays: 7,
      },
      undefined,
    );
  });

  it('saves amount_and_percent tool with separate percent, EGP ceiling, daily spend cap, and dailyLimit', async () => {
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

    fireEvent.change(screen.getByLabelText('الحد الأقصى للنسبة (%)'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('السقف الأقصى للعملية (ج.م)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('السقف الإجمالي اليومي (ج.م)'), { target: { value: '3000' } });
    fireEvent.change(screen.getByLabelText('الحد اليومي للعمليات'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل السياسة' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createTrustPolicy).toHaveBeenCalledWith(
      {
        tool: 'discount_create',
        agentId: 'agent-1',
        maxValue: 500,
        maxPercent: 25,
        dailyAmountLimit: 3000,
        dailyLimit: 12,
      },
      'company-2',
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('allows switching to Full Permissions mode (*) with optional unrestricted override', async () => {
    createTrustPolicy.mockResolvedValue({ success: true, policy: { id: 'p-full', tool: '*', allowAllTools: true } });
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <TrustPolicyDialog
        open={true}
        onClose={onClose}
        tool="report_platform_request"
        label="رفع طلب للمنصة"
        agentId="agent-reem"
        agentName="ريم"
        saveLabel="تفعيل واعتماد هذا الطلب"
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /كامل الصلاحيات/ }));
    fireEvent.click(screen.getByLabelText(/كامل الصلاحيات بلا استثناء/));
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل كامل الصلاحيات واعتماد الطلب' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createTrustPolicy).toHaveBeenCalledWith(
      {
        tool: '*',
        agentId: 'agent-reem',
        allowAllTools: true,
        unlimitedDaily: true,
        dailyLimit: null,
      },
      undefined,
    );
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

  it('supports session-scoped duration and domain allowlist for desktop_browser_act', async () => {
    createTrustPolicy.mockResolvedValue({ success: true, policy: { id: 'p-browser' } });
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <TrustPolicyDialog
        open={true}
        onClose={onClose}
        tool="desktop_browser_act"
        label="التحكم في المتصفح المكتبي"
        agentId="agent-media"
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByLabelText('النطاقات المسموحة للمتصفح (اختياري)'), {
      target: { value: 'maxp.online, business.facebook.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'ساعة واحدة' }));
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل السياسة' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createTrustPolicy).toHaveBeenCalledWith(
      {
        tool: 'desktop_browser_act',
        agentId: 'agent-media',
        dailyLimit: 20,
        allowedDomains: ['maxp.online', 'business.facebook.com'],
        expiresInMinutes: 60,
      },
      undefined,
    );
  });
});
