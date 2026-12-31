import type {
  ApiRequest,
  ApiResult,
  AuthState,
  LoginInput,
  LoginResult,
  UpdateStatus,
} from '../shared/types';

declare global {
  interface Window {
    maxpOps?: {
      login(data: LoginInput): Promise<LoginResult>;
      logout(): Promise<boolean>;
      getAuthState(): Promise<AuthState>;
      request(req: ApiRequest): Promise<ApiResult>;
      getVersion(): Promise<string>;
      windowMinimize(): Promise<boolean>;
      windowToggleMaximize(): Promise<boolean>;
      windowClose(): Promise<boolean>;
      windowIsMaximized(): Promise<boolean>;
      checkForUpdates(): Promise<{ success: boolean; version?: string; error?: string }>;
      quitAndInstallUpdate(): Promise<void>;
      onUpdateStatus(cb: (data: UpdateStatus) => void): () => void;
      saveCsv(payload: { filename: string; content: string }): Promise<{
        success: boolean;
        canceled?: boolean;
        path?: string;
        error?: string;
      }>;
      savePdf(payload: { filename?: string }): Promise<{
        success: boolean;
        canceled?: boolean;
        path?: string;
        error?: string;
      }>;
    };
  }
}

export {};
