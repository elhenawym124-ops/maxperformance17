// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installNativeFiles } from "../nativeFiles";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const plugin = {
  saveFile: vi.fn().mockResolvedValue({ inDownloads: true }),
  printHtml: vi.fn().mockResolvedValue({}),
  printPage: vi.fn().mockResolvedValue({}),
};

describe("installNativeFiles", () => {
  beforeAll(() => {
    let id = 0;
    URL.createObjectURL = vi.fn(() => `blob:https://maxp.online/${++id}`);
    URL.revokeObjectURL = vi.fn();

    const browserPrint = window.print;
    installNativeFiles();
    expect(window.print).toBe(browserPrint); // a normal browser keeps its own behaviour

    (window as any).Capacitor = { isNativePlatform: () => true, Plugins: { MaxPFiles: plugin } };
    installNativeFiles();
  });

  beforeEach(() => vi.clearAllMocks());

  const saved = async () => {
    await vi.waitFor(() => expect(plugin.saveFile).toHaveBeenCalledTimes(1));
    return plugin.saveFile.mock.calls[0]![0];
  };

  it.each([
    ["click()", (a: HTMLAnchorElement) => a.click()],
    ["a dispatched click", (a: HTMLAnchorElement) => a.dispatchEvent(new MouseEvent("click"))],
    ["a link on the page", (a: HTMLAnchorElement) => {
      document.body.appendChild(a);
      a.click();
      a.remove();
    }],
  ])("saves an export started by %s, even when its address is released at once", async (_name, start) => {
    const url = URL.createObjectURL(new Blob(["a,b"], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "طلبات.csv";
    start(link);
    URL.revokeObjectURL(url);

    expect(await saved()).toEqual({ name: "طلبات.csv", mimeType: "text/csv", base64: btoa("a,b") });
  });

  it("saves data: links and leaves ordinary links alone", async () => {
    const link = document.createElement("a");
    link.href = "https://maxp.online/orders";
    link.dispatchEvent(new MouseEvent("click"));
    link.href = "data:text/plain;charset=utf-8,%D8%A3";
    link.download = "a.txt";
    link.click();

    expect((await saved()).base64).toBe(btoa(String.fromCharCode(...new TextEncoder().encode("أ"))));
  });

  it("prints the page itself", () => {
    window.print();
    expect(plugin.printPage).toHaveBeenCalledTimes(1);
  });

  it("prints what was written to a blank popup, then lets the caller close it", () => {
    const popup = window.open("", "_blank")!;
    popup.document.write("<html><head><title>فاتورة</title></head><body>إجمالي 450</body></html>");
    popup.document.close();
    popup.focus();
    popup.print();
    expect(popup.closed).toBe(false);
    popup.close();

    expect(popup.closed).toBe(true);
    expect(document.querySelector("iframe")).toBeNull();
    expect(plugin.printHtml).toHaveBeenCalledWith({ name: "فاتورة", html: expect.stringContaining("إجمالي 450") });
  });
});
