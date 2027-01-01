import { useCallback, useEffect, useRef, useState } from "react";

const SEEN_GAP_MS = 3000;
const POLL_MS = 300;

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

export const cameraSupported = (): boolean =>
  typeof window !== "undefined" &&
  "BarcodeDetector" in window &&
  typeof navigator !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia);

/** Keeps scanning; the same code repeats only 3 s after it was last seen. */
export const useCameraScan = (onCode: (code: string) => void) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const seenRef = useRef<Map<string, number>>(new Map());
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [active, setActive] = useState(false);

  const stop = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    seenRef.current.clear();
    setActive(false);
  }, []);

  const start = useCallback(async () => {
    if (!cameraSupported() || streamRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play().catch(() => undefined);
      }
      const Ctor = (
        window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }
      ).BarcodeDetector;
      const detector = new Ctor({ formats: ["code_128", "code_39", "qr_code"] });
      timerRef.current = setInterval(async () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        try {
          const found = await detector.detect(video);
          const now = Date.now();
          found.forEach(({ rawValue }) => {
            const code = rawValue?.trim();
            if (!code) return;
            const last = seenRef.current.get(code);
            seenRef.current.set(code, now);
            if (last === undefined || now - last > SEEN_GAP_MS) onCodeRef.current(code);
          });
        } catch {
          // a bad frame
        }
      }, POLL_MS);
      setActive(true);
    } catch {
      stop();
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { videoRef, active, start, stop };
};
