import React from "react";

export const OceanwpStoreStars: React.FC<{
  rating: number;
  className?: string;
}> = ({ rating, className = "stars" }) => {
  const rounded = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  if (!rounded) return null;
  return (
    <span className={`${className} ows-stars`.trim()} role="img" aria-label={`Rated ${rounded} out of 5`}>
      {Array.from({ length: 5 }, (_, index) => (
        <svg key={index} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5L2.6 9.4l6.5-.9L12 2.6Z"
            fill={index < rounded ? "#ffb606" : "#d9d9d9"}
            stroke="none"
          />
        </svg>
      ))}
    </span>
  );
};
