import React from "react";
import type { FormData } from "../../types";
import { AdPlacementPreview } from "../AdPlacementPreview";
import { MultiAdvertiserToggle } from "../MultiAdvertiserToggle";
import type { CreativeSourceType } from "./types";

interface CreativePreviewSidebarProps {
  formData: FormData;
  handleChange: (field: keyof FormData, value: any) => void;
  pageName: string;
  creativeSource: CreativeSourceType;
  isEn: boolean;
}

export const CreativePreviewSidebar: React.FC<CreativePreviewSidebarProps> = ({
  formData,
  handleChange,
  pageName,
  creativeSource,
  isEn,
}) => {
  return (
    <div className="lg:sticky lg:top-6 space-y-4">
      <AdPlacementPreview
        formData={formData}
        pageName={pageName || (isEn ? "Your Page Name" : "اسم صفحتك")}
        isExistingPost={creativeSource === "EXISTING_POST"}
      />

      {/* Multi-Advertiser Ads */}
      <div className="mt-4">
        <MultiAdvertiserToggle
          enabled={formData.multiAdvertiserAds !== false}
          onChange={(enabled) => handleChange("multiAdvertiserAds", enabled)}
        />
      </div>
    </div>
  );
};
