// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ShippingCompaniesPerformance from '../ShippingCompaniesPerformance';
import { shippingReportsService } from '../../../services/shippingReportsService';

vi.mock('../../../components/common/PeriodSelector', () => ({
  default: ({ onRangeChange }: { onRangeChange?: (range: { period: string; startDate: string; endDate: string }) => void }) => {
    React.useEffect(() => {
      onRangeChange?.({ period: '30', startDate: '2026-11-01', endDate: '2026-11-30' });
    }, [onRangeChange]);
    return <div data-testid="period-selector" />;
  },
}));

vi.mock('../../../services/shippingReportsService', () => ({
  shippingReportsService: {
    getByShippingCompany: vi.fn(),
  },
}));

const mockReport = {
  success: true,
  range: { from: '2026-11-01', to: '2026-11-30' },
  rows: [
    {
      shippingCompanyId: 'carrier-turbo',
      name: 'تربو',
      providerKey: 'TURBO',
      isActive: true,
      shipments: 12,
      delivered: 10,
      returned: 2,
      failed: 0,
      cancelled: 0,
      inProgress: 0,
      deliveryRate: 83.3,
      returnRate: 16.7,
      avgDeliveryHours: 15,
      codCollected: 3500,
    },
    {
      shippingCompanyId: 'carrier-bosta',
      name: 'بوسطة',
      providerKey: 'BOSTA',
      isActive: true,
      shipments: 11,
      delivered: 6,
      returned: 3,
      failed: 1,
      cancelled: 0,
      inProgress: 1,
      deliveryRate: 54.5,
      returnRate: 27.3,
      avgDeliveryHours: 12,
      codCollected: 2200,
    },
  ],
  totals: {
    totalShipments: 23,
    delivered: 16,
    returned: 5,
    failed: 1,
    cancelled: 0,
    inProgress: 1,
    deliveryRate: 69.6,
    returnRate: 21.7,
    avgDeliveryHours: 14,
    codCollected: 5700,
  },
  generatedAt: '2026-12-24T00:00:00Z',
};

describe('ShippingCompaniesPerformance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(shippingReportsService.getByShippingCompany).mockResolvedValue(mockReport);
  });

  afterEach(() => {
    cleanup();
  });

  it('loads external carrier comparison for the selected period', async () => {
    render(
      <MemoryRouter>
        <ShippingCompaniesPerformance />
      </MemoryRouter>,
    );

    expect(screen.getByText('مقارنة أداء شركات الشحن')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /شركات الشحن/ })).toHaveAttribute('href', '/shipping-companies');

    await waitFor(() => {
      expect(shippingReportsService.getByShippingCompany).toHaveBeenCalledWith({
        from: '2026-11-01',
        to: '2026-11-30',
      });
      expect(screen.getByText('تربو')).toBeInTheDocument();
      expect(screen.getByText('بوسطة')).toBeInTheDocument();
      expect(screen.getAllByText('83.3%').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/3,500\.00/).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('shows empty state when there are no carrier shipments', async () => {
    vi.mocked(shippingReportsService.getByShippingCompany).mockResolvedValue({
      ...mockReport,
      rows: [],
      totals: { ...mockReport.totals, totalShipments: 0, delivered: 0, returned: 0, codCollected: 0 },
    });

    render(
      <MemoryRouter>
        <ShippingCompaniesPerformance />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('لا توجد شحنات مسجلة لشركات الشحن في هذه الفترة')).toBeInTheDocument();
    });
  });
});
