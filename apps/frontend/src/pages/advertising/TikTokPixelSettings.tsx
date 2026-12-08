import React from "react";
import { Link } from "react-router-dom";
import {
  ChartBarIcon,
  RocketLaunchIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { SettingsPageLayout } from "../../components/settings/SettingsPageLayout";
import { SettingsSection } from "../../components/settings/SettingsSection";
import {
  InputSetting,
  ToggleSetting,
} from "../../components/settings/SettingControls";
import { useStorefrontSettings } from "../../hooks/useStorefrontSettings";

const TikTokPixelSettings: React.FC = () => {
  const { settings, loading, saving, updateSetting, handleSave, handleReset } =
    useStorefrontSettings();

  if (!settings) {
    return null;
  }

  return (
    <SettingsPageLayout
      title="TikTok Pixel"
      description="ربط Pixel وتفعيل أحداث التحويل الخاصة بمتجرك على TikTok"
      loading={loading}
      saving={saving}
      onSave={() => handleSave()}
      onReset={handleReset}
    >
      <SettingsSection
        title="إعدادات Pixel"
        icon={ChartBarIcon}
        enabled={settings.tiktokPixelEnabled ?? false}
        onToggle={(value) => updateSetting("tiktokPixelEnabled", value)}
        helperText="فعّل Pixel وأدخل المعرف الخاص بك"
      >
        <InputSetting
          label="Pixel ID"
          value={settings.tiktokPixelId || ""}
          onChange={(value) => updateSetting("tiktokPixelId", value)}
          placeholder="مثال: C0XXXXXXX"
        />
        <ToggleSetting
          label="تتبع مشاهدة الصفحة (PageView)"
          value={settings.tiktokTrackPageView ?? true}
          onChange={(value) => updateSetting("tiktokTrackPageView", value)}
        />
      </SettingsSection>

      <SettingsSection
        title="الأحداث القياسية"
        icon={RocketLaunchIcon}
        enabled={settings.tiktokPixelEnabled ?? false}
        onToggle={(value) => updateSetting("tiktokPixelEnabled", value)}
        helperText="اختر الأحداث التي سيتم إرسالها إلى TikTok"
      >
        <ToggleSetting
          label="عرض منتج (ViewContent)"
          value={settings.tiktokTrackViewContent ?? true}
          onChange={(value) => updateSetting("tiktokTrackViewContent", value)}
        />
        <ToggleSetting
          label="إضافة للسلة (AddToCart)"
          value={settings.tiktokTrackAddToCart ?? true}
          onChange={(value) => updateSetting("tiktokTrackAddToCart", value)}
        />
        <ToggleSetting
          label="بدء إتمام الطلب (InitiateCheckout)"
          value={settings.tiktokTrackInitiateCheckout ?? true}
          onChange={(value) =>
            updateSetting("tiktokTrackInitiateCheckout", value)
          }
        />
        <ToggleSetting
          label="إتمام الدفع (CompletePayment)"
          value={settings.tiktokTrackPurchase ?? true}
          onChange={(value) => updateSetting("tiktokTrackPurchase", value)}
        />
        <ToggleSetting
          label="بحث (Search)"
          value={settings.tiktokTrackSearch ?? true}
          onChange={(value) => updateSetting("tiktokTrackSearch", value)}
        />
        <ToggleSetting
          label="إضافة للمفضلة (AddToWishlist)"
          value={settings.tiktokTrackAddToWishlist ?? false}
          onChange={(value) => updateSetting("tiktokTrackAddToWishlist", value)}
        />
      </SettingsSection>

      <div className="rounded-lg border border-border/70 bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              TikTok Events API (Server-Side)
            </h2>
          </div>
          <Link
            to="/tiktok/settings"
            className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            إدارة Events API في إعدادات TikTok
          </Link>
        </div>
      </div>
    </SettingsPageLayout>
  );
};

export default TikTokPixelSettings;
