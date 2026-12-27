import React from "react";
import {
  MapPinIcon,
  ExclamationTriangleIcon,
  CalendarIcon,
} from "@heroicons/react/24/outline";
import { GovernorateAreaSearch } from "../../../../components/ui/GovernorateAreaSearch";
import { EGYPT_GOVERNORATES } from "../../../../constants/egyptGovernorates";
import { ShippingInfo } from "./types";
import {
  headingStyle,
  mutedStyle,
  dangerStyle,
  primaryStyle,
  warningStyle,
} from "./styles";
import { DateInput } from '../../../ui/DateInput';

interface QuickOrderDeliveryFormProps {
  city: string;
  setCity: (city: string) => void;
  area: string;
  setArea: (area: string) => void;
  address: string;
  setAddress: (address: string) => void;
  shippingInfo: ShippingInfo | null;
  loadingShipping: boolean;
  shippingInput: string;
  manualShipping: string | null;
  setManualShipping: (v: string | null) => void;
  shippingCost: number;
  isScheduledOrder: boolean;
  setIsScheduledOrder: (isScheduled: boolean) => void;
  scheduledDeliveryDate: string;
  setScheduledDeliveryDate: (date: string) => void;
  scheduledDeliveryTime: string;
  setScheduledDeliveryTime: (time: string) => void;
  scheduledNotes: string;
  setScheduledNotes: (notes: string) => void;
  notes: string;
  setNotes: (notes: string) => void;
}

export const QuickOrderDeliveryForm: React.FC<QuickOrderDeliveryFormProps> = ({
  city,
  setCity,
  area,
  setArea,
  address,
  setAddress,
  shippingInfo,
  loadingShipping,
  shippingInput,
  manualShipping,
  setManualShipping,
  shippingCost,
  isScheduledOrder,
  setIsScheduledOrder,
  scheduledDeliveryDate,
  setScheduledDeliveryDate,
  scheduledDeliveryTime,
  setScheduledDeliveryTime,
  scheduledNotes,
  setScheduledNotes,
  notes,
  setNotes,
}) => {
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Shipping & Location Info */}
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <h3
          className="mb-3 sm:mb-4 flex items-center gap-2 font-semibold text-sm sm:text-base"
          style={headingStyle}
        >
          <MapPinIcon className="h-5 w-5" style={mutedStyle} />
          عنوان وموقع التوصيل
        </h3>

        <div className="space-y-3 sm:space-y-4">
          {/* Smart Governorate and Area Search */}
          <div>
            <label className="mb-1 block text-xs" style={mutedStyle}>
              البحث الذكي عن المحافظة والمنطقة (شركة الشحن)
            </label>
            <GovernorateAreaSearch
              value={{ governorate: city, area }}
              onChange={(next) => {
                setCity(next.governorate);
                setArea(next.area);
              }}
              placeholder="ابحث عن المحافظة أو المنطقة..."
              searchPlaceholder="اكتب اسم المحافظة أو المدينة..."
              emptyText="لا توجد مناطق مطابقة"
              loadingText="جاري البحث..."
              autoSearchText={address || ""}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs" style={mutedStyle}>
                المحافظة <span style={dangerStyle}>*</span>
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <option value="">اختر المحافظة...</option>
                {EGYPT_GOVERNORATES.map((gov) => (
                  <option key={gov.id} value={gov.nameAr}>
                    {gov.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs" style={mutedStyle}>
                المدينة / المنطقة التابعة
              </label>
              <input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="المدينة أو المنطقة"
                className="h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs" style={mutedStyle}>
              العنوان بالتفصيل
            </label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="h-20 w-full resize-none rounded-lg border border-border/70 bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              placeholder="اسم الشارع، رقم العمارة، علامة مميزة..."
            />
          </div>

          {/* Shipping Cost */}
          <div>
            <label
              htmlFor="quick-order-shipping-cost"
              className="mb-1 block text-xs"
              style={mutedStyle}
            >
              قيمة الشحن
            </label>
            <div className="relative">
              <input
                id="quick-order-shipping-cost"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                placeholder="0"
                value={shippingInput}
                onChange={(e) => setManualShipping(e.target.value)}
                className="h-9 w-full rounded-lg border border-border/70 bg-background px-3 pe-12 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 font-mono tabular-nums"
              />
              <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                ج.م
              </span>
            </div>
            {loadingShipping ? (
              <div
                className="mt-1 text-xs flex items-center gap-2"
                style={mutedStyle}
              >
                <div
                  className="h-4 w-4 animate-spin rounded-full border-2 border-t-transparent"
                  style={{ borderColor: "var(--color-primary)" }}
                />
                جاري حساب تكلفة الشحن...
              </div>
            ) : shippingInfo?.zoneId ? (
              <div
                className="mt-1 text-xs flex items-center justify-between gap-2 flex-wrap"
                style={mutedStyle}
              >
                <span>مدة التوصيل: {shippingInfo.deliveryTime}</span>
                {manualShipping !== null &&
                  shippingCost !== shippingInfo.price && (
                    <button
                      type="button"
                      onClick={() => setManualShipping(null)}
                      className="font-medium"
                      style={primaryStyle}
                    >
                      سعر المنطقة:{" "}
                      <span className="font-mono tabular-nums">{shippingInfo.price}</span> ج.م
                    </button>
                  )}
              </div>
            ) : city ? (
              <div
                className="mt-1 text-xs flex items-center gap-1.5"
                style={warningStyle}
              >
                <ExclamationTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                لا توجد منطقة شحن مسجلة لهذه المحافظة
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Scheduled Order Section */}
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={isScheduledOrder}
            onChange={(e) => setIsScheduledOrder(e.target.checked)}
            className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
          />
          <CalendarIcon className="h-5 w-5 text-warning" />
          <span className="text-sm font-semibold text-foreground">
            جدولة الطلب لتسليمه في تاريخ محدد
          </span>
        </label>

        {isScheduledOrder && (
          <div className="mt-3 space-y-3 pt-3 border-t border-border/40">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  تاريخ التوصيل <span style={dangerStyle}>*</span>
                </label>
                <DateInput
                  value={scheduledDeliveryDate}
                  onChange={(e) => setScheduledDeliveryDate(e.target.value)}
                  min={
                    new Date(Date.now() + 24 * 60 * 60 * 1000)
                      .toISOString()
                      .split("T")[0]
                  }
                  className="business-control-input w-full text-xs font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-foreground">
                  وقت التوصيل المفضل (اختياري)
                </label>
                <input
                  type="time"
                  value={scheduledDeliveryTime}
                  onChange={(e) => setScheduledDeliveryTime(e.target.value)}
                  className="business-control-input w-full text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">
                ملاحظات الجدولة والتسليم
              </label>
              <textarea
                value={scheduledNotes}
                onChange={(e) => setScheduledNotes(e.target.value)}
                placeholder="مثال: تسليم بعد الساعة 5 مساءً..."
                className="business-control-input w-full text-xs h-14 resize-none"
              />
            </div>
          </div>
        )}
      </div>

      {/* Additional Notes */}
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <label className="mb-1 block text-xs" style={mutedStyle}>
          ملاحظات الطلب (اختياري)
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="business-chat-input h-16 w-full resize-none text-sm"
          placeholder="أي ملاحظات إضافية على الطلب..."
        />
      </div>
    </div>
  );
};
