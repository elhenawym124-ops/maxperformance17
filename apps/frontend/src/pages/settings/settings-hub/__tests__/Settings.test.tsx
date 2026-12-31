/** @vitest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Settings from '../../Settings';

const mockNavigate = vi.fn();
let mockParams: { tab?: string } = { tab: 'profile' };
let mockRole = 'OWNER';

vi.mock('../../../../hooks/useAuthSimple', () => ({
  useAuth: () => ({ user: { id: 'u1', role: mockRole } }),
}));

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => mockParams,
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, defaultValue?: string) => defaultValue || key,
      i18n: { language: 'ar', dir: () => 'rtl' },
    }),
  };
});

vi.mock('../../../../components/settings/AppVersionSettingsCard', () => ({
  AppVersionSettingsCard: () => <div data-testid="app-version-card">App Version 1.0.0</div>,
}));

vi.mock('../../../../services/apiClient', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({ data: { success: true, data: [] } }),
    patch: vi.fn().mockResolvedValue({ data: { success: true } }),
    delete: vi.fn().mockResolvedValue({ data: { success: true } }),
    post: vi.fn().mockResolvedValue({ data: { success: true } }),
  },
}));

vi.mock('../../../../utils/tokenManager', () => ({
  default: {
    createAuthHeaders: (headers = {}) => ({
      Authorization: 'Bearer mock-token',
      ...headers,
    }),
  },
}));

describe('Settings Component (Batch 442)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockParams = { tab: 'profile' };
    (globalThis as any).fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes('/hr/employees/me')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              employee: {
                firstName: 'أحمد',
                lastName: 'علي',
                email: 'ahmed@example.com',
                phone: '01099998888',
                timezone: 'Africa/Cairo',
                language: 'ar',
              },
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      });
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders the settings shell and forwards the profile tab to the canonical profile page', async () => {
    render(
      <MemoryRouter initialEntries={['/settings/profile']}>
        <Routes>
          <Route path="/settings/:tab?" element={<Settings />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('الإعدادات')).toBeInTheDocument();
    expect(screen.getByText('إدارة تفضيلات الحساب والمتجر والأمان')).toBeInTheDocument();
    // App version card lives exclusively on the Authorized Devices tab, not in the shared shell
    expect(screen.queryByTestId('app-version-card')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/profile?tab=personal', { replace: true });
    });
  });

  it('renders SecuritySettings tab with password requirement checklist', () => {
    mockParams = { tab: 'security' };

    render(
      <MemoryRouter initialEntries={['/settings/security']}>
        <Routes>
          <Route path="/settings/:tab?" element={<Settings />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText('إعدادات الأمان')).toBeInTheDocument();
    expect(screen.getByText('شروط كلمة المرور')).toBeInTheDocument();
    expect(screen.getByText('6 أحرف على الأقل')).toBeInTheDocument();
    expect(screen.getByText('حرف كبير واحد على الأقل (A-Z)')).toBeInTheDocument();
    expect(screen.getByText('حرف صغير واحد على الأقل (a-z)')).toBeInTheDocument();
    expect(screen.getByText('رقم واحد على الأقل (0-9)')).toBeInTheDocument();
    expect(screen.queryByTestId('app-version-card')).not.toBeInTheDocument();
  });

  it('renders Authorized Devices tab with the exclusive app version card', () => {
    mockParams = { tab: 'devices' };

    render(
      <MemoryRouter initialEntries={['/settings/devices']}>
        <Routes>
          <Route path="/settings/:tab?" element={<Settings />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('app-version-card')).toBeInTheDocument();
  });

  it('redirects to /marketplace when tab is billing', () => {
    mockParams = { tab: 'billing' };

    render(
      <MemoryRouter initialEntries={['/settings/billing']}>
        <Routes>
          <Route path="/settings/:tab?" element={<Settings />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(mockNavigate).toHaveBeenCalledWith('/marketplace', { replace: true });
  });

  it('redirects to the default security tab when the tab is invalid', () => {
    mockParams = { tab: 'unknown-tab-xyz' };

    render(
      <MemoryRouter initialEntries={['/settings/unknown-tab-xyz']}>
        <Routes>
          <Route path="/settings/:tab?" element={<Settings />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(mockNavigate).toHaveBeenCalledWith('/settings/security', { replace: true });
  });

  const renderIndex = () => {
    mockParams = {};
    render(
      <MemoryRouter initialEntries={['/settings']}>
        <Settings />
      </MemoryRouter>,
    );
    return screen.getAllByRole('link').map((link) => link.getAttribute('href'));
  };

  it('lists every section for the owner instead of opening the password form', () => {
    mockRole = 'OWNER';
    const hrefs = renderIndex();

    expect(hrefs).toEqual(
      expect.arrayContaining(['/settings/security', '/settings/company', '/settings/store', '/settings/devices']),
    );
    expect(screen.queryByText('شروط كلمة المرور')).not.toBeInTheDocument();
  });

  it('shows an employee only the sections they can use', () => {
    mockRole = 'EMPLOYEE';
    expect(renderIndex()).toEqual([
      '/profile?tab=personal',
      '/settings/security',
      '/notification-settings',
      '/settings/sidebar',
    ]);
  });

  it('opens the company appearance tab from the old appearance link', () => {
    mockParams = { tab: 'appearance' };
    render(
      <MemoryRouter initialEntries={['/settings/appearance']}>
        <Settings />
      </MemoryRouter>,
    );
    expect(mockNavigate).toHaveBeenCalledWith('/settings/company?tab=appearance', { replace: true });
  });

  it('renders in-page side-rail navigation tabs when viewing a settings section', () => {
    mockRole = 'OWNER';
    mockParams = { tab: 'security' };
    render(
      <MemoryRouter initialEntries={['/settings/security']}>
        <Settings />
      </MemoryRouter>,
    );
    expect(screen.getAllByText('القائمة الجانبية').length).toBeGreaterThan(0);
    expect(screen.getAllByText('الأجهزة المعتمدة').length).toBeGreaterThan(0);
    expect(screen.getByText('إعدادات الشركة')).toBeInTheDocument();
  });
});
