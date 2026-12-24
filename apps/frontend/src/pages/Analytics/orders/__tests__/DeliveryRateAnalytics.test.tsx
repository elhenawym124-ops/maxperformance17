// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DeliveryRateAnalytics from '../DeliveryRateAnalytics';
import analyticsService from '../../../../services/analyticsService';
import { shippingReportsService } from '../../../../services/shippingReportsService';

vi.mock('../../../../components/common/PeriodSelector', () => ({
  default: ({ onRangeChange }: { onRangeChange?: (range: { period: string; startDate: string; endDate: string }) => void }) => {
    React.useEffect(() => {
      onRangeChange?.({ period: '30', startDate: '2026-11-25', endDate: '2026-12-24' });
    }, [onRangeChange]);
    return <div />;
  },
}));

vi.mock('../../../../components/ui/DeferredResponsiveContainer', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('recharts', () => ({
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}));

vi.mock('../../../../services/analyticsService', () => ({
  default: { getDeliveryRateAnalytics: vi.fn() },
}));

vi.mock('../../../../services/shippingReportsService', () => ({
  shippingReportsService: { getByShippingCompany: vi.fn() },
}));

describe('DeliveryRateAnalytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(analyticsService.getDeliveryRateAnalytics).mockResolvedValue({
      success: true,
      data: {
        summary: {
          totalOrders: 100,
          deliveredOrders: 80,
          shippedOrders: 5,
          cancelledOrders: 5,
          returnedOrders: 10,
          deliveryRate: '80.00',
          failureRate: '15.00',
          pendingOrders: 10,
        },
        regionPerformance: [
          { name: 'القاهرة', total: 50, delivered: 42, cancelled: 3, returned: 5, deliveryRate: '84.00' },
        ],
      },
    });
    vi.mocked(shippingReportsService.getByShippingCompany).mockResolvedValue({
      success: true,
      range: { from: '2026-11-25', to: '2026-12-24' },
      rows: [
        {
          shippingCompanyId: 'carrier-turbo',
          name: 'Turbo',
          providerKey: 'TURBO',
          isActive: true,
          shipments: 20,
          delivered: 14,
          returned: 3,
          failed: 0,
          cancelled: 1,
          inProgress: 2,
          deliveryRate: 70,
          returnRate: 15,
          avgDeliveryHours: 12.5,
          avgDeliverySamples: 14,
          avgDeliveryCoveragePct: 100,
          codCollected: 1000,
        },
      ],
      totals: {
        totalShipments: 20, delivered: 14, returned: 3, failed: 0, cancelled: 1, inProgress: 2,
        deliveryRate: 70, returnRate: 15, avgDeliveryHours: 12.5,
        avgDeliverySamples: 14, avgDeliveryCoveragePct: 100, codCollected: 1000,
      },
      generatedAt: '2026-12-24T00:00:00Z',
    });
  });

  afterEach(() => cleanup());

  it('renders order delivery summary and real carrier comparison data', async () => {
    render(
      <MemoryRouter>
        <DeliveryRateAnalytics />
      </MemoryRouter>,
    );

    expect(screen.getByText('تحليلات سرعة ونسب نجاح الشحن')).toBeInTheDocument();

    await waitFor(() => {
      expect(analyticsService.getDeliveryRateAnalytics).toHaveBeenCalledWith('30', '2026-11-25', '2026-12-24');
      expect(shippingReportsService.getByShippingCompany).toHaveBeenCalledWith({
        from: '2026-11-25',
        to: '2026-12-24',
      });
      expect(screen.getByText('Turbo')).toBeInTheDocument();
      expect(screen.getByText('80.0%')).toBeInTheDocument();
      expect(screen.getByText('12.5 ساعة')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'التقرير الكامل' })).toHaveAttribute(
        'href',
        '/shipping-companies/performance',
      );
    });
  });
});
