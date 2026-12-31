// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../apiClient";
import { PushNotificationService } from "../pushNotificationService";
import { tokenManager } from "../../utils/tokenManager";

type Listener = (payload: Record<string, unknown>) => void;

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
    tokenManager.clearTokens();
    window.localStorage.clear();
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

  it("ignores tokens emitted while signed out and binds them after login", async () => {
    const { plugin, state } = installNativePush("fcm_token_1");
    const service = new PushNotificationService();

    await service.init();
    expect(plugin.register).toHaveBeenCalledTimes(1);
    expect(postSpy).not.toHaveBeenCalled();

    tokenManager.setAccessToken("token_a");
    state.token = "fcm_token_login";
    await service.syncForCurrentUser();
    await vi.waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        "/notifications/device-token",
        expect.objectContaining({ token: "fcm_token_login" }),
      );
    });
    expect(plugin.register).toHaveBeenCalledTimes(2);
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
