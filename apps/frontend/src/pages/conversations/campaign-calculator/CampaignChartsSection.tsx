import React from "react";
import LineChart from "../../../components/charts/LineChart";
import BarChart from "../../../components/charts/BarChart";

interface CampaignChartsSectionProps {
  funnelData: Array<{ name: string; value: number; color: string }>;
  dailyProjectionData: Array<{
    day: string;
    daily: number;
    cumulative: number;
    breakEven: number;
  }>;
}

export const CampaignChartsSection: React.FC<CampaignChartsSectionProps> = ({
  funnelData,
  dailyProjectionData,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white dark:bg-muted rounded-xl shadow-lg p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4">
          قمع التحويل المتوقع
        </h3>
        <div className="h-80">
          <BarChart
            data={funnelData}
            xKey="name"
            bars={[{ key: "value", name: "العدد", color: "var(--color-info)" }]}
            height={300}
          />
        </div>
      </div>

      <div className="bg-white dark:bg-muted rounded-xl shadow-lg p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4">
          توقع الإيرادات اليومية
        </h3>
        <div className="h-80">
          <LineChart
            data={dailyProjectionData}
            xKey="day"
            lines={[
              {
                key: "cumulative",
                name: "الإيرادات التراكمية",
                color: "var(--color-success)",
              },
              {
                key: "breakEven",
                name: "نقطة التعادل",
                color: "var(--color-destructive)",
              },
            ]}
            height={300}
          />
        </div>
      </div>
    </div>
  );
};
