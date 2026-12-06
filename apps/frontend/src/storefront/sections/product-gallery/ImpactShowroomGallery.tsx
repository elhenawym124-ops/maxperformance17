import React from 'react';
import type { ProductGalleryController } from './useProductGalleryController';

export const ImpactShowroomGallery: React.FC<{ ctrl: ProductGalleryController }> = ({ ctrl }) => {
  const images = ctrl.images.length > 0 ? ctrl.images : [''];
  const activeIndex = Math.min(ctrl.activeIndex, images.length - 1);
  const activeImage = images[activeIndex];

  return (
    <div className="impact-gallery">
      <div className="impact-gallery-thumbs" role="tablist" aria-label="Product images">
        {images.map((image, index) => (
          <button
            key={`${image}-${index}`}
            type="button"
            role="tab"
            aria-selected={index === activeIndex}
            className={`impact-gallery-thumb ${index === activeIndex ? 'is-active' : ''}`}
            onClick={() => ctrl.setActiveIndex(index)}
          >
            <img src={image} alt="" loading="lazy" />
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
          />
        ) : null}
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
      </div>
    </div>
  );
};
