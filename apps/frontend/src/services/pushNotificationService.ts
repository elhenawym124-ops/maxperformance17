import { apiClient } from "./apiClient";
import { tokenManager } from "../utils/tokenManager";
import { PORTAL_ROLE_STORAGE_MAP, getActivePortalToken } from "../utils/portalSessionManager";
import { PORTAL_FCM_TOKEN_STORAGE_KEY } from "./portalPushService";
import socketService from "./socketService";

const getCapacitor = () =>
  typeof window !== "undefined" ? (window as any).Capacitor : undefined;
const isNativePlatform = (): boolean =>
  Boolean(getCapacitor()?.isNativePlatform?.());
const getPushPlugin = () => getCapacitor()?.Plugins?.PushNotifications;

export class PushNotificationService {
  private isInitialized = false;
  private currentDeviceToken: string | null = null;
  private registerPromise: Promise<boolean> | null = null;
  private unregisterPromise: Promise<void> | null = null;

  /**
   * تهيئة خدمة الإشعارات النيتيف على الهاتف (أندرويد / آيفون)
   */
  async init(): Promise<void> {
    if (!isNativePlatform()) {
      // ليس تطبيق موبايل نيتيف (متصفح عادي)
      return;
    }

    if (this.isInitialized) {
      return;
    }

    this.isInitialized = true;

    try {
      this.setupListeners();
      await tokenManager.restoreNativeTokens();
      if (tokenManager.hasAccessToken()) {
        await this.requestPermissionsAndRegister();
      } else {
        await this.unregisterIfSignedOut();
      }
    } catch (error) {
      console.error("❌ [PUSH] Initialization error:", error);
    }
  }

  /**
   * طلب إذن الإشعارات من المستخدم وتسجيل الجهاز
   */
  async requestPermissionsAndRegister(): Promise<boolean> {
    if (!isNativePlatform()) return false;
    const pushPlugin = getPushPlugin();
    if (!pushPlugin) return false;
    if (!this.registerPromise) {
      this.registerPromise = this.registerWithPlugin(pushPlugin).finally(() => {
        this.registerPromise = null;
      });
    }
    return this.registerPromise;
  }

  private async registerWithPlugin(pushPlugin: any): Promise<boolean> {
    if (this.unregisterPromise) await this.unregisterPromise;
    try {
      let permStatus = await pushPlugin.checkPermissions();

      if (
        permStatus.receive === "prompt" ||
        permStatus.receive === "prompt-with-rationale"
      ) {
        permStatus = await pushPlugin.requestPermissions();
      }

      if (permStatus.receive !== "granted") {
        console.warn("⚠️ [PUSH] User denied push notification permissions");
        return false;
      }

      await pushPlugin.register();

      // إنشاء قنوات الإشعارات لنظام أندرويد لتمكين التخصيص والتحكم في النغمات
      try {
        await Promise.all([
          pushPlugin.createChannel({
            id: "maxp_messages_channel",
            name: "رسائل العملاء والواتساب",
            description: "إشعارات رسائل الواتساب والعملاء الواردة",
            importance: 5,
            visibility: 1,
            sound: "default",
            vibration: true,
            lights: true,
          }),
          pushPlugin.createChannel({
            id: "maxp_orders_channel",
            name: "الطلبات الجديدة وتغيير الحالة",
            description: "إشعارات إنشاء الطلبات وتحديثات الشحن والتوصيل",
            importance: 5,
            visibility: 1,
            sound: "default",
            vibration: true,
            lights: true,
          }),
          pushPlugin.createChannel({
            id: "maxp_tasks_channel",
            name: "المهام والتذكيرات",
            description: "إشعارات تكليف ومتابعة المهام ومواعيد الاستحقاق",
            importance: 4,
            visibility: 1,
            sound: "default",
            vibration: true,
            lights: true,
          }),
          pushPlugin.createChannel({
            id: "maxp_default_channel",
            name: "إشعارات MaxP العامة",
            description: "تنبيهات النظام العامة",
            importance: 4,
            visibility: 1,
            sound: "default",
            vibration: true,
            lights: true,
          }),
        ]);
      } catch (channelError) {
        console.warn("⚠️ [PUSH] Notification channel setup warning:", channelError);
      }

      return true;
    } catch (error) {
      console.error("❌ [PUSH] Failed to request permissions:", error);
      return false;
    }
  }

