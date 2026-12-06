import React, { useEffect } from 'react';
import type { ProductGalleryController } from './useProductGalleryController';
import { isMarketplaceThemePreview } from '../../preview/previewContext';

const VIRTUAL_POSITIONS = ['50% 8%', '50% 40%', '50% 72%', '30% 50%'];

export const ImpactShowroomGallery: React.FC<{ ctrl: ProductGalleryController }> = ({ ctrl }) => {
  const images = ctrl.images.length > 0 ? ctrl.images : [''];
  const isPreview = isMarketplaceThemePreview();
  const isVirtual = isPreview && images.length === 1;
  const displayImages = isVirtual ? [images[0], images[0], images[0], images[0]] : images;
  const activeIndex = Math.min(ctrl.activeIndex, displayImages.length - 1);
  const activeImage = displayImages[activeIndex];
  const activePosition = isVirtual ? VIRTUAL_POSITIONS[activeIndex] : 'center';

  useEffect(() => {
    const handleSelect = (event: Event) => {
      const index = (event as CustomEvent<{ index?: number }>).detail?.index;
      if (typeof index === 'number' && index >= 0 && index < displayImages.length) {
        ctrl.setActiveIndex(index);
      }
    };
    window.addEventListener('impact-gallery-select', handleSelect);
    return () => window.removeEventListener('impact-gallery-select', handleSelect);
  }, [ctrl, displayImages.length]);

  return (
    <div className="impact-gallery">
      <div className="impact-gallery-thumbs" role="tablist" aria-label="Product images">
        {displayImages.map((image, index) => (
          <button
            key={`${image}-${index}`}
            type="button"
            role="tab"
            aria-selected={index === activeIndex}
            className={`impact-gallery-thumb ${index === activeIndex ? 'is-active' : ''}`}
            onClick={() => ctrl.setActiveIndex(index)}
          >
            <img
              src={image}
              alt=""
              loading="lazy"
              style={isVirtual ? { objectPosition: VIRTUAL_POSITIONS[index] } : undefined}
            />
          </button>
        ))}
      </div>

      <div className="impact-gallery-main">
        {activeImage ? (
          <img
            src={activeImage}
            alt={ctrl.product?.name || 'Product image'}
            loading="eager"
            className="impact-gallery-image"
            style={{ objectPosition: activePosition }}
          />
        ) : null}
        {!isVirtual ? (
          <button
            type="button"
            className="impact-gallery-zoom"
            onClick={() => ctrl.setIsZoomOpen(true)}
            aria-label="تكبير الصورة"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m16.5 16.5 4 4" />
              <path d="M11 8v6M8 11h6" />
            </svg>
          </button>
        ) : null}
      </div>
    </div>
  );
};
