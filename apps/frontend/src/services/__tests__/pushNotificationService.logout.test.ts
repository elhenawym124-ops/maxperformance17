// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../apiClient";
import { PushNotificationService } from "../pushNotificationService";
import { tokenManager } from "../../utils/tokenManager";
import { savePortalSession } from "../../utils/portalSessionManager";
import { PORTAL_FCM_TOKEN_STORAGE_KEY } from "../portalPushService";

type Listener = (payload: Record<string, unknown>) => void;

function createStorageMock(): Storage {
  let store: Record<string, string> = {};
  return {
    get length() {
      return Object.keys(store).length;
    },
    key: (index: number) => Object.keys(store)[index] ?? null,
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
}

function installStorageMocks() {
  const local = createStorageMock();
  const session = createStorageMock();
  Object.defineProperty(window, "localStorage", { configurable: true, value: local });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: local });
  Object.defineProperty(window, "sessionStorage", { configurable: true, value: session });
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: session });
}

function installNativePush(initialToken = "fcm_token_1") {
  const listeners: Record<string, Listener> = {};
  const state = { token: initialToken };
  const plugin = {
    checkPermissions: vi.fn().mockResolvedValue({ receive: "granted" }),
    requestPermissions: vi.fn().mockResolvedValue({ receive: "granted" }),
    register: vi.fn(async () => {
      listeners["registration"]?.({ value: state.token });
    }),
    unregister: vi.fn().mockResolvedValue(undefined),
    createChannel: vi.fn().mockResolvedValue(undefined),
    addListener: vi.fn(async (event: string, cb: Listener) => {
      listeners[event] = cb;
      return { remove: vi.fn() };
    }),
  };
  Object.defineProperty(window, "Capacitor", {
    configurable: true,
    writable: true,
    value: {
      isNativePlatform: () => true,
      Plugins: { PushNotifications: plugin },
    },
  });
  return { listeners, plugin, state };
}

