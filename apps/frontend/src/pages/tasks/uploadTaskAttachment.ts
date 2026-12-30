import { companyHeaders } from "../../services/companyApi";
import { buildApiUrl } from "../../utils/urlHelper";
import { tokenManager } from "../../utils/tokenManager";

/** Saves the file, then links it to the task. Throws with a message to show when either step fails. */
export async function uploadTaskAttachment(
  taskId: string,
  file: File,
  companyId?: string | null,
): Promise<{ id: string; filePath: string }> {
  const headers = { Authorization: `Bearer ${tokenManager.getAccessToken()}`, ...companyHeaders(companyId) };
  const formData = new FormData();
  formData.append("file", file);

  const uploadResponse = await fetch(buildApiUrl("upload"), {
    method: "POST",
    headers,
    body: formData,
  });
  const uploaded = await uploadResponse.json().catch(() => null);
  if (!uploaded?.success) {
    throw new Error(`تعذر رفع الملف «${file.name}»`);
  }

  const response = await fetch(buildApiUrl(`tasks/${taskId}/attachments`), {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: uploaded.fileName,
      originalName: file.name,
      fileSize: file.size,
      fileType: file.type,
      filePath: uploaded.filePath,
    }),
  });
  const data = await response.json().catch(() => null);
  if (!data?.success) {
    throw new Error(data?.error || `تعذر ربط الملف «${file.name}» بالمهمة`);
  }
  return data.data;
}
