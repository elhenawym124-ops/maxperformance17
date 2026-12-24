import React from 'react';
import { cn } from '@/lib/cn';
import { initialOf } from '@/lib/agentPresentation';

export interface CompanyMarkProps {
  name: string;
  logo: string | null;
  className?: string;
}

/** The company's logo; falls back to a petrol tile with the company initial. */
export const CompanyMark: React.FC<CompanyMarkProps> = ({ name, logo, className }) => (
  <span
    className={cn(
      'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-petrol text-on-petrol',
      className,
    )}
    aria-hidden="true"
  >
    {logo ? (
      <img src={logo} alt="" className="size-full object-contain" />
    ) : (
      <span className="text-[13px] font-semibold leading-none">{initialOf(name)}</span>
    )}
  </span>
);
