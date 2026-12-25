import React from 'react';
import { cn } from '@/lib/cn';
import { faceOf } from '@/lib/agentFace';

export type Mood = 'ready' | 'busy' | 'waiting' | 'off';

const petals = [0, 60, 120, 180, 240, 300].map((degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return <circle key={degrees} cx={20 + 9.6 * Math.sin(angle)} cy={20 - 9.6 * Math.cos(angle)} r="8.2" />;
});

/** Silhouettes on a 40x40 board. A thick stroke in the same colour rounds the corners. */
const SHAPES: Array<{ body: React.ReactNode; eyesAt: number }> = [
  { body: <circle cx="20" cy="20" r="17.5" />, eyesAt: 18.5 },
  { body: <rect x="4" y="4" width="32" height="32" rx="9" />, eyesAt: 18 },
  { body: <path d="M20 5.5 32.5 12.8v14.4L20 34.5 7.5 27.2V12.8Z" strokeWidth="5" />, eyesAt: 19 },
  { body: <path d="M20 2.5c5 7.5 14.5 12.5 14.5 21a14.5 14.5 0 0 1-29 0C5.5 15 15 10 20 2.5Z" />, eyesAt: 23.5 },
  { body: <path d="M6 33V20a14 14 0 0 1 28 0v13Z" strokeWidth="5" />, eyesAt: 19 },
  { body: <path d="M20 9 32 30H8Z" strokeWidth="11" />, eyesAt: 25 },
  { body: <rect x="1.5" y="8.5" width="37" height="23" rx="11.5" />, eyesAt: 19 },
  { body: <>{petals}<circle cx="20" cy="20" r="11" /></>, eyesAt: 19 },
];

export interface AgentFaceProps {
  agent: { id: string; role?: string | null };
  /** Pixels. */
  size?: number;
  mood?: Mood;
  className?: string;
}

/** An agent at a glance: its own shape and colour, and eyes that show what it is doing. Decorative: say the name beside it. */
export const AgentFace: React.FC<AgentFaceProps> = ({ agent, size = 36, mood = 'ready', className }) => {
  const { shape, hue } = faceOf(agent);
  const { body, eyesAt } = SHAPES[shape];
  const off = mood === 'off';
  return (
    <svg
      aria-hidden="true"
      data-mood={mood}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className={cn('shrink-0', off && 'opacity-50 grayscale', className)}
    >
      <g style={{ fill: `var(--face-${hue + 1})`, stroke: `var(--face-${hue + 1})` }} strokeWidth="0" strokeLinejoin="round">
        {body}
      </g>
      {/* A delay of its own, or the whole team blinks at once. */}
      <g className="face-eyes" data-mood={mood} style={{ fill: 'var(--face-ink)', animationDelay: mood === 'busy' ? undefined : `${-0.7 * hue}s` }}>
        {[14.2, 25.8].map((x) =>
          off ? (
            <rect key={x} x={x - 3.2} y={eyesAt} width="6.4" height="2" rx="1" />
          ) : mood === 'waiting' ? (
            <circle key={x} cx={x} cy={eyesAt} r="4.1" />
          ) : (
            <rect key={x} x={x - 2.4} y={eyesAt - 4.3} width="4.8" height="8.6" rx="2.4" />
          ),
        )}
      </g>
    </svg>
  );
};
