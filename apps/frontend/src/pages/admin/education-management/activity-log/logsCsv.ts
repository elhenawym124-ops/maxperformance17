import { getEducationLogsExportUrl } from "../api";

export interface LogsExportParams {
  search: string;
  selectedEntity: string;
  selectedAction: string;
  selectedSeverity: string;
  startDate: string;
  endDate: string;
}

export const exportLogsCsv = ({
  search,
  selectedEntity,
  selectedAction,
  selectedSeverity,
  startDate,
  endDate,
}: LogsExportParams) => {
  const exportUrl = getEducationLogsExportUrl({
    search: search.trim(),
    targetType: selectedEntity !== "ALL" ? selectedEntity : "",
    action: selectedAction !== "ALL" ? selectedAction : "",
    severity: selectedSeverity !== "ALL" ? selectedSeverity : "",
    startDate,
    endDate,
  });
  window.open(exportUrl, "_blank");
};
