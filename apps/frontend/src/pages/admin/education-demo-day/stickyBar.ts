/**
 * Bottom bars of the confirmation page. A sticky box stops at the scroller's padding, so each
 * offset takes that padding back. In the app shell the shell scrolls instead of the page, and on
 * phones its fixed menu (66px) covers the bottom.
 */
export const STICKY_BAR =
  "sticky -bottom-24 z-20 border-t border-border/70 bg-card sm:-bottom-12 lg:-bottom-6 max-lg:[.app-shell-content_&]:bottom-[calc(42px+max(env(safe-area-inset-bottom,0px),var(--app-safe-bottom,0px)))]";
