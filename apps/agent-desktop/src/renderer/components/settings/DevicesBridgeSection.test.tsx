import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@shared/contract';
import { DevicesBridgeSection } from '@/components/settings/DevicesBridgeSection';
import type { AppState } from '@/hooks/useAppState';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DevicesBridgeSection (v4.7.2 Multi-Device Controls)', () => {
  it('renders desktop PCs and paired browser extensions and lets user switch multi vs exclusive policy and default device', async () => {
    const status = vi.fn(async () => ({
      success: true as const,
      currentDeviceId: 'dev_office',
      currentDeviceName: 'OFFICE-PC',
      bridges: [
        {
          deviceId: 'dev_office',
          deviceName: 'OFFICE-PC',
          appVersion: '4.7.2',
          isDefault: false,
          remoteControlEnabled: true,
          multiDeviceMode: 'multi' as const,
        },
        {
          deviceId: 'dev_home',
          deviceName: 'HOME-LAPTOP',
          appVersion: '4.7.2',
          isDefault: false,
          remoteControlEnabled: true,
          multiDeviceMode: 'multi' as const,
        },
      ],
      routing: {
        onlineCount: 2,
        remoteEnabledOnlineCount: 2,
        defaultDeviceId: null,
        multiDeviceMode: 'multi' as const,
        needsDisambiguation: true,
      },
    }));

    const setPolicy = vi.fn(async (mode: 'multi' | 'exclusive') => ({
      success: true as const,
      multiDeviceMode: mode,
      activeDeviceId: 'dev_office',
      bridges: [
        { deviceId: 'dev_office', deviceName: 'OFFICE-PC', appVersion: '4.7.2', isDefault: false, remoteControlEnabled: true, multiDeviceMode: mode },
        { deviceId: 'dev_home', deviceName: 'HOME-LAPTOP', appVersion: '4.7.2', isDefault: false, remoteControlEnabled: false, multiDeviceMode: mode },
      ],
      routing: {
        onlineCount: 2,
        remoteEnabledOnlineCount: 1,
        defaultDeviceId: null,
        multiDeviceMode: mode,
        needsDisambiguation: false,
      },
    }));

    const update = vi.fn(async (deviceId: string, patch: Record<string, unknown>) => ({
      success: true as const,
      device: { deviceId, deviceName: 'OFFICE-PC', isDefault: Boolean(patch.isDefault), remoteControlEnabled: true },
      bridges: [
        { deviceId: 'dev_office', deviceName: 'OFFICE-PC', isDefault: Boolean(patch.isDefault), remoteControlEnabled: true, multiDeviceMode: 'multi' as const },
        { deviceId: 'dev_home', deviceName: 'HOME-LAPTOP', isDefault: false, remoteControlEnabled: true, multiDeviceMode: 'multi' as const },
      ],
      routing: {
        onlineCount: 2,
        remoteEnabledOnlineCount: 2,
        defaultDeviceId: deviceId,
        multiDeviceMode: 'multi' as const,
        needsDisambiguation: false,
      },
    }));

    const listBrowserNodes = vi.fn(async () => ({
      success: true as const,
      nodes: [
        {
          id: 'bn1',
          label: 'Chrome — المكتب',
          deviceName: 'OFFICE-PC',
          browserType: 'chrome',
          status: 'ONLINE' as const,
          isDefault: true,
          remoteControlEnabled: true,
          multiDeviceMode: 'multi' as const,
        },
      ],
      routing: {
        onlineCount: 1,
        remoteEnabledOnlineCount: 1,
        defaultNodeId: 'bn1',
        sameDeviceNodeId: 'bn1',
        multiDeviceMode: 'multi' as const,
        needsDisambiguation: false,
      },
    }));

    (window as unknown as { electronAPI: Record<string, unknown> }).electronAPI = {
      ...(window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI,
      devices: {
        status,
        update,
        setPolicy,
        listBrowserNodes,
        updateBrowserNode: vi.fn(async () => ({ success: true as const, node: { id: 'bn1' } })),
        setBrowserPolicy: vi.fn(async () => ({ success: true as const, multiDeviceMode: 'multi' as const, activeNodeId: null, nodes: [] })),
      },
    };

    const app = {
      settings: { ...DEFAULT_SETTINGS },
      updateSettings: vi.fn(async () => {}),
    } as unknown as AppState;

    render(<DevicesBridgeSection app={app} />);

    await waitFor(() => {
      expect(screen.getByText('HOME-LAPTOP')).toBeTruthy();
      expect(screen.getByText('Chrome — المكتب')).toBeTruthy();
    });

    // Disambiguation banner shows when 2 PCs online without default
    expect(screen.getByText(/أكثر من جهاز متصل بدون افتراضي/)).toBeTruthy();

    // Switch Desktop policy to Exclusive
    fireEvent.click(screen.getByRole('button', { name: 'جهاز واحد نشط فقط' }));
    await waitFor(() => {
      expect(setPolicy).toHaveBeenCalledWith('exclusive', 'dev_office');
    });

    // Set default on first device
    const defaultBtns = screen.getAllByRole('button', { name: /افتراضي/ });
    fireEvent.click(defaultBtns[0]);
    await waitFor(() => {
      expect(update).toHaveBeenCalledWith('dev_office', { isDefault: true });
    });
  });
});
