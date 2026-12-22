import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getGovernorateByName } from "../../constants/egyptGovernorates";
import type { CustomerLocationData } from "../utils/locationCaptureSettings";

export interface CheckoutFormData {
  customerName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  governorate: string;
  notes?: string;
  deliverySlot?: string;
  customerLocation?: CustomerLocationData | null;
}

export interface AppliedCheckoutCoupon {
  code: string;
  name?: string;
  discountAmount: number;
  finalAmount?: number;
  orderAmount?: number;
}

export interface StorefrontTierProgress {
  method: string;
  metricLabel: string;
  currentMetric: number;
  tier: {
    id: string;
    name?: string;
    nameAr?: string;
    color?: string;
    icon?: string;
    benefits?: any;
  } | null;
  nextTier: {
    id: string;
    name?: string;
    nameAr?: string;
    color?: string;
    targetMetric: number;
    remainingMetric: number;
    benefits?: any;
  } | null;
  rewards: {
    freeShipping: boolean;
    discountPercent: number;
  };
  activeVoucher: {
    id: string;
    percent: number;
    amount: number;
    expiresAt: string;
  } | null;
  walletBalance: number;
  loyaltySystem: string;
}

/** What the visitor's IP prefilled; an empty city means the lookup did not fill it. */
export interface IpPrefill {
  governorate: string;
  city: string;
}

interface CheckoutStore {
  formData: CheckoutFormData;
  /** Set while the governorate is still only a guess from the visitor's IP. */
  ipPrefill: IpPrefill | null;
  paymentMethod: 'cod' | 'card' | 'wallet';
  appliedCoupon: AppliedCheckoutCoupon | null;
  pendingCouponCode: string | null;
  tierProgress: StorefrontTierProgress | null;

  // Actions
  updateFormData: (data: Partial<CheckoutFormData>) => void;
  prefillFromIp: (governorate: string, city: string | null) => void;
  setPaymentMethod: (method: 'cod' | 'card' | 'wallet') => void;
  setAppliedCoupon: (coupon: AppliedCheckoutCoupon | null) => void;
  setPendingCouponCode: (code: string | null) => void;
  clearAppliedCoupon: () => void;
  setTierProgress: (progress: StorefrontTierProgress | null) => void;
  resetCheckout: () => void;
}

const initialFormData: CheckoutFormData = {
  customerName: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  governorate: "",
  notes: "",
  customerLocation: null,
};

/** The form with the IP guess blanked out, i.e. only what better sources filled in. */
export const withoutIpPrefill = (
  formData: CheckoutFormData,
  ipPrefill: IpPrefill | null | undefined,
): CheckoutFormData =>
  ipPrefill
    ? {
        ...formData,
        governorate: "",
        city: formData.city === ipPrefill.city ? "" : formData.city,
      }
    : formData;

export const useCheckoutStore = create<CheckoutStore>()(
  persist(
    (set) => ({
      formData: initialFormData,
      ipPrefill: null,
      paymentMethod: 'cod',
      appliedCoupon: null,
      pendingCouponCode: null,
      tierProgress: null,

      updateFormData: (data) => {
        set((state) => {
          if (data.governorate === undefined) {
            return { formData: { ...state.formData, ...data } };
          }
          // Any governorate set here outranks the IP guess; a different one also
          // makes the guessed city wrong.
          const base =
            state.ipPrefill &&
            getGovernorateByName(data.governorate) ===
              getGovernorateByName(state.ipPrefill.governorate)
              ? state.formData
              : withoutIpPrefill(state.formData, state.ipPrefill);
          return { formData: { ...base, ...data }, ipPrefill: null };
        });
      },

      prefillFromIp: (governorate, city) => {
        set((state) => {
          const known = withoutIpPrefill(state.formData, state.ipPrefill);
          const guessedCity = known.city?.trim() ? "" : city || "";
          return {
            formData: {
              ...known,
              governorate,
              ...(guessedCity ? { city: guessedCity } : {}),
            },
            ipPrefill: { governorate, city: guessedCity },
          };
        });
      },

      setPaymentMethod: (method) => {
        set({ paymentMethod: method });
      },

      setAppliedCoupon: (coupon) => {
        set({ appliedCoupon: coupon });
      },

      setPendingCouponCode: (code) => {
        set({ pendingCouponCode: code });
      },

      clearAppliedCoupon: () => {
        set({ appliedCoupon: null });
      },

      setTierProgress: (progress) => {
        set({ tierProgress: progress });
      },

      resetCheckout: () => {
        set({ formData: initialFormData, ipPrefill: null, paymentMethod: 'cod', appliedCoupon: null, pendingCouponCode: null, tierProgress: null });
      },
    }),
    {
      name: "sf-checkout-storage",
      storage: createJSONStorage(() => sessionStorage), // Use session storage for checkout draft
    }
  )
);
