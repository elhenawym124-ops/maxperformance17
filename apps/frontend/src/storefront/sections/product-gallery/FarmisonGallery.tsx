import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  GalleryImageFallback,
  OptimizedGalleryImage,
} from './galleryHelpers';
import type { GallerySwipeHandlers } from './galleryTypes';

export interface FarmisonGalleryProps {
  images: string[];
  product?: any;
  isLoading?: boolean;
  activeIndex: number;
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>;
  swipeHandlers?: GallerySwipeHandlers;
  prefersArabicCopy?: boolean;
  onOpenZoom?: () => void;
}

/**
 * Clean Farmison-style sticky gallery: sharp 0px corners, single frame with
 * subtle arrows and counter when multiple images exist, zero thumbnails or badges.
 */
export const FarmisonGallery: React.FC<FarmisonGalleryProps> = ({
  images,
  product,
  isLoading,
  activeIndex,
  setActiveIndex,
  swipeHandlers,
  prefersArabicCopy,
  onOpenZoom,
}) => {
  if (isLoading) {
    return (
      <div className="aspect-[4/3] w-full animate-pulse rounded-none bg-[#F1EFE9]" />
    );
  }

  if (!product || images.length === 0) {
    return (
      <div className="flex aspect-[4/3] w-full items-center justify-center rounded-none bg-[#F1EFE9]">
        <GalleryImageFallback
          productName={product?.name}
          prefersArabicCopy={prefersArabicCopy}
        />
      </div>
    );
  }

  const safeIndex = activeIndex >= 0 && activeIndex < images.length ? activeIndex : 0;
  const activeSrc = images[safeIndex] || images[0]!;
  const hasMultiple = images.length > 1;

  const handlePrev = (event: React.MouseEvent) => {
    event.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = (event: React.MouseEvent) => {
    event.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % images.length);
  };

  return (
    <div className="w-full" style={{ borderRadius: '0px' }}>
      <div
        className="group relative aspect-[4/3] w-full overflow-hidden rounded-none bg-[#F1EFE9]"
        {...(swipeHandlers || {})}
      >
        <button
          type="button"
          onClick={() => onOpenZoom?.()}
          className="block h-full w-full cursor-zoom-in rounded-none border-0 bg-transparent p-0 focus:outline-none"
          aria-label={
            prefersArabicCopy
              ? `عرض صورة ${product?.name || 'المنتج'} بالحجم الكامل`
              : `Zoom ${product?.name || 'product'} image`
          }
        >
          <OptimizedGalleryImage
            source={activeSrc}
            mode="detail"
            fitMode="cover"
            responsiveSizes="(min-width: 1024px) 48vw, 100vw"
            productName={product?.name}
            prefersArabicCopy={prefersArabicCopy}
            alt={
              images.length > 1
                ? `${product?.name || ''} — ${safeIndex + 1}`
                : product?.name || ''
            }
            loading={safeIndex === 0 ? 'eager' : 'lazy'}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.015]"
          />
        </button>

        {hasMultiple ? (
          <>
            <button
              type="button"
              onClick={handlePrev}
              className="hidden md:flex absolute left-3 top-1/2 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-none border border-[#E2DDD3] bg-white/90 text-[#1C2B45] shadow-sm transition-colors hover:bg-white"
              aria-label={prefersArabicCopy ? 'الصورة السابقة' : 'Previous image'}
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="hidden md:flex absolute right-3 top-1/2 -translate-y-1/2 h-10 w-10 items-center justify-center rounded-none border border-[#E2DDD3] bg-white/90 text-[#1C2B45] shadow-sm transition-colors hover:bg-white"
              aria-label={prefersArabicCopy ? 'الصورة التالية' : 'Next image'}
            >
              <ChevronRight className="h-5 w-5" strokeWidth={1.75} />
            </button>
            <span
              dir="ltr"
              className="hidden md:inline-flex pointer-events-none absolute bottom-3 end-3 items-center bg-[#1C2B45]/82 px-2.5 py-1 text-[11px] font-medium tracking-wider text-white tabular-nums"
            >
              {safeIndex + 1} / {images.length}
            </span>
          </>
        ) : null}
      </div>

      {hasMultiple ? (
        <div className="mt-3 flex items-center justify-center gap-2 md:hidden">
          {images.map((_: string, idx: number) => (
            <button
              key={idx}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className="inline-flex h-6 w-6 items-center justify-center"
              aria-label={
                prefersArabicCopy ? `صورة ${idx + 1}` : `Image ${idx + 1}`
              }
            >
              <span
                className={`h-1.5 transition-all ${
                  safeIndex === idx
                    ? 'w-5 bg-[#1C2B45]'
                    : 'w-1.5 bg-[#B4A893]/60'
                }`}
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default FarmisonGallery;
