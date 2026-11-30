import React from "react";
import PromotionSettings from "../PromotionSettings";

export const StorePromotionTab: React.FC = () => {
  return (
    <div className="/50/50bg-muted dark:bg-muted rounded-xl p-6 border border-border dark:border-border">
      <PromotionSettings />
    </div>
  );
};
