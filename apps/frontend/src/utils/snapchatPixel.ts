/**
 * Snapchat Pixel Utility
 *
 * Official Snap Pixel loader (`https://sc-static.net/scevent.min.js`) and
 * standard event dispatch helpers (`window.snaptr`).
 */

export type SnapchatTrackingConfig = {
  trackPageView: boolean;
  trackViewContent: boolean;
  trackAddToCart: boolean;
  trackInitiateCheckout: boolean;
  trackPurchase: boolean;
  trackSearch: boolean;
  trackAddWishlist: boolean;
};

const DEFAULT_CONFIG: SnapchatTrackingConfig = {
  trackPageView: true,
  trackViewContent: true,
  trackAddToCart: true,
  trackInitiateCheckout: true,
  trackPurchase: true,
  trackSearch: true,
  trackAddWishlist: false,
};

const SNAP_PIXEL_SCRIPT_URL = "https://sc-static.net/scevent.min.js";

let pixelId: string | null = null;
let isInitialized = false;
let trackingConfig: SnapchatTrackingConfig = { ...DEFAULT_CONFIG };
const RECENT_EVENT_WINDOW_MS = 700;
const recentEvents = new Map<string, number>();

const shouldSkipEvent = (key: string): boolean => {
  const now = Date.now();
  const last = recentEvents.get(key);
  if (last && now - last < RECENT_EVENT_WINDOW_MS) {
    return true;
  }
  recentEvents.set(key, now);
  return false;
};

const ensureSnaptr = (): ((...args: unknown[]) => void) | null => {
  if (typeof window === "undefined") return null;

  const w = window as unknown as {
    snaptr?: ((...args: unknown[]) => void) & {
      handleRequest?: (...args: unknown[]) => void;
      queue?: unknown[][];
    };
  };

  if (typeof w.snaptr === "function") {
    return w.snaptr;
  }

  const snaptr = function (...args: unknown[]) {
    if (snaptr.handleRequest) {
      snaptr.handleRequest(...args);
    } else {
      snaptr.queue = snaptr.queue || [];
      snaptr.queue.push(args);
    }
  } as ((...args: unknown[]) => void) & {
    handleRequest?: (...args: unknown[]) => void;
    queue?: unknown[][];
  };
  snaptr.queue = [];
  w.snaptr = snaptr;

  if (typeof document !== "undefined") {
    const existing = document.querySelector(
      `script[src="${SNAP_PIXEL_SCRIPT_URL}"]`,
    );
    if (!existing) {
      const script = document.createElement("script");
      script.type = "text/javascript";
      script.async = true;
      script.src = SNAP_PIXEL_SCRIPT_URL;
      const firstScript = document.getElementsByTagName("script")[0];
      if (firstScript && firstScript.parentNode) {
        firstScript.parentNode.insertBefore(script, firstScript);
      } else if (document.head) {
        document.head.appendChild(script);
      }
    }
  }

  return snaptr;
};

