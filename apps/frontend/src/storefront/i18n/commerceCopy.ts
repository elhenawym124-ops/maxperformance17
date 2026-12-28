import { useCallback } from "react";
import { useStorefrontTheme } from "../engine/ThemeProvider";
import { getStorefrontLocale } from "./storefrontLocale";
import type { StorefrontLocale } from "./types";

type SectionSettings = Record<string, unknown>;

/**
 * English texts for the shop bar, cart and checkout sections. Their built-in defaults are Arabic, so an
 * English page shows these wherever the store has no text of its own.
 */
const ENGLISH_SECTION_DEFAULTS: Record<string, SectionSettings> = {
  "cart-items": {
    title: "Shopping Cart",
    subtitle: "Review your items and adjust quantities before you check out.",
    emptyTitle: "Your cart is empty",
    emptyText: "You have not added any items to your cart yet.",
    continueShoppingText: "Continue Shopping",
    serviceNoteLabel: "Before we confirm your order",
    serviceNote: "Have a special request? Add a note in the next step and we will review it.",
    serviceHighlights: ["Protected packaging", "Clear shipping cost", "Fast support"],
  },
  "order-summary": {
    title: "Order Summary",
    subtitle: "Your price, shipping and coupon in one place.",
    shippingHelpText: "Shipping appears once you choose your governorate at checkout.",
    couponPlaceholder: "Coupon code",
    couponButtonText: "Apply",
    checkoutButtonText: "Checkout",
    subtotalLabel: "Subtotal",
    shippingLabel: "Shipping",
    shippingValueText: "Calculated at checkout",
    totalLabel: "Estimated total",
    assuranceTitle: "Included with your order",
    assuranceItems: ["Protected packaging", "We confirm your details when needed", "Updates until delivery"],
    nextStepsTitle: "What happens next",
    nextSteps: ["We review your items and address", "We confirm the shipping cost", "We keep you updated until delivery"],
  },
  "checkout-form": {
    title: "Contact details",
    subtitle: "We use these details to confirm your order and arrange delivery.",
    shippingTitle: "Shipping address",
    shippingDescription: "Your address lets us work out the shipping cost.",
    notesTitle: "Order notes",
    notesDescription: "Add any delivery notes or extra details about your order.",
    notesOptionalLabel: "(optional)",
    notesPlaceholder: "Any notes about delivery or your order",
    fullNameLabel: "Full name",
    fullNamePlaceholder: "e.g. Sara Ahmed",
    emailLabel: "Email",
    phoneLabel: "Phone number",
    addressLabel: "Full address",
    addressPlaceholder: "Street, area and building number",
    cityLabel: "City",
    cityPlaceholder: "e.g. Nasr City",
    governorateLabel: "Governorate",
    governoratePlaceholder: "Choose a governorate",
    autoDetectHint: "We will try to suggest your governorate from the city or address.",
    autoDetectSuccessText: "We suggested your governorate. You can change it if needed.",
    assuranceBadge: "Secure checkout",
    assuranceItems: ["We confirm your details first", "Protected packaging", "Updates until delivery"],
  },
  payment: {
    title: "Payment method",
    subtitle: "Choose how you want to pay, then review shipping and total.",
    summaryTitle: "Order summary",
    summaryDescription: "Price, shipping and any discount before you confirm.",
    confirmOrderText: "Confirm order",
    payButtonPrefix: "Pay",
    processingText: "Sending your order...",
    shippingPromptText: "Choose your governorate to calculate shipping.",
    enterGovernorateText: "Choose a governorate",
    subtotalLabel: "Subtotal",
    shippingLabel: "Shipping",
    totalLabel: "Total",
    calculatingText: "Calculating...",
    shippingCalculatedText: "Shipping to {{governorate}} is included in the total.",
    noShippingChargeText: "No shipping charge for this governorate right now.",
    shippingErrorText: "We could not calculate shipping now. We will confirm it with your order.",
    governorateRequiredText: "Choose a governorate before you confirm your order.",
    invalidEmailText: "This email address is not valid. Correct it or leave it empty.",
    invalidPhoneText: "This phone number is not valid (example: 01xxxxxxxxx or +201xxxxxxxxx).",
    securityText: "Secure, encrypted payment",
    assuranceBadge: "Before you pay",
    assuranceTitle: "We review your order, address and final shipping step by step.",
    assuranceItems: ["We review your address and items", "We confirm the shipping cost", "We keep you updated until delivery"],
    postConfirmStepsTitle: "After you confirm",
    postConfirmSteps: ["You get your order number right away", "We prepare your items", "We arrange delivery with you"],
    codLabel: "Cash on delivery",
    codDesc: "Pay in cash when your order arrives",
    cardLabel: "Credit / debit card",
    cardDesc: "Visa, Mastercard or any saved card",
  },
  "shop-command-bar": {
    subtitle: "Search, filter by category and sort without leaving the page.",
    searchPlaceholder: "Search products",
    allCategoriesLabel: "All products",
    resultsLabel: "products",
    clearButtonText: "Clear filters",
  },
};

/** A blank value in these fields is how a store hides the line, so it stays blank. */
const BLANK_HIDES_TEXT: Record<string, string[]> = {
  "order-summary": ["title", "subtitle"],
  "checkout-form": ["subtitle", "shippingDescription"],
};

/** These themes use the same fields for students and courses, so shop wording would be wrong there. */
const ACADEMY_THEME_IDS = ["academy-stage-3d", "edu-academy-pro"];

const isEnglishStorefront = (locale: StorefrontLocale, direction?: string) =>
  locale === "en" && direction === "ltr";

export const withEnglishSectionDefaults = <T extends SectionSettings | undefined>(
  sectionType: string,
  settings: T,
  locale: StorefrontLocale,
  theme?: { id?: string; direction?: string } | null,
): T => {
  const defaults = ENGLISH_SECTION_DEFAULTS[sectionType];
  if (
    !defaults ||
    !isEnglishStorefront(locale, theme?.direction) ||
    ACADEMY_THEME_IDS.includes(theme?.id || "")
  ) {
    return settings;
  }

  const result: SectionSettings = { ...settings };
  Object.entries(defaults).forEach(([key, text]) => {
    const current = result[key];
    const isMissing = current === undefined || current === null;
    if (isMissing || (current === "" && !BLANK_HIDES_TEXT[sectionType]?.includes(key))) {
      result[key] = text;
    }
  });
  return result as T;
};

/** Returns a picker: the English text while the shopper is on the English storefront, else the Arabic one. */
export const useBilingualCopy = () => {
  const { theme } = useStorefrontTheme();
  const isEnglish = isEnglishStorefront(getStorefrontLocale(), theme?.direction);
  return useCallback((arabic: string, english: string) => (isEnglish ? english : arabic), [isEnglish]);
};
