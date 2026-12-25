import { toast } from "sonner";

/**
 * Android's WebView ignores blob downloads, window.print() and blank popups, which is how the
 * export and print buttons across the app work. This routes all three to the native plugin.
 * Browsers and older APKs without the plugin are left untouched.
 */
interface NativeFilesPlugin {
  saveFile(options: { name: string; mimeType: string; base64: string }): Promise<{ inDownloads: boolean }>;
  printHtml(options: { name: string; html: string }): Promise<unknown>;
  printPage(options: { name: string }): Promise<unknown>;
}

const getPlugin = (): NativeFilesPlugin | null => {
  const capacitor = (window as any).Capacitor;
  const plugin = capacitor?.isNativePlatform?.() ? capacitor.Plugins?.MaxPFiles : null;
  return typeof plugin?.saveFile === "function" ? plugin : null;
};

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const dataUrlToBlob = (url: string): Blob => {
  const comma = url.indexOf(",");
  const meta = url.slice(5, comma);
  const body = url.slice(comma + 1);
  const bytes = /;base64$/i.test(meta)
    ? Uint8Array.from(atob(body), (char) => char.charCodeAt(0))
    : new TextEncoder().encode(decodeURIComponent(body));
  return new Blob([bytes], { type: meta.split(";")[0] || "text/plain" });
};

const serialize = (doc: Document): string => {
  const root = doc.documentElement.cloneNode(true) as HTMLElement;
  // A cloned canvas is blank, so barcodes and charts are carried over as images.
  const originals = doc.querySelectorAll("canvas");
  root.querySelectorAll("canvas").forEach((canvas, index) => {
    const image = doc.createElement("img");
    image.src = originals[index].toDataURL();
    image.style.cssText = canvas.style.cssText;
    canvas.replaceWith(image);
  });
  return `<!DOCTYPE html>${root.outerHTML}`;
};

let installed = false;

export function installNativeFiles(): void {
  if (installed || typeof window === "undefined") return;
  const plugin = getPlugin();
  if (!plugin) return;
  installed = true;

  const failed = (message: string) => (error: unknown) => {
    console.error("[NATIVE-FILES]", error);
    toast.error(message);
  };

  // 1. Downloads
  const blobs = new Map<string, Blob>();
  const createObjectURL = URL.createObjectURL.bind(URL);
  const revokeObjectURL = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (source: Blob | MediaSource) => {
    const url = createObjectURL(source);
    if (source instanceof Blob) blobs.set(url, source);
    return url;
  };
  URL.revokeObjectURL = (url: string) => {
    blobs.delete(url);
    revokeObjectURL(url);
  };

  const saveFrom = (url: string, name: string): boolean => {
    const blob = url.startsWith("data:") ? dataUrlToBlob(url) : blobs.get(url);
    if (!blob) return false;
    toBase64(blob)
      .then((base64) =>
        plugin.saveFile({ name: name || "MaxP", mimeType: blob.type || "application/octet-stream", base64 }),
      )
      .then(({ inDownloads }) => toast.success(inDownloads ? "تم حفظ الملف في التنزيلات" : "تم حفظ الملف"))
      .catch(failed("تعذر حفظ الملف"));
    return true;
  };
  const saveAnchor = (anchor: HTMLAnchorElement): boolean =>
    /^(blob|data):/i.test(anchor.href) && saveFrom(anchor.href, anchor.download);

  document.addEventListener(
    "click",
    (event) => {
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (anchor && saveAnchor(anchor)) event.preventDefault();
    },
    true,
  );
  // Most exports click a link that was never added to the page, which the listener above cannot see.
  HTMLAnchorElement.prototype.click = function click() {
    if (this.isConnected || !saveAnchor(this)) HTMLElement.prototype.click.call(this);
  };
  HTMLAnchorElement.prototype.dispatchEvent = function dispatchEvent(event: Event) {
    if (event.type === "click" && !this.isConnected && saveAnchor(this)) return true;
    return EventTarget.prototype.dispatchEvent.call(this, event);
  };

  // 2. Printing
  const printFailed = failed("تعذرت الطباعة");
  const printDocument = (doc: Document) => {
    plugin.printHtml({ name: doc.title || "MaxP", html: serialize(doc) }).catch(printFailed);
  };
  window.print = () => {
    plugin.printPage({ name: document.title || "MaxP" }).catch(printFailed);
  };
  const contentWindow = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
  if (contentWindow?.get) {
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      ...contentWindow,
      get(this: HTMLIFrameElement) {
        const frame = contentWindow.get!.call(this) as Window | null;
        try {
          if (frame?.document) frame.print = () => printDocument(frame.document);
        } catch {
          // Another site's frame: it stays as it is.
        }
        return frame;
      },
    });
  }

  // 3. Blank popups: the WebView has one window, so the caller gets a hidden page to write and print.
  const openWindow = window.open.bind(window);
  window.open = (url?: string | URL, target?: string, features?: string) => {
    const address = String(url ?? "");
    if (address.startsWith("blob:") && saveFrom(address, "")) return null;
    if (address && address !== "about:blank") return openWindow(url, target, features);

    const iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;inset-inline-start:-10000px;width:800px;height:1100px;border:0";
    document.body.appendChild(iframe);
    const frame = iframe.contentWindow;
    if (!frame) return null;

    const go = (next: string) => {
      iframe.remove();
      if (!(next.startsWith("blob:") && saveFrom(next, ""))) window.location.assign(next);
    };
    const location = {
      get href() {
        return "about:blank";
      },
      set href(next: string) {
        go(next);
      },
      assign: go,
      replace: go,
    };
    return new Proxy({} as Window, {
      get(_target, key) {
        if (key === "location") return location;
        if (key === "closed") return !iframe.isConnected;
        if (key === "close") return () => iframe.remove();
        const value = (frame as any)[key];
        return typeof value === "function" ? value.bind(frame) : value;
      },
      set(_target, key, value) {
        if (key === "location") go(String(value));
        else (frame as any)[key] = value;
        return true;
      },
    });
  };
}
