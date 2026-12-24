import { useState } from "react";
import { toast } from "sonner";
import { bridge } from "@/lib/desktopTransport";
import { classifyAttachmentFile, screenshotAttachment } from "./attachmentKinds";
import type { UnifiedAttachment } from "./types";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
// The backend JSON body limit is 15 MB; leave room for the message + metadata.
const MAX_TOTAL_DATA_URL_CHARS = 13 * 1024 * 1024;
const TOO_MANY = `الحد الأقصى ${MAX_ATTACHMENTS} مرفقات في الرسالة الواحدة`;

export function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(String(e.target?.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

/** Adds files and screenshots to a message, within what the server accepts. Picked, pasted and dropped files all come here. */
export function useAttachments(
  attachments: UnifiedAttachment[],
  setAttachments: React.Dispatch<React.SetStateAction<UnifiedAttachment[]>>,
) {
  const [capturing, setCapturing] = useState(false);
  const charsUsed = () => attachments.reduce((sum, item) => sum + item.dataUrl.length, 0);

  const addFiles = async (files: File[]) => {
    let room = MAX_ATTACHMENTS - attachments.length;
    let totalChars = charsUsed();
    for (const file of files) {
      if (file.size > MAX_BYTES) {
        toast.error(`الملف «${file.name}» أكبر من 8 ميجابايت`);
        continue;
      }
      const classified = classifyAttachmentFile(file);
      if (!classified.ok) {
        if (classified.reason === "legacy_excel") {
          toast.error(`«${file.name}» بصيغة Excel قديمة (.xls) — احفظه بصيغة .xlsx ثم أرفقه`);
        } else if (classified.reason === "legacy_word") {
          toast.error(`«${file.name}» بصيغة Word قديمة (.doc) — احفظه بصيغة .docx ثم أرفقه`);
        } else {
          toast.error("الملفات المدعومة: صور، صوت، PDF، Excel (xlsx/csv)، Word (docx)");
        }
        continue;
      }
      if (room <= 0) {
        toast.error(TOO_MANY);
        break;
      }
      const dataUrl = await readDataUrl(file);
      if (!dataUrl) {
        toast.error(`تعذر قراءة الملف «${file.name}»`);
        continue;
      }
      if (totalChars + dataUrl.length > MAX_TOTAL_DATA_URL_CHARS) {
        toast.error("الحجم الإجمالي للمرفقات أكبر من المسموح — قلّل حجم الملفات أو أرسلها في رسائل منفصلة");
        continue;
      }
      room -= 1;
      totalChars += dataUrl.length;
      setAttachments((prev) => [
        ...prev,
        {
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          type: classified.type,
          mimeType: classified.mimeType,
          name: file.name,
          dataUrl,
        },
      ]);
    }
  };

  const capture = async () => {
    if (capturing) return;
    if (attachments.length >= MAX_ATTACHMENTS) {
      toast.error(TOO_MANY);
      return;
    }
    setCapturing(true);
    try {
      const result = await bridge().os.captureScreen();
      if (!result.success) {
        toast.error(result.error || "تعذر التقاط الشاشة");
        return;
      }
      const attachment = screenshotAttachment(result.dataUrl);
      if (!attachment) {
        toast.error("تعذر قراءة لقطة الشاشة");
        return;
      }
      if (charsUsed() + attachment.dataUrl.length > MAX_TOTAL_DATA_URL_CHARS) {
        toast.error("الحجم الإجمالي للمرفقات أكبر من المسموح");
        return;
      }
      setAttachments((prev) => [...prev, attachment]);
    } catch {
      toast.error("تعذر التقاط الشاشة");
    } finally {
      setCapturing(false);
    }
  };

  return { addFiles, capture, capturing, full: attachments.length >= MAX_ATTACHMENTS };
}
