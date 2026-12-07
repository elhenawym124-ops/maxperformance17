// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useOrderConfirmationController } from '../useOrderConfirmationController';
import {
  DEFAULT_STOREFRONT_CART_STORAGE_NAME,
  useCartStore,
} from '../../../store/useCartStore';
import { useCheckoutStore } from '../../../store/useCheckoutStore';
import { storefrontApi } from '../../../../utils/storefrontApi';

vi.mock('../../../../utils/storefrontApi', () => ({
  storefrontApi: {
    verifyKashierSession: vi.fn(),
  },
}));

vi.mock('../../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: { id: 'default', name: 'Default Store', direction: 'rtl' },
  }),
}));

vi.mock('../../../hooks/useStorefrontSettings', () => ({
  useStorefrontSettings: () => ({
    settings: {
      companyId: 'comp-ba1f9f6f',
      company: { name: 'Test Store', currency: 'EGP' },
      storefront: { settings: { storeName: 'Test Store', currency: 'EGP' } },
    },
    isLoading: false,
  }),
}));

vi.mock('../../../hooks/useStorefrontFacebookTracking', () => ({
  useStorefrontFacebookTracking: () => ({
    browserTrackingEnabled: false,
    trackPurchaseEvent: vi.fn(),
    trackAddToCartEvent: vi.fn(),
  }),
}));

vi.mock('../../../utils/conversionSuiteTracking', () => ({
  trackConversionSuiteUsage: vi.fn().mockResolvedValue(undefined),
}));

const originalClearCart = useCartStore.getState().clearCart;
const originalResetCheckout = useCheckoutStore.getState().resetCheckout;

const seedCartAndCheckout = () => {
  originalClearCart();
  useCartStore.getState().addItem(
    {
      id: 'item-1',
      productId: 'prod-1',
      name: 'منتج تجريبي',
      price: 500,
      quantity: 1,
    },
    { openCart: false },
  );
  originalResetCheckout();
  useCheckoutStore.getState().updateFormData({
    customerName: 'عميل تجريبي',
    phone: '01012345678',
    address: 'القاهرة',
  });
  useCheckoutStore.getState().setPaymentMethod('card');
};

const createWrapper = (initialEntry: string) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  };
};

