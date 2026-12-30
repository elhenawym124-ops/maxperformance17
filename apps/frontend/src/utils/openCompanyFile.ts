import { toast } from "sonner";
import type { CompanyApi } from "../services/companyApi";

/**
 * Opens a file of our API in a new window as the given company. A plain link cannot name the
 * company: the server reads it from a header only.
 */
export const openCompanyFile = async (api: CompanyApi, path: string, features?: string) => {
  const opened = window.open("", "_blank", features);
  try {
    const { data } = await api.get<Blob>(path.replace(/^\/api\/v1/, ""), { responseType: "blob" });
    const url = URL.createObjectURL(data);
    if (opened) opened.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    opened?.close();
    toast.error("تعذر فتح البوليصة");
  }
};
