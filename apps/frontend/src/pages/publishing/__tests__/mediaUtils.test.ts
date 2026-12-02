import { describe, expect, it } from "vitest";
import { classifyMedia, filenameFromUrl, filterMedia, formatFileSize } from "../mediaUtils";
import type { MediaAsset } from "../../../services/mediaLibraryService";

const asset = (overrides: Partial<MediaAsset>): MediaAsset => ({
  id: "1",
  url: "/uploads/products/a.png",
  filename: "a.png",
  fileType: "image/png",
  kind: "image",
  fileSize: 1000,
  uploadedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

describe("mediaUtils", () => {
  it("classifies by mime type first and falls back to the extension", () => {
    expect(classifyMedia("video/mp4")).toBe("video");
    expect(classifyMedia("image/webp")).toBe("image");
    expect(classifyMedia(null, "/uploads/a.MP4")).toBe("video");
    expect(classifyMedia(null, "/uploads/a.jpeg?x=1")).toBe("image");
    expect(classifyMedia(null, "/uploads/file.bin")).toBe("other");
  });

  it("formats file sizes", () => {
    expect(formatFileSize(0)).toBe("—");
    expect(formatFileSize(900)).toBe("900 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("filters by kind", () => {
    const assets = [
      asset({ id: "1", fileType: "image/png" }),
      asset({ id: "2", fileType: "video/mp4" }),
    ];
    expect(filterMedia(assets, "video").map((item) => item.id)).toEqual(["2"]);
    expect(filterMedia(assets, "all")).toHaveLength(2);
  });

  it("extracts a decoded filename from a URL", () => {
    expect(filenameFromUrl("https://x.test/uploads/%D8%B5%D9%88%D8%B1%D8%A9.png?w=1")).toBe(
      "صورة.png",
    );
  });
});
