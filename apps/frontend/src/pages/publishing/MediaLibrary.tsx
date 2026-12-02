import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Copy,
  Image,
  RefreshCcw,
  Send,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteMedia,
  listMedia,
  uploadMedia,
  type MediaAsset,
} from "../../services/mediaLibraryService";
import PublishingTabs from "./PublishingTabs";
import { extractErrorMessage } from "./publishingUtils";
import { filterMedia, formatFileSize } from "./mediaUtils";

type FilterKey = "all" | "image" | "video";

const FILTERS: { key: FilterKey; label: string; icon: typeof Image }[] = [
  { key: "all", label: "الكل", icon: Image },
  { key: "image", label: "صور", icon: Image },
  { key: "video", label: "فيديو", icon: Video },
];

export default function MediaLibrary() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setAssets(await listMedia("all"));
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => filterMedia(assets, filter), [assets, filter]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await uploadMedia(file);
      }
      toast.success("تم رفع الملفات للمكتبة");
      await load();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (asset: MediaAsset) => {
    if (!window.confirm(`حذف "${asset.filename}" من المكتبة؟`)) return;
    setDeletingId(asset.id);
    try {
      await deleteMedia(asset.id);
      setAssets((prev) => prev.filter((item) => item.id !== asset.id));
      toast.success("تم حذف الملف");
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setDeletingId(null);
    }
  };

  const copy = async (asset: MediaAsset) => {
    try {
      await navigator.clipboard.writeText(asset.url);
      toast.success("تم نسخ الرابط");
    } catch {
      toast.error("تعذر نسخ الرابط");
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <Image className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">مكتبة الوسائط</h1>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {assets.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(event) => void onFiles(event.target.files)}
              />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
                className="inline-flex min-h-9 items-center gap-1.5 rounded bg-petrol px-3 text-[11px] font-semibold text-on-petrol transition-colors hover:bg-petrol-hover active:scale-[0.97] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploading ? "جاري الرفع…" : "رفع ملفات"}
              </button>
              <button
                type="button"
                onClick={() => void load()}
                disabled={loading}
                aria-label="تحديث"
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
                تحديث
              </button>
            </div>
          </header>

          <PublishingTabs />

          <div className="flex items-center gap-1 border-b border-border/70 px-4 py-2">
            {FILTERS.map((item) => {
              const Icon = item.icon;
              const active = filter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilter(item.key)}
                  className={`inline-flex min-h-8 items-center gap-1 rounded px-2.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-petrol/10 text-petrol"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="px-4 py-10 text-center text-[11px] text-muted-foreground">
              جاري تحميل المكتبة…
            </div>
          ) : visible.length === 0 ? (
            <div className="px-4 py-10 text-center text-[11px] text-muted-foreground">
              لا توجد ملفات — ارفع صورة أو فيديو للبدء.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-5">
              {visible.map((asset) => (
                <article
                  key={asset.id}
                  className="group overflow-hidden rounded border border-border/70 bg-background"
                >
                  <div className="relative flex aspect-square items-center justify-center bg-muted/30">
                    {asset.kind === "video" ? (
                      <video
                        src={asset.url}
                        className="h-full w-full object-cover"
                        muted
                        playsInline
                        controls
                        preload="metadata"
                      />
                    ) : (
                      <img
                        src={asset.url}
                        alt={asset.filename}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    )}
                    {asset.kind === "video" && (
                      <span className="absolute bottom-1 end-1 rounded bg-black/60 px-1 py-0.5 text-[9px] text-white">
                        فيديو
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 p-2">
                    <p className="truncate text-[10px] font-medium text-foreground" title={asset.filename}>
                      {asset.filename}
                    </p>
                    <p className="font-mono text-[9px] tabular-nums text-muted-foreground">
                      {formatFileSize(asset.fileSize)}
                    </p>
                    <div className="flex items-center gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => navigate(`/publishing?media=${encodeURIComponent(asset.url)}`)}
                        className="inline-flex min-h-7 flex-1 items-center justify-center gap-1 rounded bg-petrol/10 px-1.5 text-[9px] font-medium text-petrol transition-colors hover:bg-petrol/20"
                      >
                        <Send className="h-3 w-3" />
                        استخدم
                      </button>
                      <button
                        type="button"
                        onClick={() => void copy(asset)}
                        aria-label="نسخ الرابط"
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(asset)}
                        disabled={deletingId === asset.id}
                        aria-label="حذف"
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-border/70 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
