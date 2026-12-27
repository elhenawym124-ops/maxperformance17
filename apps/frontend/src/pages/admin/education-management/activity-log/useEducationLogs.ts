import { useState, useEffect, useMemo, useCallback, type Dispatch, type SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import type { EducationLogItem, EducationLogStats } from "../types";
import { fetchEducationLogsApi, fetchEducationLogsStatsApi } from "../api";
import {
  getSeverityConfig,
  getEntityConfig,
  type DatePreset,
  type EntityConfigMap,
  type SeverityConfigMap,
} from "./helpers";
import { exportLogsCsv } from "./logsCsv";

export interface UseEducationLogsResult {
  isEn: boolean;
  SEVERITY_CONFIG: SeverityConfigMap;
  ENTITY_CONFIG: EntityConfigMap;
  logs: EducationLogItem[];
  stats: EducationLogStats | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  limit: number;
  setLimit: Dispatch<SetStateAction<number>>;
  totalPages: number;
  totalCount: number;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  selectedEntity: string;
  setSelectedEntity: Dispatch<SetStateAction<string>>;
  selectedAction: string;
  selectedSeverity: string;
  setSelectedSeverity: Dispatch<SetStateAction<string>>;
  datePreset: DatePreset;
  setDatePreset: Dispatch<SetStateAction<DatePreset>>;
  viewMode: "timeline" | "table";
  setViewMode: Dispatch<SetStateAction<"timeline" | "table">>;
  selectedLog: EducationLogItem | null;
  setSelectedLog: Dispatch<SetStateAction<EducationLogItem | null>>;
  copiedKey: string | null;
  handleCopy: (text: string, key: string) => void;
  handleExport: () => void;
  loadStats: () => Promise<void>;
  loadLogs: (isManualRefresh?: boolean) => Promise<void>;
}

export const useEducationLogs = (): UseEducationLogsResult => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const SEVERITY_CONFIG = useMemo(() => getSeverityConfig(isEn), [isEn]);
  const ENTITY_CONFIG = useMemo(() => getEntityConfig(isEn), [isEn]);

  const [logs, setLogs] = useState<EducationLogItem[]>([]);
  const [stats, setStats] = useState<EducationLogStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Filters
  const [search, setSearch] = useState("");
  const [selectedEntity, setSelectedEntity] = useState<string>("ALL");
  const [selectedAction, setSelectedAction] = useState<string>("ALL");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("ALL");
  const [datePreset, setDatePreset] = useState<"ALL" | "TODAY" | "WEEK" | "MONTH">("ALL");

  // UI view mode
  const [viewMode, setViewMode] = useState<"timeline" | "table">("timeline");
  const [selectedLog, setSelectedLog] = useState<EducationLogItem | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Calculate dates based on preset
  const { startDate, endDate } = useMemo(() => {
    if (datePreset === "ALL") return { startDate: "", endDate: "" };
    const end = new Date();
    const start = new Date();
    if (datePreset === "TODAY") {
      start.setHours(0, 0, 0, 0);
    } else if (datePreset === "WEEK") {
      start.setDate(start.getDate() - 7);
    } else if (datePreset === "MONTH") {
      start.setDate(start.getDate() - 30);
    }
    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
  }, [datePreset]);

  // Load stats
  const loadStats = useCallback(async () => {
    try {
      const statsData = await fetchEducationLogsStatsApi();
      setStats(statsData);
    } catch (err: any) {
      console.error("[EducationLogsTab] Failed to load stats:", err.message);
    }
  }, []);

  // Load logs
  const loadLogs = useCallback(
    async (isManualRefresh = false) => {
      try {
        if (isManualRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        const params: Record<string, any> = {
          page,
          limit,
          search: search.trim(),
          targetType: selectedEntity !== "ALL" ? selectedEntity : "",
          action: selectedAction !== "ALL" ? selectedAction : "",
          severity: selectedSeverity !== "ALL" ? selectedSeverity : "",
          startDate,
          endDate,
        };

        const result = await fetchEducationLogsApi(params);
        setLogs(result.logs || []);
        setTotalPages(result.pagination?.totalPages || 1);
        setTotalCount(result.pagination?.total || 0);
      } catch (err: any) {
        setError(err.message || (isEn ? "Error loading logs" : "حدث خطأ أثناء تحميل السجلات"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [page, limit, search, selectedEntity, selectedAction, selectedSeverity, startDate, endDate, isEn]
  );

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  // Close the details modal on Escape
  useEffect(() => {
    if (!selectedLog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedLog(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedLog]);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleExport = () => {
    exportLogsCsv({
      search,
      selectedEntity,
      selectedAction,
      selectedSeverity,
      startDate,
      endDate,
    });
  };

  return {
    isEn,
    SEVERITY_CONFIG,
    ENTITY_CONFIG,
    logs,
    stats,
    loading,
    refreshing,
    error,
    page,
    setPage,
    limit,
    setLimit,
    totalPages,
    totalCount,
    search,
    setSearch,
    selectedEntity,
    setSelectedEntity,
    selectedAction,
    selectedSeverity,
    setSelectedSeverity,
    datePreset,
    setDatePreset,
    viewMode,
    setViewMode,
    selectedLog,
    setSelectedLog,
    copiedKey,
    handleCopy,
    handleExport,
    loadStats,
    loadLogs,
  };
};
