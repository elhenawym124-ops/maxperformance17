// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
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
  currency: 'EGP',
  rows: [
    {
      shippingCompanyId: 'carrier-turbo',
      name: 'Turbo',
      providerKey: 'TURBO',
      isActive: true,
      shipments: 12,
      delivered: 10,
      returned: 2,
      failed: 0,
      cancelled: 0,
      inProgress: 0,
      resolvedCount: 12,
      deliveryRate: 83.3,
      returnRate: 16.7,
      avgDeliveryHours: 15,
      avgDeliverySamples: 8,
      avgDeliveryCoveragePct: 80,
      avgActualCost: 65,
      avgShippingCharge: 80,
      shippingMarginPerShipment: 15,
      costSamples: 8,
      costCoveragePct: 80,
      codCollected: 3500,
    },
    {
      shippingCompanyId: 'carrier-bosta',
      name: 'Bosta',
      providerKey: 'BOSTA',
      isActive: true,
      shipments: 11,
      delivered: 6,
      returned: 3,
      failed: 1,
      cancelled: 0,
      inProgress: 1,
      resolvedCount: 10,
      deliveryRate: 60,
      returnRate: 30,
      avgDeliveryHours: 0,
      avgDeliverySamples: 0,
      avgDeliveryCoveragePct: 0,
      avgActualCost: null,
      avgShippingCharge: null,
      shippingMarginPerShipment: null,
      costSamples: 0,
      costCoveragePct: 0,
      codCollected: 2200,
    },
    {
      shippingCompanyId: 'carrier-qp',
      name: 'QP Express',
      providerKey: 'QP_EXPRESS',
      isActive: false,
      shipments: 0,
      delivered: 0,
      returned: 0,
      failed: 0,
      cancelled: 0,
      inProgress: 0,
      resolvedCount: 0,
      deliveryRate: 0,
      returnRate: 0,
      avgDeliveryHours: 0,
      avgDeliverySamples: 0,
      avgDeliveryCoveragePct: 0,
      avgActualCost: null,
      avgShippingCharge: null,
      shippingMarginPerShipment: null,
      costSamples: 0,
      costCoveragePct: 0,
      codCollected: 0,
    },
  ],
  totals: {
    totalShipments: 23,
    delivered: 16,
    returned: 5,
    failed: 1,
    cancelled: 0,
    inProgress: 1,
    resolvedCount: 22,
    deliveryRate: 72.7,
    returnRate: 22.7,
    avgDeliveryHours: 15,
    avgDeliverySamples: 8,
    avgDeliveryCoveragePct: 50,
    avgActualCost: 65,
    avgShippingCharge: 80,
    shippingMarginPerShipment: 15,
    costSamples: 8,
    costCoveragePct: 50,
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

  it('loads external carrier comparison, hides inactive zero rows by default, and renders cost margin table', async () => {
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
      expect(screen.getAllByText('Turbo').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Bosta').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('QP Express')).not.toBeInTheDocument();
      expect(screen.getAllByText('83.3%').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/3,500\.00 EGP/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/8 شحنة/).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('التكلفة المسجلة وفرق الشحن')).toBeInTheDocument();
      expect(screen.getByText('غير مسجل')).toBeInTheDocument();
      expect(screen.getAllByText(/\+15\.00 EGP/).length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('…')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('QP Express')).toBeInTheDocument();
  });

  it('matches Arabic carrier aliases in search and updates totals dynamically', async () => {
    render(
      <MemoryRouter>
        <ShippingCompaniesPerformance />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Turbo').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('5,700.00 EGP')).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText('بحث بشركة الشحن...');
    fireEvent.change(input, { target: { value: 'تربو' } });

    expect(screen.getAllByText('Turbo').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Bosta')).not.toBeInTheDocument();
    expect(screen.queryByText('5,700.00 EGP')).not.toBeInTheDocument();
    expect(screen.getAllByText('إجمالي نتائج البحث').length).toBeGreaterThanOrEqual(1);

    fireEvent.change(input, { target: { value: 'شركة غير موجودة' } });
    expect(screen.getByText('لا توجد شركات شحن مطابقة للبحث')).toBeInTheDocument();
    expect(screen.queryByText('إجمالي نتائج البحث')).not.toBeInTheDocument();
  });

  it('shows empty state and disables CSV export when totalShipments is zero', async () => {
    vi.mocked(shippingReportsService.getByShippingCompany).mockResolvedValue({
      ...mockReport,
      rows: [mockReport.rows[2]],
      totals: { ...mockReport.totals, totalShipments: 0, delivered: 0, returned: 0, codCollected: 0, costSamples: 0 },
    });

    render(
      <MemoryRouter>
        <ShippingCompaniesPerformance />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('لا توجد شحنات مسجلة لشركات الشحن في هذه الفترة')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /تصدير CSV/ })).toBeDisabled();
    });
  });

  it('displays Arabic error message from API response', async () => {
    vi.mocked(shippingReportsService.getByShippingCompany).mockRejectedValue({
      message: 'Request failed with status code 403',
      response: { data: { message: 'ليس لديك صلاحية لهذا الإجراء' } },
    });

    render(
      <MemoryRouter>
        <ShippingCompaniesPerformance />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('ليس لديك صلاحية لهذا الإجراء')).toBeInTheDocument();
    });
  });
});
