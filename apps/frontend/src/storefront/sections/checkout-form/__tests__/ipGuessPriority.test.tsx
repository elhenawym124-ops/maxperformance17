// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CheckoutForm } from '../../CheckoutForm';
import { useCheckoutFormController } from '../useCheckoutFormController';
import { useIpGovernorateDetection } from '../../../hooks/useIpGovernorateDetection';
import { useCheckoutStore } from '../../../store/useCheckoutStore';
import { useCartStore } from '../../../store/useCartStore';
import * as ipGovernorate from '../../../utils/ipGovernorate';

vi.mock('../../../engine/ThemeProvider', () => ({
  useStorefrontTheme: () => ({
    theme: { id: 'default', name: 'Default Store', direction: 'rtl' },
  }),
}));

vi.mock('../../../hooks/useTierProgress', () => ({
  useTierProgress: () => ({ refreshTierProgress: vi.fn() }),
}));

vi.mock('../../../components/TierProgressBanner', () => ({ default: () => null }));

const ALEXANDRIA = { governorate: 'Alexandria', city: 'الإسكندرية' };

const Page = () => {
  useIpGovernorateDetection();
  return <CheckoutForm />;
};

const openPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const reloadPage = async () => {
  cleanup();
  await useCheckoutStore.persist.rehydrate();
  openPage();
};

const fill = (label: string, name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { name, value } });
const typeAddress = (value: string) => fill('العنوان بالتفصيل', 'address', value);
const typeCity = (value: string) => fill('المدينة', 'city', value);
const pickGovernorate = (value: string) => fill('المحافظة', 'governorate', value);

const form = () => useCheckoutStore.getState().formData;
const waitForGovernorate = (value: string) =>
  waitFor(() => expect(form().governorate).toBe(value), { timeout: 1500 });
/** Longer than the 500 ms address detection delay. */
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 700); }));

/** IP lookup that answers only when told to. */
const mockLateIp = () => {
  let answer: () => void = () => undefined;
  vi.spyOn(ipGovernorate, 'detectGovernorateByIp').mockReturnValue(
    new Promise((resolve) => { answer = () => resolve(ALEXANDRIA); }),
  );
  return () => act(async () => { answer(); });
};

describe('IP governorate guess is the weakest source', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    useCheckoutStore.getState().resetCheckout();
    useCartStore.setState({
      items: [{ id: 'item-1', productId: 'prod-1', name: 'Test Product', price: 250, quantity: 1 }],
    });
    vi.spyOn(ipGovernorate, 'detectGovernorateByIp').mockResolvedValue(ALEXANDRIA);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('prefills an empty form and stays when nothing better is known', async () => {
    openPage();
    await waitForGovernorate('Alexandria');
    typeAddress('شارع النصر عمارة 5');
    await settle();
    expect(form()).toMatchObject(ALEXANDRIA);
  });

  it('gives way to the typed address and drops the guessed city', async () => {
    openPage();
    await waitForGovernorate('Alexandria');
    typeAddress('محافظة الغربية زفتى');
    await waitForGovernorate('Gharbiya');
    expect(form().city).toBe('');
  });

  it('gives way to the typed city and keeps it', async () => {
    openPage();
    await waitForGovernorate('Alexandria');
    typeCity('المنصورة');
    await waitForGovernorate('Dakahlia');
    expect(form().city).toBe('المنصورة');
  });

  it('keeps the guessed city when the address confirms the governorate', async () => {
    openPage();
    await waitForGovernorate('Alexandria');
    typeAddress('سموحة، الإسكندرية');
    await settle();
    expect(form()).toMatchObject(ALEXANDRIA);
  });

  it.each([
    ['Gharbia', 'الغربية'],
    ['Monufia', 'المنوفية'],
    ['Qalyubia', 'القليوبية'],
    ['Asyut', 'أسيوط'],
  ])('shows the IP guess %s as %s', async (governorate, label) => {
    vi.spyOn(ipGovernorate, 'detectGovernorateByIp').mockResolvedValue({ governorate, city: '' });
    openPage();
    await waitForGovernorate(governorate);
    const select = screen.getByLabelText<HTMLSelectElement>('المحافظة');
    expect(select.selectedOptions[0]?.text).toBe(label);
  });

  it('keeps the guessed city when the address confirms it in the other spelling', async () => {
    vi.spyOn(ipGovernorate, 'detectGovernorateByIp').mockResolvedValue({
      governorate: 'Gharbia',
      city: 'طنطا',
    });
    openPage();
    await waitForGovernorate('Gharbia');
    typeAddress('طنطا شارع البحر');
    await waitForGovernorate('Gharbiya');
    expect(form().city).toBe('طنطا');
  });

  it('gives way to the typed address after a reload', async () => {
    openPage();
    await waitForGovernorate('Alexandria');
    await reloadPage();
    typeAddress('محافظة الغربية زفتى');
    await waitForGovernorate('Gharbiya');
  });

  it('gives way to the typed address when the lookup finishes after it', async () => {
    const answerIp = mockLateIp();
    openPage();
    typeCity('زفتى');
    typeAddress('محافظة الغربية');
    await answerIp();
    await waitForGovernorate('Gharbiya');
    expect(form().city).toBe('زفتى');
  });

  it('never replaces the governorate the customer picked with one from the address', async () => {
    openPage();
    await waitForGovernorate('Alexandria');
    pickGovernorate('Giza');
    typeAddress('محافظة الغربية زفتى');
    await settle();
    expect(form().governorate).toBe('Giza');
    expect(form().city).toBe('');
  });

  it('gives way to a shared location, which never replaces a pick made meanwhile', () => {
    const { result } = renderHook(() => useCheckoutFormController({}), {
      wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter>,
    });
    const shareLocation = result.current.handleLocationAddressAutoFill;

    act(() => useCheckoutStore.getState().prefillFromIp('Alexandria', 'الإسكندرية'));
    act(() => shareLocation({ city: 'زفتى', governorate: 'Gharbiya' }));
    expect(form()).toMatchObject({ governorate: 'Gharbiya', city: 'زفتى' });

    act(() => useCheckoutStore.getState().prefillFromIp('Alexandria', 'الإسكندرية'));
    act(() => useCheckoutStore.getState().updateFormData({ governorate: 'Giza' }));
    act(() => shareLocation({ governorate: 'Gharbiya' }));
    expect(form().governorate).toBe('Giza');
  });

  it('keeps Cairo picked by the customer after a late lookup and after a reload', async () => {
    const answerIp = mockLateIp();
    openPage();
    pickGovernorate('Cairo');
    await answerIp();
    expect(form().governorate).toBe('Cairo');

    vi.spyOn(ipGovernorate, 'detectGovernorateByIp').mockResolvedValue(ALEXANDRIA);
    await reloadPage();
    await settle();
    expect(form().governorate).toBe('Cairo');
  });

  it('keeps Cairo read from the address after a late lookup', async () => {
    const answerIp = mockLateIp();
    openPage();
    typeAddress('المعادي شارع 9');
    await waitForGovernorate('Cairo');
    await answerIp();
    expect(form().governorate).toBe('Cairo');
  });
});