describe('useOrderConfirmationController — Kashier cart & checkout clearing (ba1f9f6f)', () => {
  let clearCartSpy: ReturnType<typeof vi.fn>;
  let resetCheckoutSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    useCartStore.setState({ clearCart: originalClearCart });
    useCheckoutStore.setState({ resetCheckout: originalResetCheckout });
    seedCartAndCheckout();

    clearCartSpy = vi.fn();
    resetCheckoutSpy = vi.fn();
    useCartStore.setState({
      clearCart: () => {
        clearCartSpy();
        originalClearCart();
      },
    });
    useCheckoutStore.setState({
      resetCheckout: () => {
        resetCheckoutSpy();
        originalResetCheckout();
      },
    });
  });

  afterEach(() => {
    cleanup();
    useCartStore.setState({ clearCart: originalClearCart });
    useCheckoutStore.setState({ resetCheckout: originalResetCheckout });
    originalClearCart();
    originalResetCheckout();
    vi.restoreAllMocks();
  });

  it('clears cart and resets checkout exactly once when verifyKashierSession returns COMPLETED', async () => {
    vi.mocked(storefrontApi.verifyKashierSession).mockResolvedValue({
      success: true,
      data: {
        orderNumber: 'ORD-CARD-100',
        paymentStatus: 'COMPLETED',
      },
    } as any);

    const wrapper = createWrapper(
      '/order-confirmation?orderNumber=ORD-CARD-100&sessionId=sess-100&paymentStatus=SUCCESS',
    );
    const { result, rerender } = renderHook(
      (props: { title?: string }) => useOrderConfirmationController({ settings: props }),
      {
        initialProps: { title: 'تم تأكيد طلبك بنجاح!' },
        wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.title).toBe('تم تأكيد طلبك بنجاح!');
      expect(clearCartSpy).toHaveBeenCalledTimes(1);
    });

    expect(resetCheckoutSpy).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useCheckoutStore.getState().formData.customerName).toBe('');
    expect(useCheckoutStore.getState().paymentMethod).toBe('cod');

    const persistedCart = window.localStorage.getItem(DEFAULT_STOREFRONT_CART_STORAGE_NAME);
    if (persistedCart) {
      expect(JSON.parse(persistedCart)?.state?.items ?? []).toHaveLength(0);
    }

    // Re-rendering the controller for the same order must not clear cart a second time
    rerender({ title: 'تم تأكيد طلبك بنجاح! شكراً لك' });
    await waitFor(() => {
      expect(result.current.title).toBe('تم تأكيد طلبك بنجاح! شكراً لك');
    });
    expect(clearCartSpy).toHaveBeenCalledTimes(1);
    expect(resetCheckoutSpy).toHaveBeenCalledTimes(1);
  });

  it('clears cart and resets checkout once when verifyKashierSession returns PAID', async () => {
    vi.mocked(storefrontApi.verifyKashierSession).mockResolvedValue({
      success: true,
      data: {
        orderNumber: 'ORD-CARD-101',
        paymentStatus: 'PAID',
      },
    } as any);

    const wrapper = createWrapper(
      '/order-confirmation?orderNumber=ORD-CARD-101&sessionId=sess-101',
    );
    const { result } = renderHook(() => useOrderConfirmationController({}), { wrapper });

    await waitFor(() => {
      expect(result.current.title).toBe('تم تأكيد طلبك بنجاح!');
      expect(clearCartSpy).toHaveBeenCalledTimes(1);
    });

    expect(resetCheckoutSpy).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it('keeps cart and checkout intact when verifyKashierSession returns FAILED', async () => {
    vi.mocked(storefrontApi.verifyKashierSession).mockResolvedValue({
      success: true,
      data: {
        orderNumber: 'ORD-CARD-102',
        paymentStatus: 'FAILED',
      },
    } as any);

    const wrapper = createWrapper(
      '/order-confirmation?orderNumber=ORD-CARD-102&sessionId=sess-102&paymentStatus=FAILED',
    );
    const { result } = renderHook(() => useOrderConfirmationController({}), { wrapper });

    await waitFor(() => {
      expect(result.current.title).toBe('لم تكتمل عملية الدفع الإلكتروني');
    });

    expect(clearCartSpy).not.toHaveBeenCalled();
    expect(resetCheckoutSpy).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCheckoutStore.getState().formData.customerName).toBe('عميل تجريبي');
    expect(useCheckoutStore.getState().paymentMethod).toBe('card');
  });

  it('keeps cart and checkout intact when verifyKashierSession returns PENDING', async () => {
    let resolveVerify!: (value: any) => void;
    const verifyPromise = new Promise((resolve) => {
      resolveVerify = resolve;
    });

    vi.mocked(storefrontApi.verifyKashierSession).mockReturnValue(verifyPromise as any);

    const wrapper = createWrapper(
      '/order-confirmation?orderNumber=ORD-CARD-103&sessionId=sess-103',
    );
    const { result } = renderHook(() => useOrderConfirmationController({}), { wrapper });

    await waitFor(() => {
      expect(storefrontApi.verifyKashierSession).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      resolveVerify({
        success: true,
        data: {
          orderNumber: 'ORD-CARD-103',
          paymentStatus: 'PENDING',
        },
      });
      await verifyPromise;
    });

    expect(result.current.title).toBe('جارٍ التحقق من حالة الدفع الإلكتروني');
    expect(clearCartSpy).not.toHaveBeenCalled();
    expect(resetCheckoutSpy).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCheckoutStore.getState().formData.customerName).toBe('عميل تجريبي');
  });
});
