import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ScanResultView, { verdictKey } from "./ScanResultView";
import { cameraSupported, useCameraScan } from "./useCameraScan";
import { useHandoverScan, type ScanEntry } from "./useHandoverScan";

interface Props {
  open: boolean;
  onClose: () => void;
}

const ScanBody: React.FC<{ scan: ReturnType<typeof useHandoverScan> }> = ({ scan }) => {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const camera = useCameraScan(scan.submit);
  const lastId = scan.last?.id;

  useEffect(() => {
    inputRef.current?.focus();
  }, [lastId]);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, []);

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    scan.submit(value);
    setValue("");
    inputRef.current?.focus();
  };

  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          inputMode="text"
          dir="ltr"
          aria-label={String(t("preparation.batches.codeLabel"))}
          className="h-12 min-w-0 flex-1 rounded-lg border border-border/70 bg-background px-3 font-mono text-lg tabular-nums text-foreground"
        />
        {cameraSupported() ? (
          <button
            type="button"
            onClick={() => (camera.active ? camera.stop() : void camera.start())}
            aria-pressed={camera.active}
            className="inline-flex h-12 items-center rounded-lg border border-border/70 px-3 text-sm font-medium text-foreground transition active:scale-[0.97]"
          >
            {t(camera.active ? "preparation.batches.cameraOff" : "preparation.batches.camera")}
          </button>
        ) : null}
      </form>
      {camera.active ? (
        <video ref={camera.videoRef} muted playsInline className="max-h-48 w-full rounded-lg" />
      ) : (
        <video ref={camera.videoRef} muted playsInline className="hidden" />
      )}
      <ScanResultView entry={scan.last} />
      {scan.handedToday !== null ? (
        <div className="text-sm font-semibold text-foreground">
          {t("preparation.batches.handedToday")}{" "}
          <span className="font-mono tabular-nums">{scan.handedToday}</span>
        </div>
      ) : null}
      {scan.recent.length > 0 ? (
        <ul className="divide-y divide-border/70 border-t border-border/70 text-sm">
          {scan.recent.map((entry: ScanEntry) => (
            <li key={entry.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="font-mono tabular-nums text-foreground">
                <bdi dir="ltr">{entry.result?.order?.orderNumber ?? entry.code}</bdi>
              </span>
              <span className="text-muted-foreground">{t(verdictKey(entry))}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

export const HandoverScanDialog: React.FC<Props> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const scan = useHandoverScan();

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent
        closeLabel={String(t("preparation.batches.close"))}
        className="max-h-[90vh] max-w-full overflow-y-auto rounded-xl bg-card backdrop-blur-none sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t("preparation.batches.scan")}</DialogTitle>
        </DialogHeader>
        {open ? <ScanBody scan={scan} /> : null}
      </DialogContent>
    </Dialog>
  );
};

export default HandoverScanDialog;
