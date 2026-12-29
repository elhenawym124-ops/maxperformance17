import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  releaseServerFirstViewWhenReady,
  removeServerFirstView,
} from "../utils/serverFirstView";

const firstView = () => document.querySelector("[data-sf-first-view]");

const addPhoto = (width: number, loaded = true): void => {
  const img = document.createElement("img");
  Object.defineProperty(img, "complete", { value: loaded });
  Object.defineProperty(img, "naturalWidth", { value: loaded ? 960 : 0 });
  img.getBoundingClientRect = () => ({ width }) as DOMRect;
  document.getElementById("root")?.appendChild(img);
};

describe("server first view of a product page", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div data-sf-first-view></div><div id="root"></div>';
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("stays while the page has only small or unloaded pictures", () => {
    releaseServerFirstViewWhenReady();
    addPhoto(48);
    addPhoto(400, false);
    vi.advanceTimersByTime(2000);

    expect(firstView()).not.toBeNull();
  });

  it("goes once the page has drawn a large photo and its heading", () => {
    releaseServerFirstViewWhenReady();
    vi.advanceTimersByTime(500);
    expect(firstView()).not.toBeNull();

    addPhoto(400);
    vi.advanceTimersByTime(300);
    expect(firstView()).not.toBeNull();

    document.getElementById("root")?.appendChild(document.createElement("h1"));
    vi.advanceTimersByTime(100);

    expect(firstView()).toBeNull();
  });

  it("does not wait for a heading longer than a second and a half", () => {
    releaseServerFirstViewWhenReady();
    addPhoto(400);
    vi.advanceTimersByTime(1400);
    expect(firstView()).not.toBeNull();

    vi.advanceTimersByTime(300);

    expect(firstView()).toBeNull();
  });

  it("sees a photo that a theme draws inside a shadow root", () => {
    releaseServerFirstViewWhenReady();
    const host = document.createElement("div");
    document.getElementById("root")?.appendChild(host);
    const img = document.createElement("img");
    Object.defineProperty(img, "complete", { value: true });
    Object.defineProperty(img, "naturalWidth", { value: 960 });
    img.getBoundingClientRect = () => ({ width: 400 }) as DOMRect;
    host.attachShadow({ mode: "open" }).appendChild(img);
    vi.advanceTimersByTime(1700);

    expect(firstView()).toBeNull();
  });

  it("goes after ten seconds even if the page never draws one", () => {
    releaseServerFirstViewWhenReady();
    vi.advanceTimersByTime(10100);

    expect(firstView()).toBeNull();
  });

  it("does nothing on pages the server sent without a first view", () => {
    removeServerFirstView();
    const stop = releaseServerFirstViewWhenReady();
    addPhoto(400);

    expect(() => stop()).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });
});
