import React, { useState } from 'react';
import { Clock } from 'lucide-react';

import { CatchUpSheet } from './CatchUpSheet';

export interface CatchUpLauncherProps {
  /** Called after a send run finishes so the page can refresh its list. */
  onDone?: () => void;
  className?: string;
  /** Icon-only when false (headers), labelled pill when true. */
  showLabel?: boolean;
  label?: string;
}

/**
 * "ردود الفائت" entry point shared by every chat surface.
 * The backlog itself lives in CatchUpSheet; this only owns the open state.
 */
export const CatchUpLauncher: React.FC<CatchUpLauncherProps> = ({
  onDone,
  className = '',
  showLabel = false,
  label = 'ردود الفائت',
}) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
      >
        <Clock className="size-4" aria-hidden="true" />
        {showLabel ? <span className="ms-1 text-xs font-medium">{label}</span> : null}
      </button>

      <CatchUpSheet open={open} onClose={() => setOpen(false)} onDone={onDone} />
    </>
  );
};

export default CatchUpLauncher;
