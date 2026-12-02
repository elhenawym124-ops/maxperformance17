import React from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import {
  GalleryImageFallback,
  OptimizedGalleryImage,
} from './galleryHelpers';
import type { GallerySwipeHandlers } from './galleryTypes';

export interface WoodMartOrganicGalleryProps {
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
 * WoodMart Organic 1:1 square gallery on a soft #F8F8F8 studio stage
 * with a circular bottom-start lightbox trigger and optional thumbnail strip.
 */
export const WoodMartOrganicGallery: React.FC<WoodMartOrganicGalleryProps> = ({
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
    return <div className="aspect-square w-full animate-pulse bg-[#F8F8F8]" />;
  }

  if (!product || images.length === 0) {
    return (
      <div className="flex aspect-square w-full items-center justify-center bg-[#F8F8F8]">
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
    <div className="flex flex-col gap-3">
      <div
        className="group relative aspect-square w-full overflow-hidden bg-[#F8F8F8]"
        {...(swipeHandlers || {})}
      >
        <button
          type="button"
          onClick={onOpenZoom}
          className="block h-full w-full cursor-zoom-in focus:outline-none"
          aria-label={prefersArabicCopy ? 'تكبير صورة المنتج' : 'Zoom product image'}
        >
          <OptimizedGalleryImage
            source={activeSrc}
            alt={product?.name || (prefersArabicCopy ? 'صورة المنتج' : 'Product image')}
            className="h-full w-full object-contain p-6 transition-transform duration-500 group-hover:scale-[1.03]"
            loading="eager"
          />
        </button>

        {onOpenZoom && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onOpenZoom();
            }}
            aria-label={prefersArabicCopy ? 'عرض الصورة بالحجم الكامل' : 'Click to enlarge'}
            className="absolute bottom-4 start-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#333333] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-colors hover:bg-[#83AC2B] hover:text-white"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        )}

        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label={prefersArabicCopy ? 'الصورة السابقة' : 'Previous image'}
              className="absolute start-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#333333] opacity-0 shadow-sm transition-opacity hover:bg-white group-hover:opacity-100"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label={prefersArabicCopy ? 'الصورة التالية' : 'Next image'}
              className="absolute end-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#333333] opacity-0 shadow-sm transition-opacity hover:bg-white group-hover:opacity-100"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" />
            </button>
          </>
        )}
      </div>

      {hasMultiple && (
        <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5">
          {images.map((img, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={`${img}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`aspect-square overflow-hidden bg-[#F8F8F8] p-1.5 transition-all ${
                  isSelected
                    ? 'ring-2 ring-[#83AC2B]'
                    : 'opacity-70 hover:opacity-100'
                }`}
                aria-label={`${product?.name || 'Product'} ${idx + 1}`}
              >
                <OptimizedGalleryImage
                  source={img}
                  alt={`${product?.name || 'Product'} ${idx + 1}`}
                  className="h-full w-full object-contain"
                  loading="lazy"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
