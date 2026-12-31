import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmbeddedBrowserPane } from './EmbeddedBrowserPane';

describe('EmbeddedBrowserPane (v4.1.0 WebContentsView + Direct CDP)', () => {
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('shows graceful fallback when desktop browser embed bridge is unavailable', () => {
    render(<EmbeddedBrowserPane onAttachToChat={vi.fn()} />);
    expect(screen.getByText(/يعمل داخل تطبيق سطح المكتب فقط/)).toBeInTheDocument();
  });

  it('mounts native WebContentsView (zero <webview>), supports @ref CDP snapshot, Annotate & Pin, Proxy, and Kill Switch', async () => {
    const embedAttach = vi.fn().mockResolvedValue({
      success: true,
      state: {
        profileId: 'default',
        partition: 'persist:maxp-test-default',
        url: 'https://maxp.online',
        title: 'MaxP Dashboard',
        loading: false,
        canBack: false,
        canForward: false,
        proxyRules: null,
        killSwitchActive: false,
        agentBusy: false,
        activeTabId: 'tab_1',
        tabs: [
          { id: 'tab_1', title: 'MaxP Dashboard', url: 'https://maxp.online', loading: false, active: true },
        ],
      },
    });
    const embedSetBounds = vi.fn().mockResolvedValue({ success: true });
    const embedSetOverlayHidden = vi.fn().mockResolvedValue({ success: true });
    const embedCapture = vi.fn().mockResolvedValue({
      success: true,
      dataUrl: 'data:image/jpeg;base64,abc',
      url: 'https://maxp.online',
      title: 'MaxP Dashboard',
    });
    const embedSnapshot = vi.fn().mockResolvedValue({
      success: true,
      snapshot: {
        snapshotId: 'snap_1',
        profileId: 'default',
        url: 'https://maxp.online',
        title: 'MaxP Dashboard',
        treeText: '[UNTRUSTED_PAGE_SNAPSHOT id=snap_1]\n@e1 button "إنشاء حملة"',
        refs: [{ ref: '@e1', role: 'button', name: 'إنشاء حملة' }],
        refCount: 1,
        redactedFieldCount: 0,
        strippedHiddenCount: 0,
        untrustedEnvelope: true,
        engine: 'cdp-a11y',
      },
    });
    const setProfileProxy = vi.fn().mockResolvedValue({
      success: true,
      profileId: 'default',
      proxyRules: 'socks5://127.0.0.1:1080',
    });
    const setKillSwitch = vi.fn().mockResolvedValue({ success: true, killSwitchActive: true });
    const embedNewTab = vi.fn().mockResolvedValue({
      success: true,
      state: {
        profileId: 'default',
        partition: 'persist:maxp-test-default',
        url: 'https://adsmanager.facebook.com',
        title: 'Meta Ads Manager',
        loading: false,
        canBack: false,
        canForward: false,
        proxyRules: null,
        killSwitchActive: false,
        agentBusy: false,
        activeTabId: 'tab_2',
        tabs: [
          { id: 'tab_1', title: 'MaxP Dashboard', url: 'https://maxp.online', loading: false, active: false },
          { id: 'tab_2', title: 'Meta Ads Manager', url: 'https://adsmanager.facebook.com', loading: false, active: true },
        ],
      },
    });
    const embedActivateTab = vi.fn().mockResolvedValue({ success: true });
    const embedCloseTab = vi.fn().mockResolvedValue({ success: true });

    (window as unknown as { electronAPI: unknown }).electronAPI = {
      browser: {
        embedAttach,
        embedSetBounds,
        embedSetOverlayHidden,
        embedCapture,
        embedSnapshot,
        embedNewTab,
        embedActivateTab,
        embedCloseTab,
        embedDetach: vi.fn().mockResolvedValue({ success: true }),
        onEmbedState: vi.fn().mockReturnValue(() => {}),
        setProfileProxy,
        clearProfileData: vi.fn().mockResolvedValue({ success: true, cleared: true }),
        setKillSwitch,
      },
    };

    const onAttachToChat = vi.fn();
    const { container } = render(<EmbeddedBrowserPane serverUrl="https://maxp.online" onAttachToChat={onAttachToChat} />);

    await waitFor(() => expect(embedAttach).toHaveBeenCalledWith('default', 'https://maxp.online'));
    // Must NEVER render legacy <webview> tag
    expect(container.querySelector('webview')).toBeNull();

    // 1. Direct CDP @ref snapshot attaches compact semantic tree to chat
    fireEvent.click(screen.getByRole('button', { name: 'لقطة دلالية @ref للوكيل' }));
    await waitFor(() =>
      expect(onAttachToChat).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://maxp.online',
          note: expect.stringContaining('@e1 button "إنشاء حملة"'),
        }),
      ),
    );

    // 2. Annotate & Pin hides native WebContentsView, drops pin on frozen frame, and sends note + crop
    fireEvent.click(screen.getByRole('button', { name: /تأشير للوكيل/ }));
    const overlay = await screen.findByRole('region', { name: 'طبقة التأشير على الصفحة' });
    await waitFor(() => expect(embedSetOverlayHidden).toHaveBeenCalledWith(true));

    fireEvent.click(overlay, { clientX: 120, clientY: 160 });
    const noteInput = screen.getByLabelText('ملاحظة الدبوس');
    fireEvent.change(noteInput, { target: { value: 'غيّر سعر هذا المنتج' } });
    fireEvent.submit(noteInput.closest('form')!);

    await waitFor(() =>
      expect(onAttachToChat).toHaveBeenCalledWith(
        expect.objectContaining({
          note: 'غيّر سعر هذا المنتج',
          url: 'https://maxp.online',
          screenshotDataUrl: 'data:image/jpeg;base64,abc',
        }),
      ),
    );
    await waitFor(() => expect(embedSetOverlayHidden).toHaveBeenLastCalledWith(false));

    // 3. Per-Profile Proxy config
    fireEvent.click(screen.getByRole('button', { name: 'إعدادات Proxy الجلسة' }));
    const proxyInput = screen.getByLabelText('عنوان Proxy الجلسة');
    fireEvent.change(proxyInput, { target: { value: 'socks5://127.0.0.1:1080' } });
    fireEvent.submit(proxyInput.closest('form')!);
    await waitFor(() => expect(setProfileProxy).toHaveBeenCalledWith('default', 'socks5://127.0.0.1:1080'));

    // 4. Instant Kill Switch
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف فوري لأوامر المتصفح' }));
    await waitFor(() => expect(setKillSwitch).toHaveBeenCalledWith(true));
    expect(screen.getByText('Kill Switch مفعل')).toBeInTheDocument();

    // 5. Multi-Tab per Profile: open a second tab and switch back to the first
    fireEvent.click(screen.getByRole('button', { name: 'تبويب جديد في الجلسة' }));
    await waitFor(() => expect(embedNewTab).toHaveBeenCalled());
    expect(screen.getByText('Meta Ads Manager')).toBeInTheDocument();
    fireEvent.click(screen.getByText('MaxP Dashboard'));
    await waitFor(() => expect(embedActivateTab).toHaveBeenCalledWith('tab_1'));
  });
});