describe("PushNotificationService logout lifecycle", () => {
  const originalCapacitor = (window as unknown as Record<string, unknown>)["Capacitor"];
  let postSpy: ReturnType<typeof vi.spyOn>;
  let deleteSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    installStorageMocks();
    tokenManager.clearTokens();
    window.localStorage.clear();
    window.sessionStorage.clear();
    postSpy = vi.spyOn(apiClient, "post").mockResolvedValue({
      data: { success: true },
    } as never);
    deleteSpy = vi.spyOn(apiClient, "delete").mockResolvedValue({
      data: { success: true },
    } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    tokenManager.clearTokens();
    window.localStorage.clear();
    window.sessionStorage.clear();
    if (originalCapacitor === undefined) {
      delete (window as unknown as Record<string, unknown>)["Capacitor"];
    } else {
      Object.defineProperty(window, "Capacitor", {
        configurable: true,
        writable: true,
        value: originalCapacitor,
      });
    }
  });

  it("removes the device binding on logout and registers a fresh token on the next login", async () => {
    const { listeners, plugin, state } = installNativePush("fcm_token_1");
    tokenManager.setAccessToken("token_a");
    const service = new PushNotificationService();

    await service.init();
    await vi.waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        "/notifications/device-token",
        expect.objectContaining({ token: "fcm_token_1" }),
      );
    });

    const cleanup = service.unregisterOnLogout();
    // Logout clears the session right after starting the cleanup.
    tokenManager.clearTokens();
    await cleanup;

    expect(plugin.unregister).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith(
      "/notifications/device-token",
      expect.objectContaining({
        data: { token: "fcm_token_1" },
        headers: { Authorization: "Bearer token_a" },
        _skipAuthHeader: true,
        _skipErrorToast: true,
        timeout: 5000,
      }),
    );

    // A registration event arriving after logout cannot re-bind the device.
    postSpy.mockClear();
    state.token = "fcm_late_token";
    listeners["registration"]?.({ value: "fcm_late_token" });
    await Promise.resolve();
    expect(postSpy).not.toHaveBeenCalled();

    // The next session registers again and binds only its own token.
    tokenManager.setAccessToken("token_b");
    state.token = "fcm_token_2";
    postSpy.mockClear();
    await service.syncForCurrentUser();
    await vi.waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        "/notifications/device-token",
        expect.objectContaining({ token: "fcm_token_2" }),
      );
    });
    expect(plugin.register).toHaveBeenCalledTimes(2);
    expect(postSpy).not.toHaveBeenCalledWith(
      "/notifications/device-token",
      expect.objectContaining({ token: "fcm_token_1" }),
    );
  });

  it("unregisters on a signed-out start and never registers", async () => {
    const { plugin } = installNativePush("fcm_token_1");
    window.localStorage.setItem(PORTAL_FCM_TOKEN_STORAGE_KEY, "fcm_token_1");
    const service = new PushNotificationService();

    await service.init();
    expect(plugin.unregister).toHaveBeenCalledTimes(1);
    expect(plugin.register).not.toHaveBeenCalled();
    expect(plugin.requestPermissions).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(PORTAL_FCM_TOKEN_STORAGE_KEY)).toBeNull();
    expect(postSpy).not.toHaveBeenCalled();
  });

  it("keeps the device bound when a parent portal session is active", async () => {
    const { plugin } = installNativePush("fcm_token_1");
    savePortalSession({ role: "parent", token: "parent_token", profile: { id: "parent_1" } });
    const service = new PushNotificationService();

    await service.init();
    expect(plugin.unregister).not.toHaveBeenCalled();
    expect(plugin.register).not.toHaveBeenCalled();
  });

  it("unregisters after the session tokens are cleared", async () => {
    const { plugin } = installNativePush("fcm_token_1");
    tokenManager.setAccessToken("token_a");
    const service = new PushNotificationService();
    await service.init();
    await vi.waitFor(() => expect(postSpy).toHaveBeenCalled());

    tokenManager.clearTokens();
    await service.unregisterIfSignedOut();
    expect(plugin.unregister).toHaveBeenCalledTimes(1);
  });

  it("waits for a pending unregister before registering again", async () => {
    const { plugin } = installNativePush("fcm_token_1");
    let releaseUnregister: (() => void) | undefined;
    plugin.unregister.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          releaseUnregister = resolve;
        }),
    );
    const service = new PushNotificationService();

    const pendingInit = service.init();
    await vi.waitFor(() => expect(plugin.unregister).toHaveBeenCalledTimes(1));

    tokenManager.setAccessToken("token_a");
    const pendingRegister = service.syncForCurrentUser();
    await Promise.resolve();
    expect(plugin.register).not.toHaveBeenCalled();

    releaseUnregister?.();
    await pendingInit;
    await pendingRegister;
    await vi.waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        "/notifications/device-token",
        expect.objectContaining({ token: "fcm_token_1" }),
      );
    });
    expect(plugin.register).toHaveBeenCalledTimes(1);
  });

  it("still unregisters locally when the backend removal fails", async () => {
    const { plugin } = installNativePush("fcm_token_1");
    tokenManager.setAccessToken("token_a");
    const service = new PushNotificationService();
    await service.init();
    await vi.waitFor(() => expect(postSpy).toHaveBeenCalled());

    deleteSpy.mockRejectedValueOnce(new Error("offline"));
    await expect(service.unregisterOnLogout()).resolves.toBeUndefined();
    expect(plugin.unregister).toHaveBeenCalledTimes(1);
  });

  it("does nothing outside the native shell", async () => {
    delete (window as unknown as Record<string, unknown>)["Capacitor"];
    tokenManager.setAccessToken("token_a");
    const service = new PushNotificationService();
    await service.unregisterOnLogout();
    expect(deleteSpy).not.toHaveBeenCalled();
  });
});
