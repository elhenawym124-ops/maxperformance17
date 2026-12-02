import { apiClient } from "./apiClient";

export interface SocialSignature {
  id: string;
  text: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ListResponse {
  success: boolean;
  data: SocialSignature[];
}

const BASE = "/social-signatures";

export const listSignatures = async (): Promise<SocialSignature[]> => {
  const res = await apiClient.get<ListResponse>(BASE);
  return res.data.data || [];
};

export const createSignature = async (
  input: { text: string; isDefault?: boolean },
): Promise<SocialSignature> => {
  const res = await apiClient.post<{ success: boolean; data: SocialSignature }>(
    BASE,
    input,
  );
  return res.data.data;
};

export const updateSignature = async (
  id: string,
  input: { text?: string; isDefault?: boolean },
): Promise<SocialSignature> => {
  const res = await apiClient.put<{ success: boolean; data: SocialSignature }>(
    `${BASE}/${id}`,
    input,
  );
  return res.data.data;
};

export const deleteSignature = async (id: string): Promise<void> => {
  await apiClient.delete(`${BASE}/${id}`);
};
