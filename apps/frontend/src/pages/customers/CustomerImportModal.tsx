import React, { useState, useRef } from "react";
import { createPortal } from "react-dom";
import {
  XMarkIcon,
  ArrowUpTrayIcon,
  ArrowDownTrayIcon,
  DocumentArrowUpIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../services/apiClient";
import { readSheetRows } from "../../utils/contactSheet";
import { rowsToCustomers, type ParsedCustomer } from "./customerSheet";

interface CustomerImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const CustomerImportModal: React.FC<CustomerImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [__cb] = useState("v2");
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [activeTab, setActiveTab] = useState<"file" | "paste">("file");
  const [pastedText, setPastedText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<ParsedCustomer[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [tag, setTag] = useState("");
  const [result, setResult] = useState<{ count: number; skipped: number; invalid: number } | null>(null);

  const parse = async (source: File | string) => {
    setError("");
    setResult(null);
    try {
      const customers = rowsToCustomers(await readSheetRows(source));
      setParsedData(customers);
      if (customers.length === 0) setError(t("customers.import.noValidData") as string);
    } catch {
      setParsedData([]);
      setError(t("customers.import.readError") as string);
    }
  };

  const pickFile = (selectedFile?: File) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    void parse(selectedFile);
  };

  const handleImport = async () => {
    if (parsedData.length === 0) return;

    setIsLoading(true);
    setError("");

    try {
      const response: any = await apiClient.post("/customers/import", {
        customers: parsedData,
        tag: tag.trim() || undefined,
      });
      setResult({
        count: response.data?.importedCount ?? 0,
        skipped: response.data?.skippedDuplicates ?? 0,
        invalid: response.data?.invalidPhones ?? 0,
      });
    } catch (err: any) {
      setError(err.response?.data?.message || (t("customers.deleteError") as string));
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    // The page reloads after the result was read: it replaces itself while an empty list loads.
    if (result) onSuccess();
    setFile(null);
    setParsedData([]);
    setError("");
    setResult(null);
    setPastedText("");
    setTag("");
    setActiveTab("file");
    onClose();
  };

  const downloadTemplate = () => {
    const headers = "\u0627\u0644\u0627\u0633\u0645,\u0627\u0644\u0628\u0631\u064a\u062f \u0627\u0644\u0625\u0644\u0643\u062a\u0631\u0648\u0646\u064a,\u0627\u0644\u0647\u0627\u062a\u0641,\u0627\u0644\u0639\u0646\u0648\u0627\u0646,\u0627\u0644\u0645\u062f\u064a\u0646\u0629,\u0627\u0644\u0628\u0644\u062f,\u0627\u0644\u062d\u0627\u0644\u0629\n";
    const example = "\u0645\u062d\u0645\u062f \u0623\u062d\u0645\u062f,mohamed@example.com,01012345678,\u0634\u0627\u0631\u0639 \u0627\u0644\u062a\u062d\u0631\u064a\u0631,\u0627\u0644\u0642\u0627\u0647\u0631\u0629,\u0645\u0635\u0631,LEAD\n";
    const blob = new Blob(["\uFEFF" + headers + example], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "maxp_customers_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return createPortal(
    <div 
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={handleClose}
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="relative bg-card rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col z-10"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b dark:border-border">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <ArrowUpTrayIcon className="h-5 w-5" />
            {t("customers.import.title")}
          </h2>
          <button
            onClick={handleClose}
            className="text-muted-foreground hover:text-muted-foreground"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 overflow-y-auto max-h-[60vh]">
          
          {/* Tab Selector */}
          {!result && (
            <div className="flex border-b border-border dark:border-border mb-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("file");
                  setParsedData([]);
                  setError("");
                }}
                className={`py-2 px-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === "file"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground"
                }`}
              >
                {t("customers.import.tabFile")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("paste");
                  setParsedData([]);
                  setError("");
                }}
                className={`py-2 px-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === "paste"
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground"
                }`}
              >
                {t("customers.import.tabPaste")}
              </button>
            </div>
          )}

          {/* Upload File Area */}
          {activeTab === "file" && !result && (
            <>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  pickFile(e.dataTransfer.files[0]);
                }}
                className="border-2 border-dashed border-border rounded-lg p-8 text-center cursor-pointer hover:border-primary transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={(e) => {
                    pickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
                <DocumentArrowUpIcon className="h-12 w-12 mx-auto text-muted-foreground" />
                <p className="mt-2 text-sm text-muted-foreground">
                  {file ? file.name : (t("customers.import.clickOrDrag") as string)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("customers.import.requiredColumns") as string}
                </p>
              </div>

              {/* Download Template */}
              <button
                onClick={downloadTemplate}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-primary bg-primary/10 dark:bg-primary/20 border border-primary dark:border-primary rounded-lg hover:bg-primary/20 dark:hover:bg-primary/25 transition-colors"
              >
                <ArrowDownTrayIcon className="h-4 w-4" />
                {t("customers.import.downloadTemplate")}
              </button>
            </>
          )}

          {/* Paste Direct Data Area */}
          {activeTab === "paste" && !result && (
            <div className="space-y-3">
              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={t("customers.import.pastePlaceholder") as string}
                rows={6}
                className="w-full p-3 border border-border rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-primary focus:border-primary text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => void parse(pastedText)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors"
              >
                {t("customers.import.parseButton")}
              </button>
            </div>
          )}

          {parsedData.length > 0 && !result && (
            <input
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              maxLength={50}
              placeholder={t("customers.import.tagPlaceholder") as string}
              aria-label={t("customers.import.tagPlaceholder") as string}
              className="w-full px-3 py-2 border border-border rounded-lg bg-card text-foreground placeholder-muted-foreground focus:ring-primary focus:border-primary text-sm"
            />
          )}

          {/* Preview */}
          {parsedData.length > 0 && !result && (
            <div className="bg-muted dark:bg-muted rounded-lg p-4">
              <p className="text-sm font-medium text-foreground mb-2">
                {t("customers.import.foundCount", { count: parsedData.length })}
              </p>
              <div className="max-h-40 overflow-y-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground">
                      <th className="text-right py-1 px-2">الاسم</th>
                      <th className="text-right py-1 px-2">{t("common.phone")}</th>
                      <th className="text-right py-1 px-2">{t("common.email")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedData.slice(0, 5).map((c, i) => (
                      <tr key={i} className="text-foreground dark:text-muted-foreground">
                        <td className="py-1 px-2">
                          {c.firstName} {c.lastName}
                        </td>
                        <td className="py-1 px-2">{c.phone || "-"}</td>
                        <td className="py-1 px-2">{c.email || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {parsedData.length > 5 && (
                  <p className="text-xs text-muted-foreground mt-2">
                    ... {t("common.and")} {parsedData.length - 5} {t("common.otherItems")}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Success Result */}
          {result && (
            <div className="text-center py-8">
              <CheckCircleIcon className="h-16 w-16 mx-auto text-success" />
              <p className="mt-4 text-lg font-medium text-foreground">
                {t("customers.import.success", { count: result.count })}
              </p>
              {result.skipped > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("customers.import.skipped", { count: result.skipped })}
                </p>
              )}
              {result.invalid > 0 && (
                <p className="mt-1 text-sm text-destructive">
                  {t("customers.import.invalid", { count: result.invalid })}
                </p>
              )}
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 bg-destructive/10 dark:bg-destructive/20 text-destructive dark:text-destructive rounded-lg">
              <ExclamationTriangleIcon className="h-5 w-5" />
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 p-4 border-t dark:border-border">
          <button
            onClick={handleClose}
            className="px-4 py-2 text-sm font-medium text-foreground bg-card border border-border rounded-md hover:bg-muted dark:hover:bg-muted"
          >
            {result ? t("common.close") : t("common.cancel")}
          </button>
          {!result && (
            <button
              onClick={handleImport}
              disabled={parsedData.length === 0 || isLoading}
              className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-primary border border-transparent rounded-md hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <svg
                    className="animate-spin -ms-1 me-2 h-4 w-4 text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  {t("customers.import.importing")}
                </>
              ) : (
                <>
                  <ArrowUpTrayIcon className="h-4 w-4 ms-2" />
                  {t("customers.import.importButton", { count: parsedData.length }) as string}
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CustomerImportModal;
