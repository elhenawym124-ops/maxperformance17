import { apiClient } from "./apiClient";

export type MediaKind = "image" | "video" | "other";

export interface MediaAsset {
  id: string;
  url: string;
  filename: string;
  fileType: string;
  kind: MediaKind;
  fileSize: number;
  uploadedAt: string;
}

interface GalleryResponse {
  success: boolean;
  images: MediaAsset[];
}

const BASE = "/user/image-gallery";

export const listMedia = async (
  mediaType: "all" | "image" | "video" = "all",
): Promise<MediaAsset[]> => {
  const res = await apiClient.get<GalleryResponse>(BASE, {
    params: { mediaType },
  });
  return res.data.images || [];
};

export const uploadMedia = async (file: File): Promise<MediaAsset> => {
  const formData = new FormData();
  formData.append("image", file);
  const res = await apiClient.post<{ success: boolean; image: MediaAsset }>(
    `${BASE}/upload`,
    formData,
    { headers: { "Content-Type": "multipart/form-data" } },
  );
  return res.data.image;
};

export const deleteMedia = async (id: string): Promise<void> => {
  await apiClient.delete(`${BASE}/${id}`);
};
