import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { OptimizedGalleryImage } from './galleryHelpers';
import { GalleryZoomDialogProps } from './galleryTypes';

const DEFAULT_ZOOM_SCALE = 2.45;
const MIN_ZOOM_SCALE = 1;
const MAX_ZOOM_SCALE = 3.4;

const formatPad = (value: number): string => String(value).padStart(2, '0');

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

  const stageCanvasRef = useRef<HTMLDivElement | null>(null);
  const stageTransformRef = useRef<HTMLDivElement | null>(null);
  const popupSurfaceRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);

  const isZoomedRef = useRef(false);
  const zoomScaleRef = useRef(DEFAULT_ZOOM_SCALE);
  const wheelLockRef = useRef(false);
  const didTouchGestureRef = useRef(false);

  // Continuous pointer & spring-lerp physics kept strictly out of React state
  const physicsRef = useRef({
    mx: -200,
    my: -200,
    cx: -200,
    cy: -200,
    cursorVisible: false,
    targetScale: 1,
    curScale: 1,
    targetTx: 0,
    targetTy: 0,
    curTx: 0,
    curTy: 0,
    touchStartX: null as number | null,
    touchStartY: null as number | null,
    touchLastX: 0,
    touchLastY: 0,
    touchMode: null as 'pan' | 'swipe' | 'dismiss' | null,
    dismissY: 0,
  });

  const imagesLength = images?.length || 0;
  const safeIndex =
    imagesLength > 0 ? Math.min(Math.max(activeIndex, 0), imagesLength - 1) : 0;
  const hasMultiple = imagesLength > 1;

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

      const nx = (clientX - rect.left) / rect.width - 0.5;
      const ny = (clientY - rect.top) / rect.height - 0.5;

      const imgEl = stageTransformRef.current?.querySelector('img');
      const imgW = imgEl?.offsetWidth || rect.width * 0.6;
      const imgH = imgEl?.offsetHeight || rect.height * 0.8;

      const maxPanX = Math.max(0, (imgW * scale - rect.width * 0.78) / 2);
      const maxPanY = Math.max(0, (imgH * scale - rect.height * 0.78) / 2);

      return {
        tx: -nx * 2 * maxPanX,
        ty: -ny * 2 * maxPanY,
      };
    },
    [],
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
        const clamped = Math.max(
          MIN_ZOOM_SCALE + 0.15,
          Math.min(MAX_ZOOM_SCALE, nextScale ?? zoomScaleRef.current),
        );
        zoomScaleRef.current = clamped;
        setZoomScale(clamped);
        p.targetScale = clamped;
        if (typeof pivotX === 'number' && typeof pivotY === 'number') {
          const offset = computeCursorFollowOffset(pivotX, pivotY, clamped);
          p.targetTx = offset.tx;
          p.targetTy = offset.ty;
        }
      } else {
        zoomScaleRef.current = DEFAULT_ZOOM_SCALE;
        setZoomScale(DEFAULT_ZOOM_SCALE);
        p.targetScale = 1;
        p.targetTx = 0;
        p.targetTy = 0;
      }
    },
    [computeCursorFollowOffset],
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

  // 60fps smooth spring-lerp animation loop
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lerpScale = prefersReducedMotion ? 1 : 0.16;
    const lerpPan = prefersReducedMotion ? 1 : 0.14;
    const lerpCursor = prefersReducedMotion ? 1 : 0.24;

    let frameId = 0;

    const tick = () => {
      const p = physicsRef.current;

      p.cx += (p.mx - p.cx) * lerpCursor;
      p.cy += (p.my - p.cy) * lerpCursor;
      if (cursorRef.current) {
        if (p.cursorVisible) {
          const cursorScale = isZoomedRef.current ? 0.92 : 1;
          cursorRef.current.style.opacity = '1';
          cursorRef.current.style.transform = `translate3d(${p.cx.toFixed(1)}px, ${p.cy.toFixed(1)}px, 0) scale(${cursorScale})`;
        } else {
          cursorRef.current.style.opacity = '0';
        }
      }

      p.curScale += (p.targetScale - p.curScale) * lerpScale;
      p.curTx += (p.targetTx - p.curTx) * lerpPan;
      p.curTy += (p.targetTy - p.curTy) * lerpPan;

      const transformEl = stageTransformRef.current;
      if (transformEl) {
        if (p.dismissY !== 0) {
          const shrink = Math.max(0.84, 1 - Math.abs(p.dismissY) / 900);
          transformEl.style.transform = `translate3d(0px, ${p.dismissY.toFixed(1)}px, 0) scale(${shrink.toFixed(4)})`;
        } else if (
          Math.abs(p.curScale - 1) < 0.001 &&
          !isZoomedRef.current &&
          Math.abs(p.curTx) < 0.2 &&
          Math.abs(p.curTy) < 0.2
        ) {
          transformEl.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
        } else {
          transformEl.style.transform = `translate3d(${p.curTx.toFixed(2)}px, ${p.curTy.toFixed(2)}px, 0) scale(${p.curScale.toFixed(4)})`;
        }
      }

      frameId = window.requestAnimationFrame(tick);
    };

    if (typeof window.requestAnimationFrame === 'function') {
      frameId = window.requestAnimationFrame(tick);
    }

    const hideCursor = () => {
      physicsRef.current.cursorVisible = false;
    };
    window.addEventListener('blur', hideCursor);
    document.addEventListener('mouseleave', hideCursor);

    return () => {
      if (frameId && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(frameId);
      }
      window.removeEventListener('blur', hideCursor);
      document.removeEventListener('mouseleave', hideCursor);
    };
  }, [open]);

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
    const p = physicsRef.current;
    const overButton = Boolean(
      (event.target as HTMLElement | null)?.closest('button'),
    );

    if (overButton) {
      p.cursorVisible = false;
      return;
    }

    // Scope the custom + reticle to the rendered image bounds at 1x (never leaks at viewport edges)
    if (!isZoomedRef.current) {
      const imgEl = stageTransformRef.current?.querySelector('img');
      if (imgEl) {
        const rect = imgEl.getBoundingClientRect();
        const pad = 16;
        const insideImage =
          event.clientX >= rect.left - pad &&
          event.clientX <= rect.right + pad &&
          event.clientY >= rect.top - pad &&
          event.clientY <= rect.bottom + pad;
        if (!insideImage) {
          p.cursorVisible = false;
          return;
        }
      }
    } else if (
      event.clientX < 24 ||
      event.clientY < 24 ||
      event.clientX > window.innerWidth - 24 ||
      event.clientY > window.innerHeight - 24
    ) {
      p.cursorVisible = false;
      return;
    }

    p.mx = event.clientX;
    p.my = event.clientY;
    if (!p.cursorVisible) {
      p.cx = event.clientX;
      p.cy = event.clientY;
      p.cursorVisible = true;
    }
    if (isZoomedRef.current) {
      const offset = computeCursorFollowOffset(
        event.clientX,
        event.clientY,
        zoomScaleRef.current,
      );
      p.targetTx = offset.tx;
      p.targetTy = offset.ty;
    }
  };

  const handleStageMouseLeave = () => {
    physicsRef.current.cursorVisible = false;
  };

  const handleStageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (didTouchGestureRef.current) {
      didTouchGestureRef.current = false;
      return;
    }
    if ((event.target as HTMLElement | null)?.closest('button')) {
      return;
    }
    if (isZoomedRef.current) {
      applyZoom(false);
    } else {
      applyZoom(true, event.clientX, event.clientY, DEFAULT_ZOOM_SCALE);
    }
  };

  const handleStageWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (isZoomedRef.current || event.ctrlKey) {
      event.preventDefault();
      const base = isZoomedRef.current ? zoomScaleRef.current : 1;
      const next = Math.max(
        MIN_ZOOM_SCALE,
        Math.min(MAX_ZOOM_SCALE, base + (event.deltaY < 0 ? 0.35 : -0.35)),
      );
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

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (
      event.touches.length !== 1 ||
      (event.target as HTMLElement | null)?.closest('button')
    ) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    const p = physicsRef.current;
    p.touchStartX = touch.clientX;
    p.touchStartY = touch.clientY;
    p.touchLastX = touch.clientX;
    p.touchLastY = touch.clientY;
    p.touchMode = isZoomedRef.current ? 'pan' : null;
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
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
      p.targetTx += (x - p.touchLastX) * 1.15;
      p.targetTy += (y - p.touchLastY) * 1.15;
      p.touchLastX = x;
      p.touchLastY = y;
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
    }
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const p = physicsRef.current;
    if (p.touchStartX === null || p.touchStartY === null) {
      return;
    }
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - p.touchStartX;
    const dy = touch.clientY - p.touchStartY;

    if (p.touchMode === 'dismiss') {
      didTouchGestureRef.current = true;
      p.dismissY = 0;
      if (popupSurfaceRef.current) {
        popupSurfaceRef.current.style.backgroundColor = '#ffffff';
      }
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

          {/* Custom Magnetic Hairline Zoom Reticle (Desktop fine pointer only) */}
          <div
            ref={cursorRef}
            aria-hidden="true"
            className={`pointer-events-none fixed left-0 top-0 z-[70] -ml-[23px] -mt-[23px] hidden h-[46px] w-[46px] items-center justify-center rounded-full border shadow-[0_8px_24px_-10px_rgba(0,0,0,0.16)] backdrop-blur-sm transition-[background-color,border-color,color,opacity] duration-150 [@media(pointer:fine)]:flex ${
              isZoomed
                ? 'border-white/20 bg-[#111113]/88 text-white'
                : 'border-black/20 bg-white/85 text-[#111113]'
            }`}
            style={{ opacity: 0, transform: 'translate3d(-200px, -200px, 0)' }}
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
              ref={stageCanvasRef}
              onMouseMove={handleStageMouseMove}
              onMouseLeave={handleStageMouseLeave}
              onClick={handleStageClick}
              onWheel={handleStageWheel}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative flex h-full w-full select-none items-center justify-center overflow-hidden px-4 pb-24 pt-16 sm:px-24"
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
                  decoding="sync"
                  mode="zoom"
                  preferOriginal={isZoomed}
                  responsiveSizes="100vw"
                  draggable={false}
                  className="max-h-full max-w-full select-none object-contain [@media(pointer:fine)]:cursor-none"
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
