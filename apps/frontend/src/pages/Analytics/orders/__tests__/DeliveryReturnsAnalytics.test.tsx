// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DeliveryReturnsAnalytics from '../DeliveryReturnsAnalytics';
import analyticsService from '../../../../services/analyticsService';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback?: string) => fallback ?? _key }),
}));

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
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: () => null,
  Cell: () => null,
  Tooltip: () => null,
}));

vi.mock('../../../../services/analyticsService', () => ({
  default: { getDeliveryReturnsLogisticsAnalytics: vi.fn() },
}));

vi.mock('../deliveryReturns/DeliveryReturnsKpis', () => ({ DeliveryReturnsKpis: () => null }));
vi.mock('../deliveryReturns/DeliveryReturnsReasonsCard', () => ({ DeliveryReturnsReasonsCard: () => null }));
vi.mock('../deliveryReturns/DeliveryReturnsGovTable', () => ({ DeliveryReturnsGovTable: () => null }));
vi.mock('../deliveryReturns/DeliveryReturnsProductsTable', () => ({ DeliveryReturnsProductsTable: () => null }));
vi.mock('../deliveryReturns/DeliveryReturnsConfirmationTable', async () => {
  const actual = await vi.importActual<typeof import('../deliveryReturns/DeliveryReturnsConfirmationTable')>(
    '../deliveryReturns/DeliveryReturnsConfirmationTable',
  );
  return {
    ...actual,
    DeliveryReturnsConfirmationTable: ({ rows }: { rows: Array<{ key: string }> }) => (
      <div data-testid="confirmation-table">{rows.map((r) => r.key).join('|')}</div>
    ),
  };
});
vi.mock('../deliveryReturns/DeliveryReturnsBranchesTable', () => ({
  DeliveryReturnsBranchesTable: ({ branches, firstColumnLabel }: { branches: Array<{ name: string }>; firstColumnLabel?: string }) => (
    <div data-testid="performance-table" data-label={firstColumnLabel ?? 'الفرع'}>
      {branches.map((b) => b.name).join('|')}
    </div>
  ),
}));

const row = (name: string) => ({
  name, totalShipped: 10, delivered: 7, returned: 2, inTransit: 1,
  deliveryRate: 77.8, closedReturnRate: 22.2, returnRate: 20, codCollected: 1000, lostShipping: 50,
});

describe('DeliveryReturnsAnalytics carrier and branch separation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(analyticsService.getDeliveryReturnsLogisticsAnalytics).mockResolvedValue({
      success: true,
      data: {
        summary: {
          totalOrders: 12, preDispatchCancelledCount: 0, preDispatchPendingCount: 0, totalShipped: 10,
          deliveredOrders: 7, returnedOrders: 2, inTransitOrders: 1, closedOrders: 9,
          closedDeliveryRate: 77.8, closedReturnRate: 22.2, shippedDeliveryRate: 70, returnRate: 20,
          inTransitRate: 10, codDeliveredRevenue: 1000, lostShippingCost: 50, returnedInventoryValue: 0,
          inTransitRevenue: 0, restockedCount: 0, pendingWithCarrierCount: 0, restockedValue: 0,
          pendingCarrierValue: 0, stockRecoveryRate: 0,
        },
        carriers: [row('Turbo'), row('Mega')],
        branches: [row('فرع الضبعة')],
        governorates: [], returnReasons: [], restockStatus: {}, topReturnedProducts: [],
      },
    } as any);
  });

  afterEach(() => cleanup());

  const renderPage = () => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <DeliveryReturnsAnalytics />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  it('shows carriers and branches as separate tabs and separate datasets', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByText('أداء فروع الشحن (أبرز النتائج)')).toBeInTheDocument());
    expect(screen.getByText('أداء شركات الشحن (أبرز النتائج)')).toBeInTheDocument();

    const overviewTables = screen.getAllByTestId('performance-table');
    expect(overviewTables[0]).toHaveAttribute('data-label', 'شركة الشحن');
    expect(overviewTables[0]).toHaveTextContent('Turbo|Mega');
    expect(overviewTables[1]).toHaveAttribute('data-label', 'الفرع');
    expect(overviewTables[1]).toHaveTextContent('فرع الضبعة');

    fireEvent.click(screen.getByRole('button', { name: /شركات الشحن \(2\)/ }));
    let table = screen.getByTestId('performance-table');
    expect(table).toHaveAttribute('data-label', 'شركة الشحن');
    expect(table).toHaveTextContent('Turbo|Mega');
    expect(table).not.toHaveTextContent('فرع الضبعة');

    fireEvent.click(screen.getByRole('button', { name: /الفروع \(1\)/ }));
    table = screen.getByTestId('performance-table');
    expect(table).toHaveAttribute('data-label', 'الفرع');
    expect(table).toHaveTextContent('فرع الضبعة');
    expect(table).not.toHaveTextContent('Turbo');
  });

  it('shows confirmation source tab right after carriers and treats missing fields as empty', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByRole('button', { name: /شركات الشحن \(2\)/ })).toBeInTheDocument());

    const carriersTab = screen.getByRole('button', { name: /شركات الشحن \(2\)/ });
    const confirmationTab = screen.getByRole('button', { name: /مصدر التأكيد \(0\)/ });
    expect(carriersTab.nextElementSibling).toBe(confirmationTab);

    fireEvent.click(confirmationTab);
    expect(screen.getByTestId('confirmation-table')).toHaveTextContent('');
    expect(screen.getByRole('button', { name: /CSV/i })).toBeDisabled();
  });
});
