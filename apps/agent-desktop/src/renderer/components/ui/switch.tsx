import React from 'react';
import { cn } from '@/lib/cn';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}

/** Inline on/off switch (no form semantics needed by the settings rows). */
export const Switch: React.FC<SwitchProps> = ({ checked, onCheckedChange, ariaLabel, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => onCheckedChange(!checked)}
    className={cn(
      'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-border/70 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
      checked ? 'bg-petrol' : 'bg-muted',
    )}
  >
    <span
      className={cn(
        'absolute start-0.5 size-3.5 rounded-full bg-card shadow-sm transition-transform',
        checked && '-translate-x-4',
      )}
    />
  </button>
);
