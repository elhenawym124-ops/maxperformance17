import type { ElectronAPI } from '@shared/bridge';

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
    /** Console/runtime errors captured for the diagnostics screenshot hook. */
    __diagErrors?: string[];
  }
}

export {};
