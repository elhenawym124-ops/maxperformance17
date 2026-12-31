import { useState, type ChangeEvent } from "react";
import { Film, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/apiClient";
import { extractErrorMessage } from "./publishingUtils";

interface MediaFieldProps {
  urls: string[];
  onChange: (urls: string[]) => void;
}

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const VIDEO_PATTERN = /\.(mp4|webm|mov|m4v)(\?|$)/i;

interface UploadResponse {
  url?: string;
  mediaUrl?: string;
  data?: { url?: string };
}

export default function MediaField({ urls, onChange }: MediaFieldProps) {
  const [uploading, setUploading] = useState(false);

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    if (files.length === 0) return;

    setUploading(true);
    const uploaded: string[] = [];

    try {
      for (const file of files) {
        if (file.size > MAX_FILE_BYTES) {
          toast.error("حجم الملف يتجاوز 100 ميجابايت");
          continue;
        }
        const formData = new FormData();
        formData.append("media", file);
        // Backend media endpoint is mounted at /api/v1/upload/media.
        const res = await apiClient.post<UploadResponse>(
          "/upload/media",
          formData,
          { headers: { "Content-Type": "multipart/form-data" } },
        );
        const returnedUrl =
          res.data?.url || res.data?.mediaUrl || res.data?.data?.url;
        if (returnedUrl) {
          uploaded.push(returnedUrl);
        } else {
          toast.error("لم يتم استلام مسار الملف من الخادم");
        }
      }

      if (uploaded.length > 0) {
        onChange([...urls, ...uploaded]);
        toast.success("تم رفع المرفقات");
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUploading(false);
      input.value = "";
    }
  };

  const removeAt = (index: number) => {
    onChange(urls.filter((_, itemIndex) => itemIndex !== index));
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-foreground">المرفقات</span>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {urls.length}
        </span>
      </div>

      {urls.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto scrollbar-none">
          {urls.map((url, index) => (
            <div
              key={`${url}-${index}`}
              className="relative h-16 w-16 shrink-0 overflow-hidden rounded border border-border/70 bg-muted/40"
            >
              {VIDEO_PATTERN.test(url) ? (
                <div className="flex h-full w-full items-center justify-center">
                  <Film className="h-5 w-5 text-muted-foreground" />
                </div>
              ) : (
                <img
                  src={url}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => removeAt(index)}
                aria-label="حذف المرفق"
                className="absolute end-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded bg-card/90 text-muted-foreground active:scale-[0.97] hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <label className="mt-2 flex min-h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed border-border/70 px-3 text-xs text-muted-foreground transition-colors hover:border-petrol/60 hover:text-foreground">
        <Upload className="h-4 w-4 shrink-0" />
        {uploading ? "جاري الرفع…" : "إضافة صور أو فيديو"}
        <input
          type="file"
          multiple
          accept="image/*,video/*"
          onChange={handleFiles}
          disabled={uploading}
          className="hidden"
        />
      </label>
    </div>
  );
}
