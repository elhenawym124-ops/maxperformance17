// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelConnectForm } from '../components/ChannelConnectForm';
import { MarketplacePlatform, marketplaceHubService } from '../../../services/marketplaceHubService';

vi.mock('../../../services/marketplaceHubService', () => ({
  marketplaceHubService: { saveConnection: vi.fn(), testAmazonSandbox: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const save = vi.mocked(marketplaceHubService.saveConnection);
const show = (platform: MarketplacePlatform) =>
  render(
    <ChannelConnectForm
      country="EGY"
      platform={platform}
      onCountryChange={vi.fn()}
      onPlatformChange={vi.fn()}
      onSaved={vi.fn()}
    />,
  );
const submit = () => fireEvent.submit(document.querySelector('form')!);

describe('ChannelConnectForm', () => {
  afterEach(cleanup);
  beforeEach(() => {
    save.mockReset();
    save.mockResolvedValue({ status: 'CONNECTED' } as never);
  });

  it('sends a one-use Jumia token only once on a double submit', async () => {
    show('jumia');
    fireEvent.change(screen.getByLabelText('Client ID'), { target: { value: 'cid' } });
    fireEvent.change(screen.getByLabelText('Refresh Token'), { target: { value: 'rt' } });
    submit();
    submit();
    await waitFor(() => expect((screen.getByLabelText('Refresh Token') as HTMLInputElement).value).toBe(''));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![0].credentials).toEqual({ clientId: 'cid', refreshToken: 'rt' });
  });

  it('reads the noon service-account file', async () => {
    show('noon');
    const pick = (body: string) =>
      fireEvent.change(screen.getByLabelText('ملف الخدمة (JSON)'), {
        target: { files: [new File([body], 'noon.json', { type: 'application/json' })] },
      });
    pick('{"key_id":"k"}');
    expect(await screen.findByRole('alert')).toBeTruthy();
    submit();
    expect(save).not.toHaveBeenCalled();
    pick(JSON.stringify({ key_id: 'k', private_key: 'pem', project_code: 'PRJ1' }));
    expect(await screen.findByText('PRJ1')).toBeTruthy();
    submit();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0]![0].credentials).toEqual({ keyId: 'k', privateKey: 'pem', projectCode: 'PRJ1' });
  });
});
