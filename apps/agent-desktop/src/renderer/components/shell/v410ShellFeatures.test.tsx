import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/contract';
import { MakeItYoursModal } from './MakeItYoursModal';
import { UsageStatsCard } from './UsageStatsCard';

describe('UsageStatsCard & MakeItYoursModal', () => {
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('renders live credits balance, daily bar, and low-balance top-up link', async () => {
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      control: {
        getCredits: vi.fn().mockResolvedValue({
          success: true,
          credits: { balance: 120, dailyLimit: 500, usedToday: 440, lowBalance: true, currency: 'EGP' },
        }),
      },
      os: { openExternal: vi.fn().mockResolvedValue({ success: true }) },
    };

    render(<UsageStatsCard serverUrl="https://maxp.online" companyId="c1" />);
    await waitFor(() => expect(screen.getByText('120')).toBeInTheDocument());
    expect(screen.getByText('شحن الرصيد')).toBeInTheDocument();
  });

  it('walks through both onboarding steps and saves preferences cleanly', () => {
    const onUpdate = vi.fn().mockResolvedValue(true);
    const onClose = vi.fn();
    render(
      <MakeItYoursModal open settings={DEFAULT_SETTINGS} onUpdateSettings={onUpdate} onClose={onClose} />,
    );

    expect(screen.getByText('المحادثات والمتصفح الحي')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /اجعله بطريقتك/ }));

    fireEvent.click(screen.getByRole('button', { name: 'داكن' }));
    expect(onUpdate).toHaveBeenCalledWith({ theme: 'dark' });

    fireEvent.click(screen.getByRole('button', { name: 'ابدأ العمل' }));
    expect(onUpdate).toHaveBeenCalledWith({ onboardingCompleted: true });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
