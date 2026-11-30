import React from "react";
import {
  CurrencyDollarIcon,
  BanknotesIcon,
} from "@heroicons/react/24/outline";
import { CommissionStats } from "./types";

export interface CommissionsStatsCardsProps {
  stats: CommissionStats | null;
  pendingPayoutsCount: number;
  pendingPayoutAmount: number;
  formatPrice: (amount: number) => string;
  isDark: boolean;
}

export const CommissionsStatsCards: React.FC<CommissionsStatsCardsProps> = ({
  stats,
  pendingPayoutsCount,
  pendingPayoutAmount,
  formatPrice,
  isDark,
}) => {
  if (!stats) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-6 mb-8">
      <div
        className={`${
          isDark ? "bg-gray-800" : "bg-white"
        } rounded-lg shadow p-6`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p
              className={`text-sm ${
                isDark ? "text-muted-foreground" : "text-muted-foreground"
              }`}
            >
              إجمالي العمولات
            </p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                isDark ? "text-white" : "text-foreground"
              }`}
            >
              {formatPrice(stats.totalAmount || 0)}
            </p>
          </div>
          <CurrencyDollarIcon className="h-8 w-8 text-info" />
        </div>
      </div>

      <div
        className={`${
          isDark ? "bg-gray-800" : "bg-white"
        } rounded-lg shadow p-6`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p
              className={`text-sm ${
                isDark ? "text-muted-foreground" : "text-muted-foreground"
              }`}
            >
              عمولات المسوقين
            </p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                isDark ? "text-white" : "text-foreground"
              }`}
            >
              {formatPrice(stats.byType?.AFFILIATE || 0)}
            </p>
          </div>
          <CurrencyDollarIcon className="h-8 w-8 text-success" />
        </div>
      </div>

      <div
        className={`${
          isDark ? "bg-gray-800" : "bg-white"
        } rounded-lg shadow p-6`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p
              className={`text-sm ${
                isDark ? "text-muted-foreground" : "text-muted-foreground"
              }`}
            >
              عمولات التجار
            </p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                isDark ? "text-white" : "text-foreground"
              }`}
            >
              {formatPrice(stats.byType?.MERCHANT || 0)}
            </p>
          </div>
          <CurrencyDollarIcon className="h-8 w-8 text-primary" />
        </div>
      </div>

      <div
        className={`${
          isDark ? "bg-gray-800" : "bg-white"
        } rounded-lg shadow p-6`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p
              className={`text-sm ${
                isDark ? "text-muted-foreground" : "text-muted-foreground"
              }`}
            >
              عمولات المنصة
            </p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                isDark ? "text-white" : "text-foreground"
              }`}
            >
              {formatPrice(stats.byType?.PLATFORM || 0)}
            </p>
          </div>
          <CurrencyDollarIcon className="h-8 w-8 text-orange-600" />
        </div>
      </div>

      <div
        className={`${
          isDark ? "bg-gray-800" : "bg-white"
        } rounded-lg shadow p-6`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p
              className={`text-sm ${
                isDark ? "text-muted-foreground" : "text-muted-foreground"
              }`}
            >
              طلبات السحب المعلقة
            </p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                isDark ? "text-white" : "text-foreground"
              }`}
            >
              {pendingPayoutsCount}
            </p>
          </div>
          <BanknotesIcon className="h-8 w-8 text-warning" />
        </div>
      </div>

      <div
        className={`${
          isDark ? "bg-gray-800" : "bg-white"
        } rounded-lg shadow p-6`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p
              className={`text-sm ${
                isDark ? "text-muted-foreground" : "text-muted-foreground"
              }`}
            >
              قيمة السحب المعلق
            </p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                isDark ? "text-white" : "text-foreground"
              }`}
            >
              {formatPrice(pendingPayoutAmount)}
            </p>
          </div>
          <BanknotesIcon className="h-8 w-8 text-cyan-600" />
        </div>
      </div>
    </div>
  );
};
