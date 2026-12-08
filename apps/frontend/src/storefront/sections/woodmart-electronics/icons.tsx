import React from 'react';

type IconProps = {
  size?: number;
  className?: string;
  strokeWidth?: number;
};

const base = (size = 18, className?: string, strokeWidth = 1.8) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true,
});

export const LaptopIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="2" y="4" width="20" height="13" rx="2" />
    <path d="M2 20h20" />
  </svg>
);

export const PhoneIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="6" y="2" width="12" height="20" rx="2.5" />
    <path d="M11 18h2" />
  </svg>
);

export const HeadphonesIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M3 14v-2a9 9 0 0 1 18 0v2" />
    <rect x="2" y="14" width="4" height="7" rx="1.6" />
    <rect x="18" y="14" width="4" height="7" rx="1.6" />
  </svg>
);

export const GamepadIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M7 8h10a5 5 0 0 1 4.6 7l-1 2.4a2.6 2.6 0 0 1-4.4.8L14 16h-4l-2.2 2.2a2.6 2.6 0 0 1-4.4-.8L2.4 15A5 5 0 0 1 7 8Z" />
    <path d="M7.5 12h3M9 10.5v3" />
    <circle cx="16" cy="11.4" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="17.8" cy="13.4" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

export const ChargerIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M13 2 5 13h6l-1 9 8-11h-6l1-9Z" />
  </svg>
);

export const PowerbankIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="7" y="2" width="10" height="20" rx="2" />
    <path d="M11 6h2M10 10h4M10 14h4" />
  </svg>
);

export const CableIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M9 2v5M15 2v5" />
    <path d="M6 7h12v3a6 6 0 0 1-12 0V7Z" />
    <path d="M12 16v6" />
  </svg>
);

export const CaseIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="6" y="2" width="12" height="20" rx="3" />
    <circle cx="12" cy="9" r="2" />
    <path d="M10 17h4" />
  </svg>
);

export const ScreenIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="5" y="2" width="14" height="20" rx="2" />
    <path d="m9 8 6 8M15 8l-6 8" />
  </svg>
);

export const WatchIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="6" y="6" width="12" height="12" rx="3" />
    <path d="M9 6V2h6v4M9 18v4h6v-4M12 10v3l2 1" />
  </svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="m9 5 7 7-7 7" />
  </svg>
);

export const ChevronLeftIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="m15 5-7 7 7 7" />
  </svg>
);

export const CartIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L21.5 7H6" />
    <circle cx="9.5" cy="20" r="1.4" />
    <circle cx="18" cy="20" r="1.4" />
  </svg>
);

export const HeartIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z" />
  </svg>
);

export const UserIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </svg>
);

export const SearchIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.4-3.4" />
  </svg>
);

export const MenuIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M3 6h18M3 12h18M3 18h18" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none" />
  </svg>
);

export const PinIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11Z" />
    <circle cx="12" cy="10" r="2.5" />
  </svg>
);

export const PhoneCallIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.4 19.4 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2Z" />
  </svg>
);

export const MailIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </svg>
);

export const StarIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2Z" />
  </svg>
);

export const MinusIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M5 12h14" />
  </svg>
);

export const PlusIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const ZoomIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.4-3.4M8 11h6M11 8v6" />
  </svg>
);

export const CompareIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
  </svg>
);

export const TruckIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M3 6h11v11H3zM14 9h4l3 3v5h-7z" />
    <circle cx="7" cy="18.5" r="1.6" />
    <circle cx="17.5" cy="18.5" r="1.6" />
  </svg>
);

export const ShieldIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M12 3 4.5 6v5.5c0 4.5 3.1 7.6 7.5 9.5 4.4-1.9 7.5-5 7.5-9.5V6L12 3Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export const ReturnIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="M3 9a9 9 0 1 1 2.6 8.4" />
    <path d="M3 4v5h5" />
  </svg>
);

export const ShareIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <circle cx="18" cy="5" r="2.6" />
    <circle cx="6" cy="12" r="2.6" />
    <circle cx="18" cy="19" r="2.6" />
    <path d="m8.3 10.7 7.4-4.4M8.3 13.3l7.4 4.4" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ size, className, strokeWidth }) => (
  <svg {...base(size, className, strokeWidth)}>
    <path d="m5 12 4 4 10-10" />
  </svg>
);

export const FacebookIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.5 21v-8h2.7l.4-3.1h-3.1V7.9c0-.9.3-1.5 1.6-1.5h1.7V3.6c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.2H7.5V13h2.7v8h3.3Z" />
  </svg>
);

export const InstagramIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const XIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M17.7 3H21l-7.1 8.1L22 21h-6.6l-5.2-6.6L4.3 21H1l7.6-8.7L1.4 3H8l4.7 6L17.7 3Zm-1.2 16h1.8L6.9 4.8H5L16.5 19Z" />
  </svg>
);

export const YoutubeIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M22 12s0-3.2-.4-4.7a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.5A2.5 2.5 0 0 0 2.4 7.3C2 8.8 2 12 2 12s0 3.2.4 4.7a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.5a2.5 2.5 0 0 0 1.8-1.8C22 15.2 22 12 22 12ZM10 15.5v-7l6 3.5-6 3.5Z" />
  </svg>
);
