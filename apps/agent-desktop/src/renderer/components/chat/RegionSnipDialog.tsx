import React, { useEffect, useRef, useState } from "react";
import { Check, Crop, EyeOff, Monitor, RotateCcw } from "lucide-react";
import type { ScreenDisplayInfo } from "@shared/contract";
import { Dialog } from "@/components/shell/Dialog";
import { Button } from "@/components/ui/button";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RegionSnipDialogProps {
  sourceDataUrl: string | null;
  displays?: ScreenDisplayInfo[];
  activeDisplayId?: string | null;
  switchingDisplay?: boolean;
  onSelectDisplay?: (displayId: string) => void;
  onClose: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

/** Interactive region crop + sensitive-area blur/redaction editor before attaching a screenshot to chat. */
export const RegionSnipDialog: React.FC<RegionSnipDialogProps> = ({
  sourceDataUrl,
  displays = [],
  activeDisplayId,
  switchingDisplay = false,
  onSelectDisplay,
  onClose,
  onConfirm,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<"crop" | "blur">("crop");
  const [cropRect, setCropRect] = useState<Rect | null>(null);
  const [blurs, setBlurs] = useState<Rect[]>([]);
  const [dragging, setDragging] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!sourceDataUrl) {
      setLoaded(false);
      setCropRect(null);
      setBlurs([]);
      return;
    }
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
      setCropRect(null);
      setBlurs([]);
    };
    img.src = sourceDataUrl;
  }, [sourceDataUrl]);

  const normalizeRect = (d: { startX: number; startY: number; curX: number; curY: number }): Rect => ({
    x: Math.min(d.startX, d.curX),
    y: Math.min(d.startY, d.curY),
    w: Math.abs(d.curX - d.startX),
    h: Math.abs(d.curY - d.startY),
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !loaded) return;
    const maxW = 860;
    const scale = Math.min(1, maxW / img.naturalWidth);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Draw blurred/redacted sensitive regions
    const activeBlurs = dragging && tool === "blur" ? [...blurs, normalizeRect(dragging)] : blurs;
    for (const r of activeBlurs) {
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }

    // Draw crop selection overlay
    const activeCrop = dragging && tool === "crop" ? normalizeRect(dragging) : cropRect;
    if (activeCrop && activeCrop.w > 4 && activeCrop.h > 4) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      ctx.fillRect(0, 0, canvas.width, activeCrop.y);
      ctx.fillRect(0, activeCrop.y + activeCrop.h, canvas.width, canvas.height - (activeCrop.y + activeCrop.h));
      ctx.fillRect(0, activeCrop.y, activeCrop.x, activeCrop.h);
      ctx.fillRect(activeCrop.x + activeCrop.w, activeCrop.y, canvas.width - (activeCrop.x + activeCrop.w), activeCrop.h);
      ctx.strokeStyle = "#14b8a6";
      ctx.lineWidth = 2;
      ctx.strokeRect(activeCrop.x, activeCrop.y, activeCrop.w, activeCrop.h);
      ctx.restore();
    }
  }, [blurs, cropRect, dragging, loaded, tool]);

  const toCanvasPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const box = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width, ((e.clientX - box.left) / box.width) * canvas.width)),
      y: Math.max(0, Math.min(canvas.height, ((e.clientY - box.top) / box.height) * canvas.height)),
    };
  };

  const handleConfirm = () => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const scaleX = img.naturalWidth / canvas.width;
    const scaleY = img.naturalHeight / canvas.height;

    const full = document.createElement("canvas");
    full.width = img.naturalWidth;
    full.height = img.naturalHeight;
    const fctx = full.getContext("2d");
    if (!fctx) return;
    fctx.drawImage(img, 0, 0);

    // Apply all sensitive redaction boxes at full resolution
    for (const r of blurs) {
      fctx.fillStyle = "#0f172a";
      fctx.fillRect(Math.round(r.x * scaleX), Math.round(r.y * scaleY), Math.round(r.w * scaleX), Math.round(r.h * scaleY));
    }

    const area =
      cropRect && cropRect.w > 12 && cropRect.h > 12
        ? {
            x: Math.round(cropRect.x * scaleX),
            y: Math.round(cropRect.y * scaleY),
            w: Math.round(cropRect.w * scaleX),
            h: Math.round(cropRect.h * scaleY),
          }
        : { x: 0, y: 0, w: full.width, h: full.height };

    const out = document.createElement("canvas");
    out.width = Math.max(16, area.w);
    out.height = Math.max(16, area.h);
    const octx = out.getContext("2d");
    if (!octx) return;
    octx.drawImage(full, area.x, area.y, area.w, area.h, 0, 0, out.width, out.height);
    onConfirm(out.toDataURL("image/jpeg", 0.86));
  };

  return (
    <Dialog open={Boolean(sourceDataUrl)} onClose={onClose} title="قص منطقة الشاشة وطمس البيانات الحساسة" className="max-w-4xl">
      <div className="space-y-3 p-4">
        {displays.length > 1 && onSelectDisplay && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-surface-subtle px-2.5 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Monitor className="size-3.5" />
              اختر الشاشة:
            </span>
            {displays.map((d) => (
              <Button
                key={d.id}
                size="sm"
                variant={activeDisplayId === d.id ? "default" : "outline"}
                disabled={switchingDisplay}
                onClick={() => onSelectDisplay(d.id)}
              >
                {d.label} ({d.width}×{d.height})
              </Button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant={tool === "crop" ? "default" : "outline"} onClick={() => setTool("crop")}>
              <Crop className="size-3.5" />
              تحديد القص
            </Button>
            <Button size="sm" variant={tool === "blur" ? "default" : "outline"} onClick={() => setTool("blur")}>
              <EyeOff className="size-3.5" />
              طمس بيانات حساسة ({blurs.length})
            </Button>
            {(cropRect || blurs.length > 0) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCropRect(null);
                  setBlurs([]);
                }}
              >
                <RotateCcw className="size-3.5" />
                إعادة ضبط
              </Button>
            )}
          </div>
          <p className="text-[12px] text-muted-foreground">
            {tool === "crop" ? "اسحب بالماوس لتحديد المنطقة المطلوب قصها" : "اسحب فوق الأرقام أو البيانات السرية لطمسها قبل الإرسال"}
          </p>
        </div>

        <div className="max-h-[62vh] overflow-auto rounded-xl border border-border/70 bg-black/50 p-2 text-center">
          <canvas
            ref={canvasRef}
            onMouseDown={(e) => {
              const p = toCanvasPoint(e);
              setDragging({ startX: p.x, startY: p.y, curX: p.x, curY: p.y });
            }}
            onMouseMove={(e) => {
              if (!dragging) return;
              const p = toCanvasPoint(e);
              setDragging((prev) => (prev ? { ...prev, curX: p.x, curY: p.y } : null));
            }}
            onMouseUp={() => {
              if (!dragging) return;
              const r = normalizeRect(dragging);
              if (r.w > 8 && r.h > 8) {
                if (tool === "crop") setCropRect(r);
                else setBlurs((prev) => [...prev, r]);
              }
              setDragging(null);
            }}
            onMouseLeave={() => setDragging(null)}
            className="mx-auto max-w-full cursor-crosshair rounded-lg"
          />
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button size="md" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button size="md" onClick={handleConfirm} disabled={!loaded}>
            <Check className="size-4" />
            إرفاق اللقطة
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
