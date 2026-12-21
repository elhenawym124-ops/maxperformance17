import { useState } from "react";
import { toast } from "sonner";
import { returnService, ReturnRequest } from "../../../services/returnService";
import type { ReturnListQuery } from "./useReturnListFilters";
import {
  buildReturnExportRows,
  downloadReturnsWorkbook,
} from "../components/returnListExport";

const PAGE_SIZE = 100; // API cap
const MAX_PAGES = 200;

interface UseReturnExcelExportArgs {
  /** Current tab + filter params (no page/limit). */
  params: ReturnListQuery;
  responsiblePartyLabel: (role?: string | null) => string;
  t: (key: "returns.k_list_export_failed") => string;
}

export const useReturnExcelExport = ({
  params,
  responsiblePartyLabel,
  t,
}: UseReturnExcelExportArgs) => {
  const [exporting, setExporting] = useState(false);

  const exportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const all: ReturnRequest[] = [];
      let page = 1;
      let totalPages = 1;
      do {
        const res = await returnService.getRequests({ ...params, page, limit: PAGE_SIZE });
        all.push(...res.data.data);
        totalPages = res.data.totalPages || 1;
        page += 1;
      } while (page <= totalPages && page <= MAX_PAGES);
      await downloadReturnsWorkbook(buildReturnExportRows(all, responsiblePartyLabel));
    } catch {
      toast.error(t("returns.k_list_export_failed"));
    } finally {
      setExporting(false);
    }
  };

  return { exporting, exportExcel };
};