const generateEventId = (): string =>
  `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

const withSnaptr = (
  callback: (snaptr: (...args: unknown[]) => void) => void,
): boolean => {
  if (!pixelId || typeof window === "undefined") return false;
  const snaptr = ensureSnaptr();
  if (!snaptr) return false;
  callback(snaptr);
  return true;
};

export const configureSnapchatPixel = (
  config: Partial<SnapchatTrackingConfig>,
) => {
  trackingConfig = {
    ...trackingConfig,
    ...config,
  };
};

export const loadSnapchatPixel = (
  pixelIdParam: string,
  config?: Partial<SnapchatTrackingConfig>,
) => {
  if (!pixelIdParam || typeof window === "undefined") return;

  if (config) {
    configureSnapchatPixel(config);
  }

  if (isInitialized && pixelId === pixelIdParam) {
    return;
  }

  pixelId = pixelIdParam;

  try {
    const snaptr = ensureSnaptr();
    if (!snaptr) return;
    snaptr("init", pixelIdParam);
    if (trackingConfig.trackPageView) {
      snaptr("track", "PAGE_VIEW");
    }
    isInitialized = true;
  } catch (error) {
    console.error("[Snapchat Pixel] Error loading script:", error);
  }
};

export const trackSnapPageView = () => {
  if (!trackingConfig.trackPageView) return;
  withSnaptr((snaptr) => {
    snaptr("track", "PAGE_VIEW");
  });
};

export const trackSnapViewContent = (product: {
  id: string;
  name: string;
  price: number;
  category?: string;
  currency?: string;
}) => {
  if (!trackingConfig.trackViewContent) return;
  const eventKey = `VIEW_CONTENT:${product.id}:${product.price}`;
  if (shouldSkipEvent(eventKey)) return;

  const eventId = generateEventId();
  const payload = {
    item_ids: [product.id],
    description: product.name,
    currency: product.currency || "EGP",
    price: product.price,
    ...(product.category ? { item_category: product.category } : {}),
    client_dedup_id: eventId,
  };

  withSnaptr((snaptr) => {
    snaptr("track", "VIEW_CONTENT", payload);
  });

  return eventId;
};

export const trackSnapAddToCart = (product: {
  id: string;
  name: string;
  price: number;
  quantity?: number;
  currency?: string;
}) => {
  if (!trackingConfig.trackAddToCart) return;
  const quantity = product.quantity || 1;
  const eventKey = `ADD_CART:${product.id}:${product.price}:${quantity}`;
  if (shouldSkipEvent(eventKey)) return;

  const eventId = generateEventId();
  const payload = {
    item_ids: [product.id],
    description: product.name,
    currency: product.currency || "EGP",
    price: product.price * quantity,
    number_items: quantity,
    client_dedup_id: eventId,
  };

  withSnaptr((snaptr) => {
    snaptr("track", "ADD_CART", payload);
  });

  return eventId;
};

export const trackSnapInitiateCheckout = (cart: {
  items: Array<{ id: string; quantity: number; price: number }>;
  total: number;
  currency?: string;
}) => {
  if (!trackingConfig.trackInitiateCheckout) return;
  const itemsKey = cart.items
    .map((item) => `${item.id}:${item.quantity}:${item.price}`)
    .join("|");
  const eventKey = `START_CHECKOUT:${itemsKey}:${cart.total}`;
  if (shouldSkipEvent(eventKey)) return;

  const eventId = generateEventId();
  const payload = {
    item_ids: cart.items.map((item) => item.id),
    currency: cart.currency || "EGP",
    price: cart.total,
    number_items: cart.items.reduce((sum, item) => sum + item.quantity, 0),
    client_dedup_id: eventId,
  };

  withSnaptr((snaptr) => {
    snaptr("track", "START_CHECKOUT", payload);
  });

  return eventId;
};

export const trackSnapPurchase = (
  order: {
    orderNumber: string;
    items: Array<{ id: string; quantity: number; price: number }>;
    total: number;
    currency?: string;
  },
  customEventId?: string,
) => {
  if (!trackingConfig.trackPurchase) return;
  const eventKey = `PURCHASE:${order.orderNumber}:${order.total}`;
  if (shouldSkipEvent(eventKey)) return;

  const eventId = customEventId || generateEventId();
  const payload = {
    item_ids: order.items.map((item) => item.id),
    currency: order.currency || "EGP",
    price: order.total,
    number_items: order.items.reduce((sum, item) => sum + item.quantity, 0),
    transaction_id: order.orderNumber,
    client_dedup_id: eventId,
  };

  withSnaptr((snaptr) => {
    snaptr("track", "PURCHASE", payload);
  });

  return eventId;
};

export const trackSnapSearch = (searchQuery: string) => {
  if (!trackingConfig.trackSearch) return;
  const trimmed = searchQuery.trim();
  if (!trimmed) return;
  const eventKey = `SEARCH:${trimmed.toLowerCase()}`;
  if (shouldSkipEvent(eventKey)) return;

  const eventId = generateEventId();
  withSnaptr((snaptr) => {
    snaptr("track", "SEARCH", {
      search_string: trimmed,
      client_dedup_id: eventId,
    });
  });

  return eventId;
};

export const trackSnapAddWishlist = (product: {
  id: string;
  name: string;
  price: number;
  currency?: string;
}) => {
  if (!trackingConfig.trackAddWishlist) return;
  const eventKey = `ADD_TO_WISHLIST:${product.id}:${product.price}`;
  if (shouldSkipEvent(eventKey)) return;

  const eventId = generateEventId();
  withSnaptr((snaptr) => {
    snaptr("track", "ADD_TO_WISHLIST", {
      item_ids: [product.id],
      description: product.name,
      currency: product.currency || "EGP",
      price: product.price,
      client_dedup_id: eventId,
    });
  });

  return eventId;
};

export const isSnapchatPixelInitialized = (): boolean => isInitialized;

export const getSnapchatPixelId = (): string | null => pixelId;

export const resetSnapchatPixelStateForTests = (): void => {
  pixelId = null;
  isInitialized = false;
  trackingConfig = { ...DEFAULT_CONFIG };
  recentEvents.clear();
};