  /**
   * إعداد مستمعي أحداث الإشعارات (استلام، تسجيل، نقر)
   */
  private setupListeners(): void {
    const pushPlugin = getPushPlugin();
    if (!pushPlugin) return;

    // 1. استلام توكن الـ FCM من جوجل
    pushPlugin.addListener("registration", async (token: any) => {
      const deviceToken = typeof token?.value === "string" ? token.value.trim() : "";
      if (!deviceToken) return;
      // بعد تسجيل الخروج مفيش حساب يتربط بالتوكن؛ أول تسجيل دخول جديد بيعيد التسجيل.
      if (!tokenManager.hasAccessToken()) return;
      this.currentDeviceToken = deviceToken;
      await this.syncTokenWithBackend(deviceToken);
    });

    // 2. خطأ في التسجيل لدى FCM
    pushPlugin.addListener("registrationError", (err: any) => {
      console.error("❌ [PUSH] Error registering device token:", err);
    });

    const navigateSafely = (target: string) => {
      let destination = target;
      if (/^https?:\/\/(?:www\.)?maxp\.online/i.test(destination)) {
        try {
          const parsed = new URL(destination);
          destination = parsed.pathname + parsed.search + parsed.hash;
        } catch {}
      }

      if (destination.startsWith("/")) {
        window.dispatchEvent(new CustomEvent("maxp:navigate", { detail: destination }));
        // By then the app may have dropped `switchCompany` from the address, so only the page counts.
        const page = new URL(destination, window.location.origin).pathname;
        setTimeout(() => {
          if (window.location.pathname !== page) {
            window.location.href = destination;
          }
        }, 100);
      } else {
        window.open(destination, "_blank");
      }
    };

    // 3. وصول إشعار والتطبيق مفتوح في المقدمة (Foreground)
    pushPlugin.addListener("pushNotificationReceived", async (notification: any) => {
      // التطبيق مفتوح: أندرويد مش بيعرض إشعار نظام ولا بيشغّل صوت،
      // فلازم نشغّل نغمة الإشعار من التطبيق نفسه.
      try {
        socketService.playNotificationSound();
      } catch (soundErr) {
        console.warn("Could not play foreground push sound:", soundErr);
      }

      try {
        const { toast } = await import("sonner");
        const data = notification.data || {};
        const targetUrl =
          data.url ||
          (data.conversationId ? `/whatsapp-inbox?conversationId=${encodeURIComponent(data.conversationId)}` : null) ||
          (data.taskId ? `/tasks/${data.taskId}` : null) ||
          (data.orderId ? `/orders?orderId=${data.orderId}` : null);

        toast(notification.title || "إشعار جديد", {
          description: notification.body,
          duration: 6000,
          action: targetUrl
            ? {
                label: "عرض",
                onClick: () => {
                  navigateSafely(targetUrl);
                },
              }
            : undefined,
        });
      } catch (toastErr) {
        console.warn("Could not display in-app toast for push notification:", toastErr);
      }
    });

    // 4. نقر المستخدم على الإشعار من شريط الهاتف أو شاشة القفل
    pushPlugin.addListener("pushNotificationActionPerformed", (action: any) => {
      const data = action.notification?.data || {};

      const targetUrl =
        data.url ||
        (data.conversationId ? `/whatsapp-inbox?conversationId=${encodeURIComponent(data.conversationId)}` : null) ||
        (data.taskId ? `/tasks/${data.taskId}` : null) ||
        (data.orderId ? `/orders?orderId=${data.orderId}` : null);

      if (targetUrl) {
        navigateSafely(targetUrl);
      }
    });
  }

  /**
   * إرسال التوكن للباك إند وربطه بحساب المستخدم الحالي
   */
  async syncTokenWithBackend(token?: string): Promise<void> {
    const deviceToken = token || this.currentDeviceToken;
    if (!deviceToken) return;

    // التأكد من تسجيل دخول المستخدم أولاً
    if (!tokenManager.hasAccessToken()) {
      return;
    }

    try {
      await apiClient.post("/notifications/device-token", {
        token: deviceToken,
        platform: getCapacitor()?.getPlatform?.() || "android",
        userAgent: navigator.userAgent,
      });
    } catch (error) {
      console.error("⚠️ [PUSH] Failed to sync device token with backend:", error);
    }
  }

  /**
   * Called while a session is active: binds this device again after logout unregistered it.
   */
  async syncForCurrentUser(): Promise<void> {
    if (!isNativePlatform() || !tokenManager.hasAccessToken()) return;
    if (this.currentDeviceToken) {
      await this.syncTokenWithBackend(this.currentDeviceToken);
      return;
    }
    await this.requestPermissionsAndRegister();
  }

  private async unregisterFromProvider(): Promise<void> {
    try {
      await getPushPlugin()?.unregister?.();
    } catch (error) {
      console.warn("⚠️ [PUSH] Failed to unregister device from push provider:", error);
    }
  }

  private trackUnregister(task: () => Promise<void>): Promise<void> {
    const tracked = (this.unregisterPromise ?? Promise.resolve())
      .then(task)
      .finally(() => {
        if (this.unregisterPromise === tracked) this.unregisterPromise = null;
      });
    this.unregisterPromise = tracked;
    return tracked;
  }

  /**
   * A phone opening with no signed-in session (expired or logged out elsewhere) must not stay
   * bound to the previous account. Portal sessions share the same FCM token, so keep it for them.
   */
  unregisterIfSignedOut(): Promise<void> {
    if (!isNativePlatform()) return Promise.resolve();
    return this.trackUnregister(async () => {
      await tokenManager.restoreNativeTokens();
      if (tokenManager.hasAccessToken()) return;
      const hasPortalSession = Object.keys(PORTAL_ROLE_STORAGE_MAP).some((role) =>
        getActivePortalToken(role as keyof typeof PORTAL_ROLE_STORAGE_MAP),
      );
      if (hasPortalSession) return;
      this.currentDeviceToken = null;
      // The portal toggle reads this key: left behind, it would show alerts as on after the token is gone.
      window.localStorage.removeItem(PORTAL_FCM_TOKEN_STORAGE_KEY);
      await this.unregisterFromProvider();
    });
  }

  /**
   * Logout: drop this device's FCM token locally and on the backend so the ended
   * account can no longer reach it. Local removal happens even if the API fails.
   */
  async unregisterOnLogout(): Promise<void> {
    const accessToken = tokenManager.getAccessToken();
    if (!isNativePlatform()) return;
    const deviceToken = this.currentDeviceToken;
    this.currentDeviceToken = null;

    await this.trackUnregister(async () => {
      await this.unregisterFromProvider();

      if (!deviceToken || !accessToken) return;
      try {
        await apiClient.delete("/notifications/device-token", {
          data: { token: deviceToken },
          headers: { Authorization: `Bearer ${accessToken}` },
          _skipAuthHeader: true,
          _skipErrorToast: true,
          timeout: 5000,
        });
      } catch (error) {
        console.warn("⚠️ [PUSH] Failed to remove device token from backend:", error);
      }
    });
  }
}

export const pushNotificationService = new PushNotificationService();
export default pushNotificationService;
