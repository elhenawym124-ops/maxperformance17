import { strFromU8, unzipSync } from "fflate";

const IMAGE_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export const MAX_ZIP_IMAGES = 10;
export const MAX_GALLERY_IMAGES = 6;

export const normalizePackageSlug = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);

export const getImageMimeType = (filename: string): string | null => {
  const lower = filename.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot === -1) return null;
  return IMAGE_EXTENSIONS[lower.slice(dot)] || null;
};

export const replaceAssetPathsInJson = (
  value: unknown,
  urlMap: Map<string, string>,
): unknown => {
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/^\.\//, "").replace(/^\/+/, "");
    return urlMap.get(cleaned) || urlMap.get(value.trim()) || value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceAssetPathsInJson(item, urlMap));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = replaceAssetPathsInJson(v, urlMap);
    }
    return out;
  }
  return value;
};

export const replaceAssetPathsInText = (
  text: string,
  urlMap: Map<string, string>,
): string => {
  if (!text || urlMap.size === 0) return text;
  let result = text;
  const sortedKeys = Array.from(urlMap.keys()).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    const url = urlMap.get(key);
    if (!url || !key) continue;
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(
      new RegExp(`(["'(])(?:\\./|/)?${escaped}(["')])`, "g"),
      `$1${url}$2`,
    );
  }
  return result;
};

const stripSingleRootFolder = (
  entries: Array<[string, Uint8Array]>,
): Array<[string, Uint8Array]> => {
  const firstSegments = new Set(
    entries.map(([name]) => (name.includes("/") ? name.split("/")[0] : "")),
  );
  if (firstSegments.size === 1) {
    const [onlyRoot] = Array.from(firstSegments);
    if (onlyRoot && entries.every(([name]) => name.startsWith(`${onlyRoot}/`))) {
      return entries.map(([name, data]) => [name.slice(onlyRoot.length + 1), data]);
    }
  }
  return entries;
};

const isSupportedZipExtension = (lowerName: string): boolean =>
  lowerName.endsWith(".json") ||
  lowerName.endsWith(".css") ||
  lowerName.endsWith(".html") ||
  Boolean(getImageMimeType(lowerName));

export interface ParsedThemePackageResult {
  json: Record<string, unknown>;
  customCssText: string;
  detectedCover: string;
  uploadedGallery: string[];
  uploadedCount: number;
  truncatedImagesCount: number;
  blocksImportedCount: number;
  nonImageSkipped: number;
}

const readFileBytes = async (file: File): Promise<Uint8Array> => {
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error || new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
};

