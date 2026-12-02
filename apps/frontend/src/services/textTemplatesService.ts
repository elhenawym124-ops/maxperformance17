import { apiClient } from "./apiClient";

export interface PostTemplate {
  id: string;
  title: string;
  content: string;
  imageUrls: string[];
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostTemplateInput {
  title: string;
  content: string;
  imageUrls?: string[];
}

interface ListResponse {
  success: boolean;
  texts: PostTemplate[];
}

const BASE = "/user/text-gallery";

export const listTemplates = async (): Promise<PostTemplate[]> => {
  const res = await apiClient.get<ListResponse>(BASE);
  return res.data.texts || [];
};

export const createTemplate = async (
  input: PostTemplateInput,
): Promise<PostTemplate> => {
  const res = await apiClient.post<{ success: boolean; text: PostTemplate }>(
    BASE,
    input,
  );
  return res.data.text;
};

export const updateTemplate = async (
  id: string,
  input: PostTemplateInput,
): Promise<PostTemplate> => {
  const res = await apiClient.put<{ success: boolean; text: PostTemplate }>(
    `${BASE}/${id}`,
    input,
  );
  return res.data.text;
};

export const deleteTemplate = async (id: string): Promise<void> => {
  await apiClient.delete(`${BASE}/${id}`);
};

export const toggleTemplatePin = async (
  id: string,
): Promise<PostTemplate> => {
  const res = await apiClient.patch<{ success: boolean; text: PostTemplate }>(
    `${BASE}/${id}/pin`,
  );
  return res.data.text;
};
