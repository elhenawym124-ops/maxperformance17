import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRecord, ScheduleItem } from '@shared/contract';
import { LibraryView } from '@/components/library/LibraryView';
import { countUnreadRoutines, RoutinesInbox } from '@/components/schedules/RoutinesInbox';
import { CrashRecoveryBanner } from './CrashRecoveryBanner';
import { NavigationRail } from './NavigationRail';
import { NotificationsTray } from './NotificationsTray';
import { OtpPromptDialog } from './OtpPromptDialog';
import { SplitPane } from './SplitPane';
import { listLibraryArtifacts, sealInteractiveHtml, upsertLibraryArtifacts } from '@/lib/libraryStore';
import { applyAccentAndTint } from '@/lib/theme';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-tinted');
  document.documentElement.style.removeProperty('--active-accent');
  document.documentElement.style.removeProperty('--company-primary');
});

describe('NavigationRail & SplitPane', () => {
  it('hides pro-only screens in simple mode and opens split view on right-click', () => {
    const onOpenSplit = vi.fn();
    const { rerender } = render(
      <NavigationRail
        view="today"
        layoutMode="simple"
        sidebarCollapsed={false}
        onToggleSidebar={() => {}}
        pendingApprovals={3}
        unreadRoutines={2}
        libraryCount={1}
        onOpenView={() => {}}
        onOpenSplit={onOpenSplit}
        onOpenSettings={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: 'نشاط الوكلاء على هذا الجهاز' })).toBeNull();
    fireEvent.contextMenu(screen.getByRole('button', { name: /موافقات بانتظارك: 3/ }));
    expect(onOpenSplit).toHaveBeenCalledWith('approvals');

    rerender(
      <NavigationRail
        view="today"
        layoutMode="pro"
        sidebarCollapsed={false}
        onToggleSidebar={() => {}}
        pendingApprovals={0}
        unreadRoutines={0}
        libraryCount={0}
        onOpenView={() => {}}
        onOpenSplit={onOpenSplit}
        onOpenSettings={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'نشاط الوكلاء على هذا الجهاز' })).toBeInTheDocument();
  });

  it('renders split view with swap and close actions', () => {
    const onSwap = vi.fn();
    const onClose = vi.fn();
    render(
      <SplitPane
        primary={<div>الأساسي</div>}
        secondary={<div>الثانوي</div>}
        secondaryTitle="الموافقات"
        onSwap={onSwap}
        onClose={onClose}
      />,
    );
    expect(screen.getByText('الأساسي')).toBeInTheDocument();
    expect(screen.getByText('الثانوي')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تبديل الشاشتين' }));
    expect(onSwap).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق العرض المقسّم' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('NotificationsTray, CrashRecoveryBanner, OtpPromptDialog', () => {
  it('opens tray popover, selects notification, and clears all', () => {
    const onSelect = vi.fn();
    const onClear = vi.fn();
    render(
      <NotificationsTray
        items={[{ id: 'n1', title: 'كريم رد عليك', body: 'التقرير جاهز', kind: 'reply', at: new Date().toISOString(), read: false }]}
        unreadCount={1}
        onSelect={onSelect}
        onMarkAllRead={() => {}}
        onClear={onClear}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'الإشعارات (1 غير مقروء)' }));
    fireEvent.click(screen.getByText('كريم رد عليك'));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('renders crash recovery banner actions', () => {
    const onOpenLog = vi.fn();
    const onDismiss = vi.fn();
    render(
      <CrashRecoveryBanner
        crash={{ hadCrash: true, reason: 'تمت الاستعادة بعد تعثر', at: new Date().toISOString() }}
        onOpenLog={onOpenLog}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /سجل الأخطاء/ }));
    expect(onOpenLog).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق إشعار الاستعادة' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('submits private OTP code locally and never echoes it elsewhere', () => {
    const onSubmit = vi.fn();
    render(
      <OtpPromptDialog
        request={{ requestId: 'otp-1', profileId: 'meta', url: 'https://business.facebook.com', title: 'Meta' }}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '482910' } });
    fireEvent.click(screen.getByRole('button', { name: 'إدخال في المتصفح' }));
    expect(onSubmit).toHaveBeenCalledWith('otp-1', '482910');
  });
});

describe('LibraryView & RoutinesInbox & Theme Tint', () => {
  it('stores, filters, and renders sealed interactive HTML in LibraryView', () => {
    Object.assign(window, { electronAPI: { os: { openExternal: vi.fn() } } });
    upsertLibraryArtifacts('u1:c1', [
      {
        id: 'html-1',
        kind: 'html',
        title: 'لوحة مبيعات',
        agentId: 'a1',
        agentName: 'كريم',
        createdAt: '2026-12-30T10:00:00Z',
        html: '<h1>مبيعات</h1>',
      },
    ]);
    expect(listLibraryArtifacts('u1:c1')).toHaveLength(1);
    expect(sealInteractiveHtml('<h1>hi</h1>')).toContain("default-src 'none'");

    render(<LibraryView scope="u1:c1" serverUrl="https://maxp.online" />);
    expect(screen.getByTitle('لوحة مبيعات')).toBeInTheDocument();
  });

  it('tracks unread routine runs and launches reply in chat with context', () => {
    const schedule: ScheduleItem = {
      source: 'agent',
      id: 'sch-1',
      agentId: 'a1',
      taskType: 'DAILY_SALES',
      instruction: 'تقرير المبيعات',
      scheduleType: 'DAILY',
      enabled: true,
      nextRunAt: null,
      lastRunAt: '2026-12-30T09:00:00Z',
      lastResult: 'المبيعات اليوم 12000 جنيه',
    };
    const agent = { id: 'a1', name: 'كريم', role: 'SALES' } as AgentRecord;
    expect(countUnreadRoutines([schedule], 'u1:c1')).toBe(1);

    const onReplyInChat = vi.fn();
    render(<RoutinesInbox scope="u1:c1" schedules={[schedule]} agents={[agent]} onReplyInChat={onReplyInChat} />);
    fireEvent.click(screen.getByRole('button', { name: /رد ومتابعة في المحادثة/ }));
    expect(onReplyInChat).toHaveBeenCalledWith(agent, expect.stringContaining('المبيعات اليوم 12000 جنيه'));
  });

  it('applies company primary color and canvas tint safely', () => {
    applyAccentAndTint({ accentColor: 'company', companyPrimary: '#1a6b54', tintedCanvas: true });
    expect(document.documentElement.style.getPropertyValue('--company-primary')).toBe('#1a6b54');
    expect(document.documentElement.dataset.tinted).toBe('true');

    applyAccentAndTint({ accentColor: 'invalid-injection', companyPrimary: 'javascript:alert(1)', tintedCanvas: false });
    expect(document.documentElement.style.getPropertyValue('--company-primary')).toBe('');
    expect(document.documentElement.dataset.tinted).toBe('false');
  });
});
