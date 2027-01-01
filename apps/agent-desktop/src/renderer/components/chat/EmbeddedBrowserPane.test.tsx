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
    const addBookmark = vi.fn().mockResolvedValue({
      success: true,
      bookmarks: [{ id: 'bm_1', label: 'MaxP Dashboard', url: 'https://maxp.online' }],
    });
    const removeBookmark = vi.fn().mockResolvedValue({ success: true, bookmarks: [] });
    const revealDownload = vi.fn().mockResolvedValue({ success: true, revealed: true });
    const recordStart = vi.fn().mockResolvedValue({
      success: true,
      recording: {
        recording: true,
        profileId: 'default',
        steps: [{ id: 's1', action: 'goto', url: 'https://maxp.online', at: '2026-12-31T00:00:00Z' }],
      },
    });
    const recordStop = vi.fn().mockResolvedValue({
      success: true,
      recording: {
        recording: false,
        profileId: 'default',
        steps: [
          { id: 's1', action: 'goto', url: 'https://maxp.online', at: '2026-12-31T00:00:00Z' },
          { id: 's2', action: 'click', selector: '#go', label: 'تصدير', at: '2026-12-31T00:00:01Z' },
        ],
      },
      batchSteps: [
        { action: 'goto', url: 'https://maxp.online' },
        { action: 'click', selector: '#go', text: 'تصدير' },
      ],
    });
    const recordClear = vi.fn().mockResolvedValue({
      success: true,
      recording: { recording: false, profileId: 'default', steps: [] },
    });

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
        addBookmark,
        removeBookmark,
        revealDownload,
        recordStart,
        recordStop,
        recordClear,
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

    // 6. Per-Profile Bookmarks: pin current page to this isolated profile
    fireEvent.click(screen.getByRole('button', { name: 'حفظ في مفضلات الجلسة' }));
    await waitFor(() => expect(addBookmark).toHaveBeenCalled());

    // 7. Teach / Record Macro: start -> stop -> send as batch workflow to agent
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل خطوات للوكيل' }));
    await waitFor(() => expect(recordStart).toHaveBeenCalled());
    expect(screen.getByText(/جاري تسجيل خطواتك/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف' }));
    await waitFor(() => expect(recordStop).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'كروتين مجدول' }));
    await waitFor(() =>
      expect(onAttachToChat).toHaveBeenCalledWith(
        expect.objectContaining({
          note: expect.stringContaining('scheduler_create_job'),
        }),
      ),
    );
  });

  it('shows Session Login Expiry Alert (with Vault autofill + Takeover) and Saved Macros 0-token Replay tray', async () => {
    const savedMacro = {
      id: 'mac_1',
      name: 'سحب تقرير الإعلانات',
      profileId: 'default',
      steps: [{ action: 'wait' as const, ms: 100 }],
      stepCount: 1,
      createdAt: '2027-01-01T00:00:00Z',
    };
    const embedAttach = vi.fn().mockResolvedValue({
      success: true,
      state: {
        profileId: 'default',
        partition: 'persist:maxp-test-default',
        url: 'https://www.facebook.com/login/',
        title: 'Log into Facebook',
        loading: false,
        canBack: false,
        canForward: false,
        proxyRules: null,
        killSwitchActive: false,
        agentBusy: false,
        activeTabId: 'tab_1',
        tabs: [{ id: 'tab_1', title: 'Log into Facebook', url: 'https://www.facebook.com/login/', loading: false, active: true }],
        recording: {
          recording: false,
          profileId: 'default',
          steps: [{ id: 's1', action: 'click', selector: '#export', label: 'تصدير', at: '2027-01-01T00:00:00Z' }],
        },
        macros: [],
        loginRequired: true,
        loginReason: 'Meta / Facebook Login',
      },
    });
    const saveMacro = vi.fn().mockResolvedValue({ success: true, macro: savedMacro, macros: [savedMacro] });
    const runMacro = vi.fn().mockResolvedValue({
      success: true,
      macroId: 'mac_1',
      macroName: 'سحب تقرير الإعلانات',
      completedSteps: 1,
      totalSteps: 1,
    });
    const deleteMacro = vi.fn().mockResolvedValue({ success: true, macros: [] });
    const setTakeover = vi.fn().mockResolvedValue({ success: true, paused: true });
    const autofillEmbedded = vi.fn().mockResolvedValue({
      success: true,
      label: 'Meta Ads Account',
      filledIdentifier: true,
      filledPassword: true,
      filledTotp: false,
    });

    (window as unknown as { electronAPI: unknown }).electronAPI = {
      vault: {
        list: vi.fn().mockResolvedValue({
          success: true,
          items: [
            {
              id: 'v_1',
              label: 'Meta Ads Account',
              origin: 'https://facebook.com',
              identifier: 'ads@swan.eg',
              hasPassword: true,
              hasTotp: false,
              updatedAt: '2027-01-01T00:00:00Z',
            },
          ],
        }),
        autofillEmbedded,
      },
      browser: {
        embedAttach,
        embedSetBounds: vi.fn().mockResolvedValue({ success: true }),
        embedSetOverlayHidden: vi.fn().mockResolvedValue({ success: true }),
        embedDetach: vi.fn().mockResolvedValue({ success: true }),
        onEmbedState: vi.fn().mockReturnValue(() => {}),
        setTakeover,
        saveMacro,
        runMacro,
        deleteMacro,
      },
    };

    const onAttachToChat = vi.fn();
    render(<EmbeddedBrowserPane serverUrl="https://www.facebook.com/login/" onAttachToChat={onAttachToChat} />);

    // 1. Login Expiry Banner appears with Vault Autofill & Takeover actions
    const alert = await screen.findByRole('alert', { name: 'تنبيه انتهاء جلسة الدخول' });
    expect(alert).toHaveTextContent('انتهت جلسة الدخول');
    expect(alert).toHaveTextContent('Meta / Facebook Login');

    const vaultBtn = await screen.findByRole('button', { name: 'ملء من الخزنة' });
    fireEvent.click(vaultBtn);
    await waitFor(() => expect(autofillEmbedded).toHaveBeenCalledWith('v_1'));

    fireEvent.click(screen.getByRole('button', { name: 'استلم التحكم' }));
    await waitFor(() => expect(setTakeover).toHaveBeenCalledWith('default', true));

    // 2. Save recorded steps as a reusable per-profile macro
    fireEvent.click(screen.getByRole('button', { name: 'حفظ روتين' }));
    const nameInput = screen.getByLabelText('اسم الروتين المحفوظ');
    fireEvent.change(nameInput, { target: { value: 'سحب تقرير الإعلانات' } });
    fireEvent.submit(nameInput.closest('form')!);
    await waitFor(() => expect(saveMacro).toHaveBeenCalledWith('default', 'سحب تقرير الإعلانات', expect.any(Array)));

    // 3. Saved Macros Tray opens -> click 0-Token Replay, delegate to agent, then delete
    const runBtn = await screen.findByRole('button', { name: 'تشغيل روتين سحب تقرير الإعلانات' });
    fireEvent.click(runBtn);
    await waitFor(() => expect(runMacro).toHaveBeenCalledWith('default', 'mac_1'));

    fireEvent.click(screen.getByRole('button', { name: 'للوكيل' }));
    await waitFor(() =>
      expect(onAttachToChat).toHaveBeenCalledWith(
        expect.objectContaining({
          note: expect.stringContaining('action="run_macro"'),
        }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'حذف روتين سحب تقرير الإعلانات' }));
    await waitFor(() => expect(deleteMacro).toHaveBeenCalledWith('default', 'mac_1'));
  });
});
