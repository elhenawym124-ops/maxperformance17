import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { bridge } from "@/lib/desktopTransport";
import { readDataUrl } from "./useAttachments";

const MAX_SECONDS = 180;
const BARS = 10;
const IDLE_LEVELS = Array.from({ length: BARS }, () => 0.2);

const MIC_PROBLEMS: Record<string, string> = {
  NotAllowedError: "الميكروفون ممنوع من إعدادات الخصوصية في ويندوز",
  NotFoundError: "لا يوجد ميكروفون متصل بالجهاز",
  NotReadableError: "الميكروفون مشغول في برنامج آخر",
};

export interface UseDictationOptions {
  maxSeconds?: number;
  vocabularyPrompt?: string;
}

/** Records the user's voice with a live microphone waveform and hands back text to review or auto-send. */
export function useDictation(onText: (text: string) => void, options?: UseDictationOptions) {
  const maxSeconds = Math.max(30, Math.min(300, options?.maxSeconds ?? MAX_SECONDS));
  const [state, setState] = useState<"idle" | "recording" | "writing">("idle");
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(IDLE_LEVELS);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const meterStopRef = useRef<(() => void) | null>(null);
  const keepRef = useRef(false);
  const openRef = useRef(false);
  const startingRef = useRef(false);
  const onTextRef = useRef(onText);
  const vocabRef = useRef(options?.vocabularyPrompt ?? "");
  const maxSecondsRef = useRef(maxSeconds);
  onTextRef.current = onText;
  vocabRef.current = options?.vocabularyPrompt ?? "";
  maxSecondsRef.current = maxSeconds;

  const stopMeter = useCallback(() => {
    meterStopRef.current?.();
    meterStopRef.current = null;
    setLevels(IDLE_LEVELS);
  }, []);

  const startMeter = useCallback((stream: MediaStream) => {
    const Ctor =
      typeof window !== "undefined"
        ? (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const bins = new Uint8Array(analyser.frequencyBinCount);
      const id = window.setInterval(() => {
        analyser.getByteFrequencyData(bins);
        const step = Math.max(1, Math.floor(bins.length / BARS));
        const next: number[] = [];
        for (let i = 0; i < BARS; i += 1) {
          const val = (bins[i * step] ?? 0) / 255;
          next.push(Math.max(0.18, Math.min(1, val * 1.45)));
        }
        setLevels(next);
      }, 90);
      meterStopRef.current = () => {
        window.clearInterval(id);
        source.disconnect();
        void ctx.close().catch(() => {});
      };
    } catch {
      /* AudioContext unavailable */
    }
  }, []);

  const finish = useCallback((keep: boolean) => {
    keepRef.current = keep;
    stopMeter();
    recorderRef.current?.stop();
  }, [stopMeter]);

  const start = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    // Sync latest saved STT vocabulary & max recording limit without prop drilling.
    if (!options?.vocabularyPrompt || !options?.maxSeconds) {
      try {
        const saved = await bridge().settings?.get?.();
        if (saved) {
          if (!options?.vocabularyPrompt && typeof saved.voiceCustomVocabulary === "string") {
            vocabRef.current = saved.voiceCustomVocabulary;
          }
          if (!options?.maxSeconds && typeof saved.voiceMaxRecordingSeconds === "number") {
            maxSecondsRef.current = Math.max(30, Math.min(300, saved.voiceMaxRecordingSeconds));
          }
        }
      } catch {
        /* ignore settings lookup errors */
      }
    }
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
    startMeter(stream);
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
    recorder.ondataavailable = (event) => void chunks.push(event.data);
    recorder.onstop = async () => {
      stopMeter();
      stream.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      if (!keepRef.current) {
        setState("idle");
        return;
      }
      setState("writing");
      try {
        const vocab = vocabRef.current.trim();
        const result = await bridge().voice.transcribe(
          await readDataUrl(new Blob(chunks, { type: recorder.mimeType })),
          vocab || undefined,
        );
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
  }, [startMeter, stopMeter]);

  useEffect(() => {
    if (state !== "recording") return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1_000);
    return () => window.clearInterval(timer);
  }, [state]);
  useEffect(() => {
    if (seconds >= maxSecondsRef.current) finish(true);
  }, [finish, seconds]);

  // Leaving the conversation lets go of the microphone.
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
      finish(false);
    };
  }, [finish]);

  return { state, seconds, levels, start, finish };
}
