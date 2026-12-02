import type { MediaAsset, MediaKind } from "../../services/mediaLibraryService";

const VIDEO_EXTENSIONS = /\.(mp4|mov|webm|m4v|avi|mkv)(\?|#|$)/i;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|#|$)/i;

export const classifyMedia = (
  fileType?: string | null,
  url?: string | null,
): MediaKind => {
  const type = String(fileType || "").toLowerCase();
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("image/")) return "image";
  const value = String(url || "");
  if (VIDEO_EXTENSIONS.test(value)) return "video";
  if (IMAGE_EXTENSIONS.test(value)) return "image";
  return "other";
};

export const formatFileSize = (bytes?: number | null): string => {
  const value = Number(bytes) || 0;
  if (value <= 0) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

export const filterMedia = (
  assets: MediaAsset[],
  filter: "all" | MediaKind,
): MediaAsset[] => {
  if (filter === "all") return assets;
  return assets.filter((asset) => classifyMedia(asset.fileType, asset.url) === filter);
};

export const filenameFromUrl = (url: string): string => {
  try {
    const [clean = ""] = url.split("?");
    return decodeURIComponent(clean.split("/").pop() || "ملف");
  } catch {
    return "ملف";
  }
};
