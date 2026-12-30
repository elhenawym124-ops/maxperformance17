import React, { useId } from "react";

interface SketchTextProps {
  text: string;
  /** 0 is a loose pencil scribble, 1 a clean solid shape. */
  finish: number;
  /** One colour, or one per letter for Latin words. */
  colors: string[];
  fontSize: number;
  width: number;
  height: number;
  className?: string;
}

const between = (from: number, to: number, at: number) => from + (to - from) * at;
const HATCH = [
  [0.35, 1, 1],
  [0.95, 0.55, 0.75],
  [1.5, 0.9, 1],
  [2.15, 0.5, 0.7],
  [2.6, 0.8, 0.95],
] as const;

/**
 * Lettering drawn like coloured pencil: an uneven outline, hatched inside. The closer
 * `finish` is to 1 the steadier the hand. Decorative: the caller gives the readable text.
 */
export const SketchText: React.FC<SketchTextProps> = ({
  text,
  finish,
  colors,
  fontSize,
  width,
  height,
  className,
}) => {
  const id = useId().replace(/:/g, "");
  const scale = fontSize / 100;
  // Arabic letters must stay joined, so only Latin text is split into coloured letters.
  const letters = /^[\x20-\x7e]+$/.test(text) ? [...text] : [text];
  const colorAt = (index: number) => colors[index % colors.length] ?? "currentColor";
  const base = {
    x: width / 2,
    y: height / 2 + fontSize * 0.33,
    fontSize,
    textAnchor: "middle" as const,
    strokeLinejoin: "round" as const,
  };
  const svg = { viewBox: `0 0 ${width} ${height}`, className, "aria-hidden": true as const };

  if (finish >= 1) {
    return (
      <svg {...svg}>
        <text {...base}>
          {letters.map((letter, index) => (
            <tspan key={index} style={{ fill: colorAt(index) }}>
              {letter}
            </tspan>
          ))}
        </text>
      </svg>
    );
  }

  const gap = between(8.5, 3.6, finish) * scale;
  const stroke = between(2.2, 2.3, finish) * scale;
  const wobble = between(9, 1.2, finish) * scale;
  const outline = (strokeWidth: number) => (
    <text {...base} className="sk-line" paintOrder="stroke" strokeWidth={strokeWidth}>
      {letters.map((letter, index) => (
        <tspan key={index} style={{ stroke: colorAt(index) }}>
          {letter}
        </tspan>
      ))}
    </text>
  );
  const rough = (name: string, seed: number, amount: number) => (
    <filter id={`${id}${name}`} x="-8%" y="-8%" width="116%" height="116%">
      <feTurbulence type="fractalNoise" baseFrequency={0.022 / scale} numOctaves={2} seed={seed} />
      <feDisplacementMap in="SourceGraphic" scale={amount} xChannelSelector="R" yChannelSelector="G" />
    </filter>
  );

  return (
    <svg {...svg}>
      <defs>
        {colors.map((color, index) => (
          <pattern
            key={index}
            id={`${id}p${index}`}
            width={gap * 3}
            height={10}
            patternUnits="userSpaceOnUse"
            patternTransform={`rotate(${40 + index * 4})`}
          >
            {HATCH.map(([at, weight, opacity]) => (
              <rect
                key={at}
                x={gap * at}
                y={-1}
                width={stroke * weight}
                height={12}
                opacity={opacity}
                style={{ fill: color }}
              />
            ))}
          </pattern>
        ))}
        {rough("a", 3, wobble)}
        {rough("b", 11, wobble * 1.7)}
      </defs>
      <g filter={`url(#${id}b)`} opacity={between(0.7, 0.35, finish)}>
        {outline(2.6 * scale)}
      </g>
      <g filter={`url(#${id}a)`}>
        {outline(5 * scale)}
        <text {...base} className="sk-fill">
          {letters.map((letter, index) => (
            <tspan key={index} fill={`url(#${id}p${index % colors.length})`}>
              {letter}
            </tspan>
          ))}
        </text>
      </g>
    </svg>
  );
};
