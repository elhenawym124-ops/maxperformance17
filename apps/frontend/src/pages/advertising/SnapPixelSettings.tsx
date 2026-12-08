import React, { useCallback, useEffect, useState } from "react";
import {
  ChartBarIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { SettingsPageLayout } from "../../components/settings/SettingsPageLayout";
import { SettingsSection } from "../../components/settings/SettingsSection";
import {
  InputSetting,
  ToggleSetting,
} from "../../components/settings/SettingControls";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";
import {
  createSnapchatConfig,
  deleteSnapchatConfig,
  listSnapchatConfigs,
  testSnapchatConfig,
  updateSnapchatConfig,
  type SnapPixelConfig,
} from "../../services/snapchatEventsApi";

const SnapPixelSettings: React.FC = () => {
  const { settings, loading, saving, updateSetting, handleSave, handleReset } =
    useStorefrontSettings();
  const [configs, setConfigs] = useState<SnapPixelConfig[]>([]);
  const [configsLoading, setConfigsLoading] = useState(false);
  const [showCapiForm, setShowCapiForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [capiPixelId, setCapiPixelId] = useState("");
  const [capiToken, setCapiToken] = useState("");
  const [capiTestCode, setCapiTestCode] = useState("");

  const loadConfigs = useCallback(async () => {
    try {
      setConfigsLoading(true);
      const data = await listSnapchatConfigs();
      setConfigs(data);
    } catch {
      // non-blocking for storefront pixel settings
    } finally {
      setConfigsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfigs();
  }, [loadConfigs]);

  const handleCreateCapiConfig = async () => {
    const trimmedPixelId = capiPixelId.trim() || settings?.snapPixelId?.trim() || "";
    if (!trimmedPixelId) {
      toast.error("pixelId مطلوب");
      return;
    }
    setSubmitting(true);
    try {
      await createSnapchatConfig({
        pixelId: trimmedPixelId,
        ...(capiToken.trim() ? { accessToken: capiToken.trim() } : {}),
        ...(capiTestCode.trim() ? { testEventCode: capiTestCode.trim() } : {}),
        isActive: true,
      });
      toast.success("تم حفظ إعداد Conversions API بنجاح");
      setCapiPixelId("");
      setCapiToken("");
      setCapiTestCode("");
      setShowCapiForm(false);
      await loadConfigs();
    } catch {
      toast.error("فشل حفظ إعداد Conversions API");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCapi = async (config: SnapPixelConfig) => {
    try {
      await updateSnapchatConfig(config.id, { isActive: !config.isActive });
      await loadConfigs();
    } catch {
      toast.error("فشل تحديث حالة البيكسل");
    }
  };

  const handleTestCapi = async (config: SnapPixelConfig) => {
    try {
      const { result } = await testSnapchatConfig(config.id);
      if (result.success) {
        toast.success("تم إرسال حدث الاختبار بنجاح");
      } else {
        toast.error(result.error || result.reason || "فشل إرسال حدث الاختبار");
      }
      await loadConfigs();
    } catch {
      toast.error("حدث خطأ أثناء اختبار البيكسل");
    }
  };

  const handleDeleteCapi = async (config: SnapPixelConfig) => {
    try {
      await deleteSnapchatConfig(config.id);
      toast.success("تم تعطيل الإعداد");
      await loadConfigs();
    } catch {
      toast.error("فشل تعطيل الإعداد");
    }
  };

  if (!settings) {
    return null;
  }

  return (
    <SettingsPageLayout
      title="Snapchat Pixel"
      description="ربط Pixel وتفعيل أحداث التحويل الخاصة بمتجرك على Snapchat"
      loading={loading}
      saving={saving}
      onSave={() => handleSave()}
      onReset={handleReset}
    >
      <SettingsSection
        title="إعدادات Pixel"
        icon={ChartBarIcon}
        enabled={settings.snapPixelEnabled ?? false}
        onToggle={(value) => updateSetting("snapPixelEnabled", value)}
        helperText="فعّل Pixel وأدخل المعرف الخاص بك"
      >
        <InputSetting
          label="Pixel ID"
          value={settings.snapPixelId || ""}
          onChange={(value) => updateSetting("snapPixelId", value)}
          placeholder="مثال: 67d34640-b7a4-42a8-b821-6434d70f08a4"
        />
        <ToggleSetting
          label="تتبع مشاهدة الصفحة (PAGE_VIEW)"
          value={settings.snapTrackPageView ?? true}
          onChange={(value) => updateSetting("snapTrackPageView", value)}
        />
      </SettingsSection>

      <SettingsSection
        title="الأحداث القياسية"
        icon={RocketLaunchIcon}
        enabled={settings.snapPixelEnabled ?? false}
        onToggle={(value) => updateSetting("snapPixelEnabled", value)}
        helperText="اختر الأحداث التي سيتم إرسالها إلى Snapchat"
      >
        <ToggleSetting
          label="عرض منتج (VIEW_CONTENT)"
          value={settings.snapTrackViewContent ?? true}
          onChange={(value) => updateSetting("snapTrackViewContent", value)}
        />
        <ToggleSetting
          label="إضافة للسلة (ADD_CART)"
          value={settings.snapTrackAddToCart ?? true}
          onChange={(value) => updateSetting("snapTrackAddToCart", value)}
        />
        <ToggleSetting
          label="بدء إتمام الطلب (START_CHECKOUT)"
          value={settings.snapTrackInitiateCheckout ?? true}
          onChange={(value) =>
            updateSetting("snapTrackInitiateCheckout", value)
          }
        />
        <ToggleSetting
          label="إتمام الدفع (PURCHASE)"
          value={settings.snapTrackPurchase ?? true}
          onChange={(value) => updateSetting("snapTrackPurchase", value)}
        />
        <ToggleSetting
          label="بحث (SEARCH)"
          value={settings.snapTrackSearch ?? true}
          onChange={(value) => updateSetting("snapTrackSearch", value)}
        />
        <ToggleSetting
          label="إضافة للمفضلة (ADD_TO_WISHLIST)"
          value={settings.snapTrackAddWishlist ?? false}
          onChange={(value) => updateSetting("snapTrackAddWishlist", value)}
        />
      </SettingsSection>

      <div className="rounded-lg border border-border/70 bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              Conversions API v2 (Server-Side)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowCapiForm((prev) => !prev)}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            {showCapiForm ? "إلغاء" : "إضافة إعداد خادم"}
          </button>
        </div>

        {showCapiForm && (
          <div className="grid gap-3 rounded-md border border-border/70 bg-muted/20 p-4">
            <InputSetting
              label="Pixel ID"
              value={capiPixelId}
              onChange={setCapiPixelId}
              placeholder={settings.snapPixelId || "Snap Pixel ID"}
            />
            <InputSetting
              label="Conversions API Token"
              value={capiToken}
              onChange={setCapiToken}
              placeholder="Bearer Token من Snapchat Ads Manager"
            />
            <InputSetting
              label="Test Event Code"
              value={capiTestCode}
              onChange={setCapiTestCode}
              placeholder="اختياري"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreateCapiConfig()}
                className="rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50"
              >
                {submitting ? "جاري الحفظ..." : "حفظ إعداد الخادم"}
              </button>
            </div>
          </div>
        )}

        {configsLoading ? (
          <p className="text-xs text-muted-foreground">جاري تحميل إعدادات الخادم...</p>
        ) : configs.length === 0 ? (
          <p className="text-xs text-muted-foreground">لا توجد إعدادات Conversions API مضافة بعد.</p>
        ) : (
          <div className="divide-y divide-border/70">
            {configs.map((cfg) => (
              <div
                key={cfg.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-mono font-medium text-foreground">
                    {cfg.pixelId}
                  </div>
                  <div className="text-muted-foreground">
                    {cfg.isActive ? "مفعل" : "معطل"}
                    {cfg.hasAccessToken ? " · Token محفوظ" : " · بدون Token"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTestCapi(cfg)}
                    className="rounded border border-border/70 px-2.5 py-1 text-foreground hover:bg-muted/40"
                  >
                    اختبار
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleCapi(cfg)}
                    className="rounded border border-border/70 px-2.5 py-1 text-foreground hover:bg-muted/40"
                  >
                    {cfg.isActive ? "إيقاف" : "تفعيل"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCapi(cfg)}
                    className="rounded border border-border/70 px-2.5 py-1 text-destructive hover:bg-destructive/10"
                  >
                    تعطيل
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </SettingsPageLayout>
  );
};

export default SnapPixelSettings;
