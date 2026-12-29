// The server sends a product page with the product's photo and name already in
// the HTML, laid over the page (injectProductFirstView in the backend's
// storefrontSeoService.js). This removes that first view once the real page
// has drawn a large photo, so the visitor never sees a spinner in between.

const FIRST_VIEW_SELECTOR = "[data-sf-first-view]";
const CHECK_EVERY_MS = 100;
// The CSS sent with the first view hides it after 12 seconds on its own.
const GIVE_UP_AFTER_MS = 10000;
const MIN_PHOTO_WIDTH = 240;
// The gallery and the product's name arrive in separate chunks. Leaving on the
// photo alone showed the photo with a blank where the name had just been.
const WAIT_FOR_HEADING_MS = 1500;

const isLargeDrawnPhoto = (img: HTMLImageElement): boolean =>
  img.complete && img.naturalWidth > 0 && img.getBoundingClientRect().width >= MIN_PHOTO_WIDTH;

// Some themes (zid-elegant) draw their page inside a shadow root.
const hasDrawnLargePhoto = (root: HTMLElement): boolean =>
  Array.from(root.querySelectorAll("img")).some(isLargeDrawnPhoto) ||
  Array.from(root.querySelectorAll("*")).some(
    (element) =>
      element.shadowRoot !== null &&
      Array.from(element.shadowRoot.querySelectorAll("img")).some(isLargeDrawnPhoto),
  );

export const removeServerFirstView = (): void => {
  document.querySelector(FIRST_VIEW_SELECTOR)?.remove();
};

/** Returns a function that stops watching. */
export const releaseServerFirstViewWhenReady = (): (() => void) => {
  const root = document.getElementById("root");
  if (!root || !document.querySelector(FIRST_VIEW_SELECTOR)) {
    return () => {};
  }

  const startedAt = Date.now();
  let photoDrawnAt = 0;
  const timer = window.setInterval(() => {
    const now = Date.now();
    if (!photoDrawnAt && hasDrawnLargePhoto(root)) {
      photoDrawnAt = now;
    }
    const pageIsReady =
      photoDrawnAt > 0 &&
      (root.querySelector("h1") !== null || now - photoDrawnAt >= WAIT_FOR_HEADING_MS);
    if (pageIsReady || now - startedAt >= GIVE_UP_AFTER_MS) {
      window.clearInterval(timer);
      removeServerFirstView();
    }
  }, CHECK_EVERY_MS);

  return () => window.clearInterval(timer);
};
