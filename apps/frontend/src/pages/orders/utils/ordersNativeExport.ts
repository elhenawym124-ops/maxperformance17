import { companyApi, type CompanyApi } from "../../../services/companyApi";
import { buildOrdersExcelBase64, type OrdersExportHelpers } from "./ordersExport";
import type { Order } from "./orderTransformer.types";

interface OrdersExportPackageResponse {
  success?: boolean;
  data?: { path?: string };
  message?: string;
}

interface NativeDownloadHost {
  Capacitor?: {
    Plugins?: {
      MaxPTelephony?: {
        openExternalUrl?: (options: { url: string }) => Promise<unknown> | unknown;
      };
    };
  };
}

export const uploadOrdersExportForNativeDownload = async (
  orders: Order[],
  helpers: OrdersExportHelpers,
  api: CompanyApi = companyApi(),
): Promise<string> => {
  const contentBase64 = buildOrdersExcelBase64(orders, helpers);
  if (!contentBase64) {
    throw new Error("No orders to export");
  }

  const response = await api.post<OrdersExportPackageResponse>(
    "/orders-export/package",
    { contentBase64 },
  );
  const downloadPath = response.data?.data?.path;
  if (!downloadPath) {
    throw new Error(response.data?.message || "Export package URL missing");
  }

  return new URL(downloadPath, window.location.origin).toString();
};

export const openNativeDownload = (url: string): void => {
  const win = window as unknown as NativeDownloadHost;
  const openExternalUrl = win.Capacitor?.Plugins?.MaxPTelephony?.openExternalUrl;

  if (typeof openExternalUrl === "function") {
    try {
      void Promise.resolve(openExternalUrl({ url })).catch(() => {
        window.location.assign(url);
      });
      return;
    } catch {
      // Fall through to the WebView download handler.
    }
  }

  window.location.assign(url);
};
