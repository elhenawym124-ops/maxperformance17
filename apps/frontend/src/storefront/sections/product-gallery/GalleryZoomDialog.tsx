import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { OptimizedGalleryImage } from './galleryHelpers';
import { GalleryZoomDialogProps } from './galleryTypes';

const DEFAULT_ZOOM_SCALE = 2.5;
const MIN_ZOOM_SCALE = 1;
const MAX_ZOOM_SCALE = 3.5;
const RETICLE_HALF_SIZE = 23;
const STAGE_EDGE_MARGIN = 48;
const POINTER_ZONE_INSET = 0.12;
const ZOOM_DAMPING_LAMBDA = 16;
const PAN_DAMPING_LAMBDA = 15;

const formatPad = (value: number): string => String(value).padStart(2, '0');

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const GalleryZoomDialog: React.FC<GalleryZoomDialogProps> = ({
  open,
  onOpenChange,
  images,
  product,
  activeIndex,
  setActiveIndex,
  prefersArabicCopy = false,
}) => {
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomScale, setZoomScale] = useState(DEFAULT_ZOOM_SCALE);
  const [showHint, setShowHint] = useState(true);
  const [stageNode, setStageNode] = useState<HTMLDivElement | null>(null);

  const stageCanvasRef = useRef<HTMLDivElement | null>(null);
  const stageTransformRef = useRef<HTMLDivElement | null>(null);
  const popupSurfaceRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);

  const setStageRef = useCallback((node: HTMLDivElement | null) => {
    stageCanvasRef.current = node;
    setStageNode(node);
  }, []);

  const isZoomedRef = useRef(false);
  const zoomScaleRef = useRef(DEFAULT_ZOOM_SCALE);
  const wheelLockRef = useRef(false);
  const didTouchGestureRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const wakeLoopRef = useRef<() => void>(() => {});

  // Continuous pointer & frame-rate-independent damping physics kept strictly out of React state
  const physicsRef = useRef({
    mx: -200,
    my: -200,
    cursorVisible: false,
    targetScale: 1,
    curScale: 1,
    targetTx: 0,
    targetTy: 0,
    curTx: 0,
    curTy: 0,
    mouseDownX: null as number | null,
    mouseDownY: null as number | null,
    touchStartX: null as number | null,
    touchStartY: null as number | null,
    touchLastX: 0,
    touchLastY: 0,
    touchMode: null as 'pan' | 'swipe' | 'dismiss' | 'pinch' | null,
    pinchStartDist: 0,
    pinchStartScale: 1,
    dismissY: 0,
  });

  const imagesLength = images?.length || 0;
  const safeIndex =
    imagesLength > 0 ? Math.min(Math.max(activeIndex, 0), imagesLength - 1) : 0;
  const hasMultiple = imagesLength > 1;

  const supportsFinePointer = useCallback(() => {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: fine)').matches
    );
  }, []);

  const syncReticle = useCallback(
    (visible: boolean, clientX?: number, clientY?: number) => {
      const p = physicsRef.current;
      const recentlyTouched = Date.now() - lastTouchAtRef.current < 600;
      const shouldShow = visible && !recentlyTouched && supportsFinePointer();
      p.cursorVisible = shouldShow;

      const stageEl = stageCanvasRef.current;
      if (stageEl) {
        stageEl.style.cursor = shouldShow ? 'none' : '';
      }

      const cursorEl = cursorRef.current;
      if (!cursorEl) return;

      if (shouldShow) {
        const nextX = typeof clientX === 'number' ? clientX : p.mx;
        const nextY = typeof clientY === 'number' ? clientY : p.my;
        p.mx = nextX;
        p.my = nextY;
        const cursorScale = isZoomedRef.current ? 0.92 : 1;
        cursorEl.style.opacity = '1';
        cursorEl.style.transform = `translate3d(${(nextX - RETICLE_HALF_SIZE).toFixed(1)}px, ${(nextY - RETICLE_HALF_SIZE).toFixed(1)}px, 0) scale(${cursorScale})`;
      } else {
        cursorEl.style.opacity = '0';
      }
    },
    [supportsFinePointer],
  );

  const computePanBounds = useCallback((scale: number) => {
    const stageEl = stageCanvasRef.current;
    const transformEl = stageTransformRef.current;
    if (!stageEl || !transformEl) {
      return { minTx: 0, maxTx: 0, minTy: 0, maxTy: 0 };
    }
    const stageRect = stageEl.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) {
      return { minTx: 0, maxTx: 0, minTy: 0, maxTy: 0 };
    }

    const imgEl = transformEl.querySelector('img');
    const imgW =
      imgEl?.offsetWidth || transformEl.offsetWidth || stageRect.width * 0.6;
    const imgH =
      imgEl?.offsetHeight || transformEl.offsetHeight || stageRect.height * 0.8;

    const originX =
      stageRect.left + transformEl.offsetLeft + transformEl.offsetWidth / 2;
    const originY =
      stageRect.top + transformEl.offsetTop + transformEl.offsetHeight / 2;

    const scaledW = imgW * scale;
    const scaledH = imgH * scale;

    const edgeMarginX = Math.min(STAGE_EDGE_MARGIN, stageRect.width * 0.08);
    const edgeMarginY = Math.min(STAGE_EDGE_MARGIN, stageRect.height * 0.08);

    const maxTx = Math.max(
      0,
      stageRect.left + edgeMarginX - (originX - scaledW / 2),
    );
    const minTx = Math.min(
      0,
      stageRect.right - edgeMarginX - (originX + scaledW / 2),
    );
    const maxTy = Math.max(
      0,
      stageRect.top + edgeMarginY - (originY - scaledH / 2),
    );
    const minTy = Math.min(
      0,
      stageRect.bottom - edgeMarginY - (originY + scaledH / 2),
    );

    return { minTx, maxTx, minTy, maxTy };
  }, []);

  const computeCursorFollowOffset = useCallback(
    (clientX: number, clientY: number, scale: number) => {
      const stageEl = stageCanvasRef.current;
      if (!stageEl) {
        return { tx: 0, ty: 0 };
      }
      const rect = stageEl.getBoundingClientRect();
      if (!rect.width || !rect.height) {
        return { tx: 0, ty: 0 };
      }

      const { minTx, maxTx, minTy, maxTy } = computePanBounds(scale);

      const insetX = rect.width * POINTER_ZONE_INSET;
      const insetY = rect.height * POINTER_ZONE_INSET;
      const usableW = Math.max(1, rect.width - insetX * 2);
      const usableH = Math.max(1, rect.height - insetY * 2);

      const u = clamp((clientX - (rect.left + insetX)) / usableW, 0, 1);
      const v = clamp((clientY - (rect.top + insetY)) / usableH, 0, 1);

      return {
        tx: maxTx + (minTx - maxTx) * u,
        ty: maxTy + (minTy - maxTy) * v,
      };
    },
    [computePanBounds],
  );

  const applyZoom = useCallback(
    (
      enable: boolean,
      pivotX?: number,
      pivotY?: number,
      nextScale?: number,
    ) => {
      const p = physicsRef.current;
      isZoomedRef.current = enable;
      setIsZoomed(enable);

      if (enable) {
        setShowHint(false);
        const clamped = clamp(
          nextScale ?? zoomScaleRef.current,
          MIN_ZOOM_SCALE + 0.15,
          MAX_ZOOM_SCALE,
        );
        zoomScaleRef.current = clamped;
        setZoomScale(clamped);
        p.targetScale = clamped;
        if (typeof pivotX === 'number' && typeof pivotY === 'number') {
          const offset = computeCursorFollowOffset(pivotX, pivotY, clamped);
          p.targetTx = offset.tx;
          p.targetTy = offset.ty;
        } else {
          const bounds = computePanBounds(clamped);
          p.targetTx = clamp(p.targetTx, bounds.minTx, bounds.maxTx);
          p.targetTy = clamp(p.targetTy, bounds.minTy, bounds.maxTy);
        }
      } else {
        zoomScaleRef.current = DEFAULT_ZOOM_SCALE;
        setZoomScale(DEFAULT_ZOOM_SCALE);
        p.targetScale = 1;
        p.targetTx = 0;
        p.targetTy = 0;
      }

      if (p.cursorVisible) {
        if (!enable) {
          const imgEl = stageTransformRef.current?.querySelector('img');
          if (imgEl) {
            const imgRect = imgEl.getBoundingClientRect();
            const insideImg =
              p.mx >= imgRect.left &&
              p.mx <= imgRect.right &&
              p.my >= imgRect.top &&
              p.my <= imgRect.bottom;
            syncReticle(insideImg, p.mx, p.my);
          } else {
            syncReticle(false);
          }
        } else {
          syncReticle(true, pivotX ?? p.mx, pivotY ?? p.my);
        }
      }

      wakeLoopRef.current();
    },
    [computeCursorFollowOffset, computePanBounds, syncReticle],
  );

  const goPrev = useCallback(() => {
    if (!hasMultiple) return;
    if (isZoomedRef.current) applyZoom(false);
    setActiveIndex((prev: number) =>
      prev <= 0 ? imagesLength - 1 : prev - 1,
    );
  }, [applyZoom, hasMultiple, imagesLength, setActiveIndex]);

  const goNext = useCallback(() => {
    if (!hasMultiple) return;
    if (isZoomedRef.current) applyZoom(false);
    setActiveIndex((prev: number) =>
      prev >= imagesLength - 1 ? 0 : prev + 1,
    );
  }, [applyZoom, hasMultiple, imagesLength, setActiveIndex]);

  // Reset internal studio state when dialog opens or closes
  useEffect(() => {
    if (!open) {
      const p = physicsRef.current;
      isZoomedRef.current = false;
      zoomScaleRef.current = DEFAULT_ZOOM_SCALE;
      p.targetScale = 1;
      p.curScale = 1;
      p.targetTx = 0;
      p.targetTy = 0;
      p.curTx = 0;
      p.curTy = 0;
      p.dismissY = 0;
      p.cursorVisible = false;
      p.mouseDownX = null;
      p.mouseDownY = null;
      p.touchStartX = null;
      p.touchStartY = null;
      p.touchMode = null;
      p.pinchStartDist = 0;
      if (stageCanvasRef.current) {
        stageCanvasRef.current.style.cursor = '';
      }
      setIsZoomed(false);
      setZoomScale(DEFAULT_ZOOM_SCALE);
      return;
    }

    setShowHint(true);
    const timer = window.setTimeout(() => setShowHint(false), 5200);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Reset zoom when switching images
  useEffect(() => {
    if (isZoomedRef.current) {
      applyZoom(false);
    }
  }, [safeIndex, applyZoom]);

  // Frame-rate-independent on-demand damping loop (zero idle CPU, snappy at any Hz)
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let frameId = 0;
    let lastTimestamp = 0;

    const applyTransform = () => {
      const p = physicsRef.current;
      const transformEl = stageTransformRef.current;
      if (!transformEl) return;

      if (p.dismissY !== 0) {
        const shrink = Math.max(0.84, 1 - Math.abs(p.dismissY) / 900);
        transformEl.style.transform = `translate3d(0px, ${p.dismissY.toFixed(1)}px, 0) scale(${shrink.toFixed(4)})`;
      } else if (
        p.curScale === 1 &&
        p.curTx === 0 &&
        p.curTy === 0 &&
        !isZoomedRef.current
      ) {
        transformEl.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      } else {
        transformEl.style.transform = `translate3d(${p.curTx.toFixed(2)}px, ${p.curTy.toFixed(2)}px, 0) scale(${p.curScale.toFixed(4)})`;
      }
    };

    const tick = (now: number) => {
      frameId = 0;
      const p = physicsRef.current;
      const dt =
        lastTimestamp > 0
          ? clamp((now - lastTimestamp) / 1000, 0.001, 0.05)
          : 1 / 60;
      lastTimestamp = now;

      const alphaScale = prefersReducedMotion
        ? 1
        : 1 - Math.exp(-ZOOM_DAMPING_LAMBDA * dt);
      const alphaPan = prefersReducedMotion
        ? 1
        : 1 - Math.exp(-PAN_DAMPING_LAMBDA * dt);

      if (Math.abs(p.targetScale - p.curScale) < 0.0015) {
        p.curScale = p.targetScale;
      } else {
        p.curScale += (p.targetScale - p.curScale) * alphaScale;
      }

      if (Math.abs(p.targetTx - p.curTx) < 0.25) {
        p.curTx = p.targetTx;
      } else {
        p.curTx += (p.targetTx - p.curTx) * alphaPan;
      }

      if (Math.abs(p.targetTy - p.curTy) < 0.25) {
        p.curTy = p.targetTy;
      } else {
        p.curTy += (p.targetTy - p.curTy) * alphaPan;
      }

      applyTransform();

      const settled =
        p.curScale === p.targetScale &&
        p.curTx === p.targetTx &&
        p.curTy === p.targetTy &&
        p.dismissY === 0;

      if (!settled && typeof window.requestAnimationFrame === 'function') {
        frameId = window.requestAnimationFrame(tick);
      } else {
        lastTimestamp = 0;
      }
    };

    const wake = () => {
      if (frameId !== 0) return;
      if (typeof window.requestAnimationFrame === 'function') {
        lastTimestamp = 0;
        frameId = window.requestAnimationFrame(tick);
      } else {
        const p = physicsRef.current;
        p.curScale = p.targetScale;
        p.curTx = p.targetTx;
        p.curTy = p.targetTy;
        applyTransform();
      }
    };

    wakeLoopRef.current = wake;
    applyTransform();

    const hideCursor = () => {
      syncReticle(false);
    };
    const handleResize = () => {
      if (!isZoomedRef.current) return;
      const p = physicsRef.current;
      const bounds = computePanBounds(zoomScaleRef.current);
      p.targetTx = clamp(p.targetTx, bounds.minTx, bounds.maxTx);
      p.targetTy = clamp(p.targetTy, bounds.minTy, bounds.maxTy);
      wake();
    };

    window.addEventListener('blur', hideCursor);
    window.addEventListener('resize', handleResize);
    document.addEventListener('mouseleave', hideCursor);

    return () => {
      wakeLoopRef.current = () => {};
      if (frameId && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(frameId);
      }
      window.removeEventListener('blur', hideCursor);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('mouseleave', hideCursor);
    };
  }, [open, syncReticle, computePanBounds]);

  // Native non-passive wheel listener to prevent background page scroll & passive preventDefault console errors
  useEffect(() => {
    if (!open || !stageNode) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();

      if (isZoomedRef.current || event.ctrlKey) {
        const base = isZoomedRef.current ? zoomScaleRef.current : 1;
        const clampedDeltaY = clamp(-event.deltaY, -180, 180);
        const step =
          Math.abs(event.deltaY) >= 40
            ? Math.sign(-event.deltaY) * 0.35
            : (clampedDeltaY / 120) * 0.35;
        const next = clamp(base + step, MIN_ZOOM_SCALE, MAX_ZOOM_SCALE);
        if (next <= 1.08) {
          applyZoom(false);
        } else {
          applyZoom(true, event.clientX, event.clientY, next);
        }
        return;
      }

      if (!hasMultiple || wheelLockRef.current) {
        return;
      }
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY;
      if (Math.abs(delta) > 24) {
        wheelLockRef.current = true;
        if (delta > 0) goNext();
        else goPrev();
        window.setTimeout(() => {
          wheelLockRef.current = false;
        }, 260);
      }
    };

    stageNode.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      stageNode.removeEventListener('wheel', handleWheel);
    };
  }, [open, stageNode, hasMultiple, applyZoom, goNext, goPrev]);

  // Keyboard navigation (RTL-aware) & Escape-to-unzoom before closing
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isZoomedRef.current) {
        event.preventDefault();
        event.stopPropagation();
        applyZoom(false);
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (prefersArabicCopy) goNext();
        else goPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (prefersArabicCopy) goPrev();
        else goNext();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        const next = isZoomedRef.current
          ? zoomScaleRef.current + 0.45
          : DEFAULT_ZOOM_SCALE;
        applyZoom(true, undefined, undefined, next);
      } else if (event.key === '-') {
        event.preventDefault();
        const next = zoomScaleRef.current - 0.45;
        if (!isZoomedRef.current || next <= 1.1) applyZoom(false);
        else applyZoom(true, undefined, undefined, next);
      } else if (event.key === '0' && isZoomedRef.current) {
        event.preventDefault();
        applyZoom(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () =>
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [open, prefersArabicCopy, goNext, goPrev, applyZoom]);

  if (!imagesLength) {
    return null;
  }

  const closeLabel = prefersArabicCopy ? 'إغلاق' : 'Close';
  const prevLabel = prefersArabicCopy ? 'الصورة السابقة' : 'Previous image';
  const nextLabel = prefersArabicCopy ? 'الصورة التالية' : 'Next image';

  const handleStageMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    const overButton = Boolean(
      (event.target as HTMLElement | null)?.closest('button'),
    );

    if (overButton) {
      syncReticle(false);
      return;
    }

    const stageRect = stageCanvasRef.current?.getBoundingClientRect();

    if (isZoomedRef.current) {
      const offset = computeCursorFollowOffset(
        event.clientX,
        event.clientY,
        zoomScaleRef.current,
      );
      physicsRef.current.targetTx = offset.tx;
      physicsRef.current.targetTy = offset.ty;
      wakeLoopRef.current();

      const nearBorder =
        stageRect != null &&
        (event.clientX < stageRect.left + RETICLE_HALF_SIZE ||
          event.clientY < stageRect.top + RETICLE_HALF_SIZE ||
          event.clientX > stageRect.right - RETICLE_HALF_SIZE ||
          event.clientY > stageRect.bottom - RETICLE_HALF_SIZE);

      syncReticle(!nearBorder, event.clientX, event.clientY);
      return;
    }

    // At 1x, scope the custom + reticle strictly to the rendered <img> bounds (zero double cursor)
    const imgEl = stageTransformRef.current?.querySelector('img');
    if (imgEl) {
      const rect = imgEl.getBoundingClientRect();
      const insideImage =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!insideImage) {
        syncReticle(false);
        return;
      }
    }

    syncReticle(true, event.clientX, event.clientY);
  };

  const handleStageMouseLeave = () => {
    syncReticle(false);
  };

  const handleStageMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    physicsRef.current.mouseDownX = event.clientX;
    physicsRef.current.mouseDownY = event.clientY;
  };

  const handleStageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
    const downX = p.mouseDownX;
    const downY = p.mouseDownY;
    p.mouseDownX = null;
    p.mouseDownY = null;

    if (didTouchGestureRef.current) {
      didTouchGestureRef.current = false;
      return;
    }
    if ((event.target as HTMLElement | null)?.closest('button')) {
      return;
    }
    if (
      downX !== null &&
      downY !== null &&
      Math.hypot(event.clientX - downX, event.clientY - downY) > 6
    ) {
      return;
    }

    if (isZoomedRef.current) {
      applyZoom(false);
    } else {
      applyZoom(true, event.clientX, event.clientY, DEFAULT_ZOOM_SCALE);
    }
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    lastTouchAtRef.current = Date.now();
    syncReticle(false);
    if ((event.target as HTMLElement | null)?.closest('button')) {
      return;
    }
    const p = physicsRef.current;
    if (event.touches.length === 2) {
      const [t1, t2] = [event.touches[0], event.touches[1]];
      if (!t1 || !t2) return;
      p.pinchStartDist = Math.hypot(
        t2.clientX - t1.clientX,
        t2.clientY - t1.clientY,
      );
      p.pinchStartScale = isZoomedRef.current ? zoomScaleRef.current : 1;
      p.touchMode = 'pinch';
      p.touchStartX = null;
      p.touchStartY = null;
      return;
    }
    if (event.touches.length !== 1) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    p.touchStartX = touch.clientX;
    p.touchStartY = touch.clientY;
    p.touchLastX = touch.clientX;
    p.touchLastY = touch.clientY;
    p.touchMode = isZoomedRef.current ? 'pan' : null;
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
    if (
      event.touches.length === 2 &&
      p.touchMode === 'pinch' &&
      p.pinchStartDist > 0
    ) {
      const [t1, t2] = [event.touches[0], event.touches[1]];
      if (!t1 || !t2) return;
      const dist = Math.hypot(
        t2.clientX - t1.clientX,
        t2.clientY - t1.clientY,
      );
      const nextScale = clamp(
        p.pinchStartScale * (dist / p.pinchStartDist),
        MIN_ZOOM_SCALE,
        MAX_ZOOM_SCALE,
      );
      didTouchGestureRef.current = true;
      if (nextScale <= 1.08) {
        if (isZoomedRef.current) applyZoom(false);
      } else {
        applyZoom(
          true,
          (t1.clientX + t2.clientX) / 2,
          (t1.clientY + t2.clientY) / 2,
          nextScale,
        );
      }
      return;
    }

    if (
      event.touches.length !== 1 ||
      p.touchStartX === null ||
      p.touchStartY === null
    ) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    const x = touch.clientX;
    const y = touch.clientY;
    const dx = x - p.touchStartX;
    const dy = y - p.touchStartY;

    if (isZoomedRef.current) {
      const bounds = computePanBounds(zoomScaleRef.current);
      p.targetTx = clamp(
        p.targetTx + (x - p.touchLastX),
        bounds.minTx,
        bounds.maxTx,
      );
      p.targetTy = clamp(
        p.targetTy + (y - p.touchLastY),
        bounds.minTy,
        bounds.maxTy,
      );
      p.touchLastX = x;
      p.touchLastY = y;
      wakeLoopRef.current();
      return;
    }

    if (!p.touchMode && (Math.abs(dx) > 12 || Math.abs(dy) > 12)) {
      p.touchMode = Math.abs(dy) > Math.abs(dx) && dy > 0 ? 'dismiss' : 'swipe';
    }

    if (p.touchMode === 'dismiss' && dy > 0) {
      p.dismissY = dy * 0.72;
      if (popupSurfaceRef.current) {
        popupSurfaceRef.current.style.backgroundColor = `rgba(255, 255, 255, ${Math.max(0.45, 1 - dy / 520)})`;
      }
      wakeLoopRef.current();
    }
  };

  const resetTouchState = () => {
    const p = physicsRef.current;
    if (p.dismissY !== 0) {
      p.dismissY = 0;
      if (popupSurfaceRef.current) {
        popupSurfaceRef.current.style.backgroundColor = '#ffffff';
      }
      wakeLoopRef.current();
    }
    p.touchStartX = null;
    p.touchStartY = null;
    p.touchMode = null;
    p.pinchStartDist = 0;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
    if (p.touchMode === 'pinch') {
      didTouchGestureRef.current = true;
      resetTouchState();
      return;
    }
    if (p.touchStartX === null || p.touchStartY === null) {
      resetTouchState();
      return;
    }
    const touch = event.changedTouches[0];
    if (!touch) {
      resetTouchState();
      return;
    }
    const dx = touch.clientX - p.touchStartX;
    const dy = touch.clientY - p.touchStartY;

    if (p.touchMode === 'dismiss') {
      didTouchGestureRef.current = true;
      p.dismissY = 0;
      if (popupSurfaceRef.current) {
        popupSurfaceRef.current.style.backgroundColor = '#ffffff';
      }
      wakeLoopRef.current();
      if (dy > 95) {
        onOpenChange(false);
      }
    } else if (p.touchMode === 'swipe' && Math.abs(dx) > 45) {
      didTouchGestureRef.current = true;
      if (prefersArabicCopy) {
        if (dx > 0) goNext();
        else goPrev();
      } else {
        if (dx < 0) goNext();
        else goPrev();
      }
    } else if (p.touchMode === 'pan' && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      didTouchGestureRef.current = true;
    }

    p.touchStartX = null;
    p.touchStartY = null;
    p.touchMode = null;
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-white/95 backdrop-blur-md data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0" />

        <DialogPrimitive.Popup
          ref={popupSurfaceRef}
          className="fixed inset-0 z-50 h-[100dvh] w-screen max-w-none overflow-hidden border-0 bg-white p-0 text-[#111113] shadow-none outline-none data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0"
          dir={prefersArabicCopy ? 'rtl' : 'ltr'}
        >
          <DialogPrimitive.Title className="sr-only">
            {prefersArabicCopy ? 'تكبير صور المنتج' : 'Product image zoom'}
          </DialogPrimitive.Title>

          {/* Custom Zero-Lag Hairline Zoom Reticle (Desktop fine pointer only) */}
          <div
            ref={cursorRef}
            data-zoom-reticle="true"
            aria-hidden="true"
            className={`pointer-events-none fixed z-[70] hidden h-[46px] w-[46px] items-center justify-center rounded-full border shadow-[0_8px_24px_-10px_rgba(0,0,0,0.16)] backdrop-blur-sm transition-[background-color,border-color,color,opacity] duration-150 will-change-transform [@media(pointer:fine)]:flex ${
              isZoomed
                ? 'border-white/20 bg-neutral-950/90 text-white'
                : 'border-black/20 bg-white/85 text-neutral-950'
            }`}
            style={{
              left: 0,
              top: 0,
              opacity: 0,
              transform: 'translate3d(-200px, -200px, 0)',
            }}
          >
            {isZoomed ? (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                <path d="M5 12h14" />
              </svg>
            ) : (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              >
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
            )}
          </div>

          {/* Top Floating Corner Controls */}
          <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between p-4 sm:p-6">
            <div
              className={`pointer-events-auto max-w-[64vw] transition-all duration-300 sm:max-w-md ${
                isZoomed
                  ? 'pointer-events-none -translate-y-1 opacity-0'
                  : 'opacity-100'
              }`}
            >
              <p className="truncate text-xs font-semibold tracking-tight text-[#111113] sm:text-sm">
                {product?.name}
              </p>
              <p className="mt-0.5 text-[11px] font-medium tabular-nums text-[#76767e]">
                {prefersArabicCopy
                  ? `الصورة ${safeIndex + 1} من ${imagesLength}`
                  : `Image ${safeIndex + 1} of ${imagesLength}`}
              </p>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              {isZoomed ? (
                <button
                  type="button"
                  onClick={() => applyZoom(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.09] bg-white/82 px-3.5 py-2 text-xs font-semibold text-[#111113] shadow-[0_12px_40px_-16px_rgba(17,17,19,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl transition-transform active:scale-[0.96]"
                >
                  <span className="font-mono text-[11px] tabular-nums">
                    {zoomScale.toFixed(1)}×
                  </span>
                  <span className="text-[#76767e]">·</span>
                  <span>{prefersArabicCopy ? 'رجوع' : 'Reset'}</span>
                </button>
              ) : null}

              <DialogPrimitive.Close
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.09] bg-white/82 text-[#111113] shadow-[0_12px_40px_-16px_rgba(17,17,19,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl transition hover:bg-white active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-[#111113] focus-visible:ring-offset-1"
                aria-label={closeLabel}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </DialogPrimitive.Close>
            </div>
          </div>

          {/* CHROMELESS EDGE-TO-EDGE STUDIO STAGE */}
          <div className="relative flex h-[100dvh] w-screen items-center justify-center overflow-hidden bg-white">
            {/* Desktop Vertical Side Filmstrip Rail */}
            {hasMultiple ? (
              <aside
                className={`fixed start-6 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-center gap-2.5 transition-all duration-300 md:flex ${
                  isZoomed
                    ? 'pointer-events-none translate-x-3 opacity-0'
                    : 'opacity-100'
                }`}
                aria-label={
                  prefersArabicCopy ? 'قائمة الصور' : 'Gallery thumbnails'
                }
              >
                {images.map((img: string, idx: number) => {
                  const active = idx === safeIndex;
                  return (
                    <button
                      key={`${img}-${idx}`}
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        if (isZoomedRef.current) applyZoom(false);
                        setActiveIndex(idx);
                      }}
                      className={`relative flex items-center justify-center rounded-lg bg-white p-1 transition-all duration-200 active:scale-[0.96] ${
                        active
                          ? 'scale-105 opacity-100'
                          : 'opacity-40 hover:opacity-85'
                      }`}
                      aria-label={
                        prefersArabicCopy
                          ? `الانتقال إلى الصورة ${idx + 1}`
                          : `Go to image ${idx + 1}`
                      }
                      aria-current={active ? 'true' : undefined}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute -start-2.5 top-1/2 w-0.5 -translate-y-1/2 rounded-full bg-[#111113] transition-all duration-300 ${
                          active ? 'h-7 opacity-100' : 'h-0 opacity-0'
                        }`}
                      />
                      <div
                        className={`flex h-14 w-11 items-center justify-center overflow-hidden rounded-md bg-white ring-1 ${
                          active
                            ? 'ring-black/25 shadow-sm'
                            : 'ring-black/[0.07]'
                        }`}
                      >
                        <OptimizedGalleryImage
                          source={img}
                          alt=""
                          loading="lazy"
                          fetchpriority="low"
                          decoding="async"
                          mode="thumb"
                          className="max-h-full max-w-full object-contain p-0.5"
                          productName={product?.name}
                        />
                      </div>
                    </button>
                  );
                })}
              </aside>
            ) : null}

            <div
              ref={setStageRef}
              onMouseMove={handleStageMouseMove}
              onMouseLeave={handleStageMouseLeave}
              onMouseDown={handleStageMouseDown}
              onClick={handleStageClick}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={resetTouchState}
              className="relative flex h-full w-full touch-none select-none items-center justify-center overflow-hidden px-4 pb-24 pt-16 sm:px-24"
            >
              <div
                ref={stageTransformRef}
                className="flex h-full w-full items-center justify-center will-change-transform"
              >
                <OptimizedGalleryImage
                  source={images[safeIndex]}
                  alt={`${product?.name} zoomed view`}
                  loading="eager"
                  fetchpriority="high"
                  decoding="async"
                  mode="zoom"
                  responsiveSizes="100vw"
                  draggable={false}
                  className="max-h-full max-w-full select-none object-contain"
                  productName={product?.name}
                />
              </div>
            </div>

            {/* Subtle Floating Edge Arrows (Desktop) */}
            {hasMultiple ? (
              <div
                className={`pointer-events-none fixed inset-x-0 top-1/2 z-20 hidden -translate-y-1/2 items-center justify-between px-6 transition-all duration-300 sm:flex md:ps-28 md:pe-8 ${
                  isZoomed ? 'opacity-0' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    goPrev();
                  }}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.09] bg-white/82 text-[#111113] opacity-75 shadow-[0_12px_40px_-16px_rgba(17,17,19,0.16)] backdrop-blur-xl transition hover:bg-white hover:opacity-100 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-[#111113] ${
                    isZoomed ? 'pointer-events-none' : 'pointer-events-auto'
                  }`}
                  aria-label={prevLabel}
                >
                  <svg
                    className="rtl:rotate-180"
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    goNext();
                  }}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-black/[0.09] bg-white/82 text-[#111113] opacity-75 shadow-[0_12px_40px_-16px_rgba(17,17,19,0.16)] backdrop-blur-xl transition hover:bg-white hover:opacity-100 active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-[#111113] ${
                    isZoomed ? 'pointer-events-none' : 'pointer-events-auto'
                  }`}
                  aria-label={nextLabel}
                >
                  <svg
                    className="rtl:rotate-180"
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
            ) : null}
          </div>

          {/* BOTTOM MINIMAL COUNTER & MOBILE PROGRESS BARS (Zero-overlap stack) */}
          <div
            className={`pointer-events-none fixed inset-x-0 bottom-5 z-30 flex flex-col items-center gap-3 px-6 transition-all duration-300 ${
              isZoomed ? 'translate-y-2 opacity-0' : 'opacity-100'
            }`}
          >
            {hasMultiple ? (
              <div className="pointer-events-auto flex w-full max-w-xs items-center gap-1.5 md:hidden">
                {images.map((img: string, idx: number) => (
                  <button
                    key={`bar-${img}-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className="flex h-5 flex-1 items-center"
                    aria-label={
                      prefersArabicCopy
                        ? `الانتقال إلى الصورة ${idx + 1}`
                        : `Go to image ${idx + 1}`
                    }
                  >
                    <span
                      className={`block h-[3px] w-full rounded-full transition-colors duration-300 ${
                        idx === safeIndex
                          ? 'bg-[#111113]'
                          : 'bg-[#111113]/15'
                      }`}
                    />
                  </button>
                ))}
              </div>
            ) : null}

            <div className="pointer-events-auto inline-flex items-center rounded-full border border-black/[0.09] bg-white/82 px-3.5 py-1.5 shadow-[0_12px_40px_-16px_rgba(17,17,19,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl">
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#111113]">
                {formatPad(safeIndex + 1)} / {formatPad(imagesLength)}
              </span>
            </div>

            <p
              className={`hidden text-[11px] text-[#8a8a94] transition-opacity duration-500 sm:block ${
                showHint ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {prefersArabicCopy
                ? 'اضغط على الصورة للتكبير بحركة الماوس · Esc للإغلاق'
                : 'Click image to zoom & glide · Press Esc to close'}
            </p>
            <p
              className={`text-[11px] text-[#8a8a94] transition-opacity duration-500 sm:hidden ${
                showHint ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {prefersArabicCopy
                ? 'اضغطي للتكبير · اسحبي للتنقل أو لأسفل للإغلاق'
                : 'Tap to zoom · Swipe to browse or down to close'}
            </p>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};
