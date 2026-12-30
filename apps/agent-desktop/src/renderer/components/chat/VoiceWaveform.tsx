import React from 'react';

export interface VoiceWaveformProps {
  levels: number[];
}

/** Compact real-time microphone amplitude bars displayed during active voice dictation. */
export const VoiceWaveform: React.FC<VoiceWaveformProps> = ({ levels }) => (
  <span aria-hidden="true" className="inline-flex h-5 items-center gap-[2px] px-1">
    {levels.map((level, idx) => {
      const pct = Math.max(18, Math.min(100, Math.round(level * 100)));
      return (
        <span
          key={idx}
          style={{ height: `${pct}%` }}
          className="w-[3px] rounded-full bg-petrol transition-[height] duration-75 motion-reduce:transition-none"
        />
      );
    })}
  </span>
);
