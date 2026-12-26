import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, ScanLine, X as XMarkIcon } from "lucide-react";
import type { DentalTechnician } from "../../shared";
import {
  kioskScanCase,
  MODAL_CONTENT_CLS,
  MODAL_INPUT_CLS,
  ROLE_CONFIG,
} from "../../shared";

export interface DentalCaseKioskScannerModalProps {
  technicians: DentalTechnician[];
  onClose: () => void;
  onScanned: () => void;
}

export function DentalCaseKioskScannerModal({
  technicians,
  onClose,
  onScanned,
}: DentalCaseKioskScannerModalProps) {
  const [barcode, setBarcode] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [scanning, setScanning] = useState(false);
  const safeTechnicians = Array.isArray(technicians) ? technicians : Array.isArray((technicians as any)?.items) ? (technicians as any).items : [];
  const [lastScanned, setLastScanned] = useState<{
    caseNumber?: string;
    patientName?: string;
    doctorName?: string;
    newStatus: string;
    completedStage?: string;
    technicianName?: string;
  } | null>(null);
  const [scanHistory, setScanHistory] = useState<
    Array<{
      code: string;
      time: string;
      newStatus: string;
      caseNumber?: string;
      success: boolean;
      error?: string;
    }>
  >([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleScan = async (e: FormEvent) => {
    e.preventDefault();
    const code = barcode.trim();
    if (!code || scanning) return;

    setScanning(true);
    try {
      const res = await kioskScanCase({
        barcode: code,
        technicianId: technicianId || undefined,
      });
      toast.success(`تم مسح الحالة ${res.case?.caseNumber || code} وترقيتها بنجاح`);
      setLastScanned({
        caseNumber: res.case?.caseNumber,
        patientName: res.case?.patientName,
        doctorName: res.case?.doctorName || undefined,
        newStatus: res.newStatus,
        completedStage: res.completedStage,
        technicianName: res.technicianName,
      });
      setScanHistory((prev) => [
        {
          code,
          time: new Date().toLocaleTimeString("ar-EG"),
          newStatus: res.newStatus,
          caseNumber: res.case?.caseNumber,
          success: true,
        },
        ...prev.slice(0, 19),
      ]);
      setBarcode("");
      onScanned();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "رمز غير موجود";
      toast.error(msg);
      setScanHistory((prev) => [
        {
          code,
          time: new Date().toLocaleTimeString("ar-EG"),
          newStatus: "فشل",
          success: false,
          error: msg,
        },
        ...prev.slice(0, 19),
      ]);
    } finally {
      setScanning(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={() => !scanning && onClose()}
    >
      <div
        className={`${MODAL_CONTENT_CLS} !max-w-2xl max-h-[90vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4 pb-3 border-b dark:border-border">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-primary text-white">
              <ScanLine className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold">محطة المسح السريع بالباركود (Barcode Kiosk)</h3>
              <p className="text-xs text-muted-foreground">
                مرر قارئ الباركود على ملصق الحالة لترقية المرحلة فوراً
              </p>
            </div>
          </div>
          <button
            onClick={() => !scanning && onClose()}
            className="p-1 hover:bg-muted rounded-lg dark:text-muted-foreground"
            aria-label="إغلاق"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-sm font-medium text-foreground">
              الفني المنفذ الحالي:
            </label>
            <select
              className={`${MODAL_INPUT_CLS} !w-auto flex-1 text-sm`}
              value={technicianId}
              onChange={(e) => {
                setTechnicianId(e.target.value);
                setTimeout(() => inputRef.current?.focus(), 50);
              }}
            >
              <option value="">تلقائي (حسب المرحلة الحالية للحالة)</option>
              {safeTechnicians
                .filter((t) => t && (t.isActive ?? (t as any).active))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (
                    {String(ROLE_CONFIG[t.role]?.label || t.role || "").replace(
                      /\s*\/\s*(Master|QC)\s*$/i,
                      ""
                    )}
                    )
                  </option>
                ))}
            </select>
          </div>

          <form onSubmit={handleScan} className="relative">
            <input
              ref={inputRef}
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="امسح الباركود أو اكتب رقم الحالة ثم اضغط Enter..."
              className="w-full text-lg font-mono ps-4 pe-24 py-3 border-2 border-primary rounded-xl focus:ring-4 focus:ring-primary dark:bg-muted dark:border-primary dark:text-muted-foreground placeholder:text-sm placeholder:font-sans"
              autoFocus
              disabled={scanning}
            />
            <button
              type="submit"
              disabled={scanning || !barcode.trim()}
              className="absolute end-2 top-2 bottom-2 px-4 bg-primary hover:bg-primary text-white rounded-lg text-sm font-semibold disabled:opacity-50 flex items-center gap-1.5"
            >
              {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}{" "}
              مسح
            </button>
          </form>

          {lastScanned && (
            <div className="p-4 rounded-xl bg-success/10 border border-success dark:bg-success/15 dark:border-success animate-in fade-in duration-200 tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-success dark:text-success uppercase">
                  آخر حالة ممسوحة بنجاح
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-success text-white">
                  {lastScanned.newStatus}
                </span>
              </div>
              <div className="mt-2 text-sm text-foreground font-semibold flex flex-wrap gap-4">
                <span>
                  رقم: <b className="font-mono">{lastScanned.caseNumber}</b>
                </span>
                <span>
                  المريض: <b>{lastScanned.patientName || "…"}</b>
                </span>
                {lastScanned.doctorName && (
                  <span>
                    الطبيب: <b>{lastScanned.doctorName}</b>
                  </span>
                )}
                {lastScanned.completedStage && (
                  <span>
                    المرحلة المكتملة: <b>{lastScanned.completedStage}</b>
                  </span>
                )}
                {lastScanned.technicianName && (
                  <span>
                    الفني: <b>{lastScanned.technicianName}</b>
                  </span>
                )}
              </div>
            </div>
          )}

          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-2 font-mono">
              سجل المسح في هذه الجلسة ({scanHistory.length})
            </h4>
            {scanHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4 border dark:border-border rounded-lg">
                لم يتم مسح أي حالة بعد في هذه الجلسة
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs tabular-nums">
                {scanHistory.map((sh, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded-lg flex items-center justify-between border ${
                      sh.success
                        ? "bg-muted dark:bg-muted border-border dark:border-border"
                        : "bg-destructive/10 dark:bg-destructive/15 border-destructive dark:border-destructive"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-foreground dark:text-muted-foreground">
                        {sh.caseNumber || sh.code}
                      </span>
                      <span className="text-muted-foreground font-mono">{sh.time}</span>
                      {sh.error && <span className="text-destructive font-medium">({sh.error})</span>}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        sh.success
                          ? "bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary"
                          : "bg-destructive/10 text-destructive"
                      }`}
                    >
                      {sh.newStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-3 border-t dark:border-border">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-muted hover:bg-muted dark:bg-muted dark:hover:bg-muted text-foreground dark:text-muted-foreground rounded-lg text-sm font-medium"
          >
            إغلاق المحطة
          </button>
        </div>
      </div>
    </div>
  );
}

export default DentalCaseKioskScannerModal;
