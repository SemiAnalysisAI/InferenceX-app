import type { CSSProperties } from 'react';

type LeafShape = 'maple' | 'oval' | 'snowflake';

interface Leaf {
  shape: LeafShape;
  left: number;
  size: number;
  duration: number;
  delay: number;
  sway: number;
  rest: number;
  color: string;
  desktopOnly?: boolean;
}

const LEAVES: readonly Leaf[] = [
  {
    shape: 'maple',
    left: 18,
    size: 32,
    duration: 14,
    delay: -2,
    sway: 18,
    rest: 14,
    color: '#c2410c',
  },
  {
    shape: 'oval',
    left: 62,
    size: 23,
    duration: 17,
    delay: -9,
    sway: 14,
    rest: 33,
    color: '#d97706',
  },
  {
    shape: 'maple',
    left: 40,
    size: 38,
    duration: 19,
    delay: -14,
    sway: 22,
    rest: 55,
    color: '#b91c1c',
  },
  {
    shape: 'oval',
    left: 10,
    size: 26,
    duration: 15,
    delay: -6,
    sway: 16,
    rest: 76,
    color: '#ca8a04',
  },
  {
    shape: 'maple',
    left: 74,
    size: 26,
    duration: 16,
    delay: -11,
    sway: 12,
    rest: 88,
    color: '#ea580c',
    desktopOnly: true,
  },
  {
    shape: 'oval',
    left: 34,
    size: 20,
    duration: 21,
    delay: -17,
    sway: 20,
    rest: 44,
    color: '#9a3412',
    desktopOnly: true,
  },
  {
    shape: 'maple',
    left: 55,
    size: 29,
    duration: 18,
    delay: -4,
    sway: 16,
    rest: 66,
    color: '#d97706',
    desktopOnly: true,
  },
  {
    shape: 'maple',
    left: 22,
    size: 28,
    duration: 20,
    delay: -12,
    sway: 18,
    rest: 6,
    color: '#c2410c',
    desktopOnly: true,
  },
  {
    shape: 'oval',
    left: 82,
    size: 22,
    duration: 13,
    delay: -8,
    sway: 10,
    rest: 22,
    color: '#b45309',
    desktopOnly: true,
  },
];

const MAPLE_PATH =
  'M12 1l1.5 4.5 2.5-1-.5 4.5 4-2.5-.5 3 4 .5-3 3 1 1.5-5 1 .5 2.5-4-1.5V23h-1v-6.5l-4 1.5.5-2.5-5-1 1-1.5-3-3 4-.5-.5-3 4 2.5L8 4.5l2.5 1z';
const OVAL_PATH =
  'M12 2C7 6 4.5 10 5 14.5c.5 4 3.5 6.5 7 7.5 3.5-1 6.5-3.5 7-7.5C19.5 10 17 6 12 2z';

function LeafGlyph({ shape, color }: { shape: LeafShape; color: string }) {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" focusable="false">
      {shape === 'snowflake' ? (
        <path
          d="M12 2v20M3.34 7l17.32 10M3.34 17L20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3.57 10.6l4.1-1.1-1.1-4.1M17.43 18.6l-1.1-4.1 4.1-1.1M6.57 18.6l1.1-4.1-4.1-1.1M20.43 10.6l-4.1-1.1 1.1-4.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path d={shape === 'maple' ? MAPLE_PATH : OVAL_PATH} fill={color} />
      )}
      {shape === 'oval' && (
        <path d="M12 4.5V23" stroke="rgba(0,0,0,0.25)" strokeWidth="0.9" fill="none" />
      )}
    </svg>
  );
}

export function AutumnLeaves({ shape }: { shape?: LeafShape }) {
  return (
    <div aria-hidden="true" data-testid="autumn-leaves" className="autumn-leaves">
      {LEAVES.map((leaf, i) => (
        <span
          key={i}
          data-testid="autumn-leaf"
          className={leaf.desktopOnly ? 'autumn-leaf hidden sm:block' : 'autumn-leaf'}
          style={
            {
              '--leaf-left': `${leaf.left}%`,
              '--leaf-size': `${leaf.size}px`,
              '--leaf-duration': `${leaf.duration}s`,
              '--leaf-delay': `${leaf.delay}s`,
              '--leaf-sway': `${leaf.sway}px`,
              '--leaf-rest': `${leaf.rest}%`,
            } as CSSProperties
          }
        >
          <span className="autumn-leaf-sway">
            <LeafGlyph shape={shape ?? leaf.shape} color={leaf.color} />
          </span>
        </span>
      ))}
    </div>
  );
}