export async function parseThemePackageFile(
  file: File,
  uploadImage: (imgFile: File) => Promise<{ url: string }>,
  onUploadingChange?: (uploading: boolean) => void,
): Promise<ParsedThemePackageResult> {
  if (!file.name.toLowerCase().endsWith(".zip")) {
    const text =
      typeof file.text === "function"
        ? await file.text()
        : strFromU8(await readFileBytes(file));
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return {
      json: parsed,
      customCssText: typeof parsed["customCss"] === "string" ? parsed["customCss"] : "",
      detectedCover: "",
      uploadedGallery: [],
      uploadedCount: 0,
      truncatedImagesCount: 0,
      blocksImportedCount: 0,
      nonImageSkipped: 0,
    };
  }

  const rawEntries = unzipSync(await readFileBytes(file));
  const filteredEntries = Object.entries(rawEntries).filter(
    ([name]) => !name.endsWith("/") && !name.startsWith("__MACOSX/"),
  );
  const fileEntries = stripSingleRootFolder(filteredEntries);

  const jsonCandidates = fileEntries
    .filter(
      ([name]) =>
        name.toLowerCase().endsWith(".json") &&
        !name.toLowerCase().startsWith("blocks/"),
    )
    .map(([name, data]) => ({ name, text: strFromU8(data) }));

  const themeEntry =
    jsonCandidates.find(({ name }) => name.toLowerCase() === "theme.json") ||
    jsonCandidates.find(({ text }) => text.includes('"pages"') && text.includes('"id"')) ||
    jsonCandidates[0];
  if (!themeEntry) {
    throw new Error("ملف ZIP لا يحتوي على theme.json");
  }

  let parsedJson = JSON.parse(themeEntry.text) as Record<string, unknown>;

  // 1. Auto-import theme.css (or non-block CSS) into customCss
  const cssEntries = fileEntries
    .filter(
      ([name]) =>
        name.toLowerCase().endsWith(".css") &&
        !name.toLowerCase().startsWith("blocks/"),
    )
    .sort(([a], [b]) => {
      if (a.toLowerCase() === "theme.css") return -1;
      if (b.toLowerCase() === "theme.css") return 1;
      return a.localeCompare(b);
    });

  const existingCss =
    typeof parsedJson["customCss"] === "string" ? parsedJson["customCss"].trim() : "";
  const extraCss = cssEntries
    .map(([, data]) => strFromU8(data).trim())
    .filter(Boolean)
    .join("\n");
  let mergedCustomCss = [existingCss, extraCss].filter(Boolean).join("\n");

  // 2. Auto-import blocks/<blockId>.html + .css + .json into customBlocks
  const blockFiles = new Map<
    string,
    { html?: string; css?: string; meta?: Record<string, unknown> }
  >();
  for (const [entryName, data] of fileEntries) {
    const match = entryName.match(/^blocks\/([^/]+)\.(html|css|json)$/i);
    if (!match) continue;
    const rawId = normalizePackageSlug(match[1]);
    if (!rawId) continue;
    const ext = match[2].toLowerCase();
    const record = blockFiles.get(rawId) || {};
    const text = strFromU8(data);
    if (ext === "html") record.html = text;
    else if (ext === "css") record.css = text;
    else if (ext === "json") {
      try {
        const parsedMeta = JSON.parse(text);
        if (parsedMeta && typeof parsedMeta === "object" && !Array.isArray(parsedMeta)) {
          record.meta = parsedMeta as Record<string, unknown>;
        }
      } catch {
        // Ignore malformed block meta JSON and let validator report missing fields if needed
      }
    }
    blockFiles.set(rawId, record);
  }

  let blocksImportedCount = 0;
  if (blockFiles.size > 0) {
    const existingBlocks = Array.isArray(parsedJson["customBlocks"])
      ? [...(parsedJson["customBlocks"] as Array<Record<string, unknown>>)]
      : [];
    const blockIndex = new Map<string, number>();
    existingBlocks.forEach((b, idx) => {
      if (b && typeof b["id"] === "string") {
        blockIndex.set(b["id"], idx);
      }
    });

    for (const [blockId, files] of blockFiles.entries()) {
      if (!files.html) continue;
      const assembled: Record<string, unknown> = {
        ...(files.meta || {}),
        id: blockId,
        label:
          (typeof files.meta?.["label"] === "string" && files.meta["label"].trim()) ||
          blockId,
        template: files.html,
        ...(files.css?.trim() ? { css: files.css.trim() } : {}),
      };
      if (blockIndex.has(blockId)) {
        existingBlocks[blockIndex.get(blockId)!] = {
          ...existingBlocks[blockIndex.get(blockId)!],
          ...assembled,
        };
      } else {
        existingBlocks.push(assembled);
      }
      blocksImportedCount += 1;
    }
    if (existingBlocks.length > 0) {
      parsedJson["customBlocks"] = existingBlocks;
    }
  }

  // 3. Upload images and rewrite paths in JSON, customCss, and customBlocks
  const imageEntries = fileEntries.filter(([name]) => Boolean(getImageMimeType(name)));
  const nonImageSkipped = fileEntries.filter(
    ([name]) => !isSupportedZipExtension(name.toLowerCase()),
  ).length;

  const uploadedMap = new Map<string, string>();
  const uploadedGallery: string[] = [];
  let detectedCover = "";
  const truncatedImagesCount = Math.max(0, imageEntries.length - MAX_ZIP_IMAGES);

  if (imageEntries.length > 0) {
    onUploadingChange?.(true);
    try {
      for (const [entryPath, bytes] of imageEntries.slice(0, MAX_ZIP_IMAGES)) {
        const mime = getImageMimeType(entryPath) || "image/png";
        const baseName = entryPath.split("/").pop() || "asset.png";
        const copiedBytes = new Uint8Array(bytes.byteLength);
        copiedBytes.set(bytes);
        const imageFile = new File([copiedBytes], baseName, { type: mime });
        const uploaded = await uploadImage(imageFile);
        const cleanPath = entryPath.replace(/^\.\//, "").replace(/^\/+/, "");
        uploadedMap.set(entryPath, uploaded.url);
        uploadedMap.set(cleanPath, uploaded.url);
        uploadedMap.set(baseName, uploaded.url);

        if (!detectedCover && /cover|preview|hero|thumb/i.test(baseName)) {
          detectedCover = uploaded.url;
        } else if (uploadedGallery.length < MAX_GALLERY_IMAGES) {
          uploadedGallery.push(uploaded.url);
        }
      }
      parsedJson = replaceAssetPathsInJson(parsedJson, uploadedMap) as Record<string, unknown>;
      if (mergedCustomCss) {
        mergedCustomCss = replaceAssetPathsInText(mergedCustomCss, uploadedMap);
      }
      if (Array.isArray(parsedJson["customBlocks"])) {
        parsedJson["customBlocks"] = (
          parsedJson["customBlocks"] as Array<Record<string, unknown>>
        ).map((block) => ({
          ...block,
          ...(typeof block["template"] === "string"
            ? { template: replaceAssetPathsInText(block["template"], uploadedMap) }
            : {}),
          ...(typeof block["css"] === "string"
            ? { css: replaceAssetPathsInText(block["css"], uploadedMap) }
            : {}),
        }));
      }
    } finally {
      onUploadingChange?.(false);
    }
  }

  if (mergedCustomCss) {
    parsedJson["customCss"] = mergedCustomCss;
  }

  return {
    json: parsedJson,
    customCssText: mergedCustomCss,
    detectedCover,
    uploadedGallery,
    uploadedCount: uploadedMap.size > 0 ? imageEntries.slice(0, MAX_ZIP_IMAGES).length : 0,
    truncatedImagesCount,
    blocksImportedCount,
    nonImageSkipped,
  };
}
