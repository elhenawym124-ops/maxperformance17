import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { bridge } from "@/lib/desktopTransport";
import { readDataUrl } from "./useAttachments";

const MAX_SECONDS = 180;

const MIC_PROBLEMS: Record<string, string> = {
  NotAllowedError: "الميكروفون ممنوع من إعدادات الخصوصية في ويندوز",
  NotFoundError: "لا يوجد ميكروفون متصل بالجهاز",
  NotReadableError: "الميكروفون مشغول في برنامج آخر",
};

/** Records the user's voice and hands it back as text: it is read before it is sent. */
export function useDictation(onText: (text: string) => void) {
  const [state, setState] = useState<"idle" | "recording" | "writing">("idle");
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const keepRef = useRef(false);
  const openRef = useRef(false);
  const startingRef = useRef(false);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const finish = useCallback((keep: boolean) => {
    keepRef.current = keep;
    recorderRef.current?.stop();
  }, []);

  const start = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      toast.error(MIC_PROBLEMS[(err as Error).name] ?? "تعذر تشغيل الميكروفون");
      return;
    } finally {
      startingRef.current = false;
    }
    if (!openRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
    recorder.ondataavailable = (event) => void chunks.push(event.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      if (!keepRef.current) {
        setState("idle");
        return;
      }
      setState("writing");
      try {
        const result = await bridge().voice.transcribe(await readDataUrl(new Blob(chunks, { type: recorder.mimeType })));
        if (!result.success) toast.error(result.error);
        else if (result.text) onTextRef.current(result.text);
        else toast.error("لم يُسمع كلام واضح في التسجيل");
      } catch {
        toast.error("تعذر تحويل التسجيل إلى نص");
      } finally {
        setState("idle");
      }
    };
    recorderRef.current = recorder;
    setSeconds(0);
    setState("recording");
    recorder.start();
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1_000);
    return () => window.clearInterval(timer);
  }, [state]);
  useEffect(() => {
    if (seconds >= MAX_SECONDS) finish(true);
  }, [finish, seconds]);

  // Leaving the conversation lets go of the microphone.
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
      finish(false);
    };
  }, [finish]);

  return { state, seconds, start, finish };
}
