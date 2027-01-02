import { useId } from 'react';

import { type ChipFamily, DIE_TILES } from './silicon-profile';

const HOUSING = 'M14 6H166L174 14V166L166 174H14L6 166V14Z';
const COLUMNS: Record<ChipFamily, number> = { rubin: 11, blackwell: 8, trainium3: 2, huawei: 7 };
const FINISH = {
  rubin: ['#151b21', '#4b535a', '#272e35', '#5b6269', '#20272e', '#363e46', '#12161b'],
  blackwell: ['#979fa6', '#f3f6f7', '#c0c7cc', '#edf0f2', '#aab1b8', '#cdd2d6', '#939ca3'],
  huawei: ['#373633', '#77746c', '#343534', '#62615e', '#444340', '#77746f', '#363633'],
  trainium3: ['#767c80', '#bfc5c9', '#868c90', '#d2d6d8', '#8e979c', '#bec4c8', '#666e73'],
} as const;

// One recessed land per measured group. Center a partial row so the difference between
// Rubin's two die counts is visible even when the package is drawn at phone size.
function lands(count: number, columns: number, rows: number) {
  const width = 68 / columns;
  const height = 42 / rows;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const size = Math.min(columns, count - row * columns);
    const x = 56.5 + ((index % columns) + (columns - size) / 2) * width;
    const y = 4.5 + row * height;
    return `M${x.toFixed(2)} ${y.toFixed(2)}h${(width - 1).toFixed(2)}v${(height - 1).toFixed(2)}H${x.toFixed(2)}Z`;
  }).join('');
}

/** Top-view schematic. Tiles encode counts, not physical placement or a die photograph. */
export function SiliconPackage({
  hardware,
  description,
  leaders = false,
}: {
  hardware: ChipFamily;
  description: string;
  leaders?: boolean;
}) {
  const id = useId().replaceAll(/[^a-zA-Z0-9_-]/g, '');
  const paint = (key: string) => `url(#${id}-${key})`;
  const counts = DIE_TILES[hardware];
  const columns = COLUMNS[hardware];
  const rows = Math.ceil(Math.max(...counts) / columns);
  const warm = hardware === 'huawei' || hardware === 'trainium3';
  const silver = hardware === 'blackwell' || hardware === 'trainium3';

  return (
    <svg role="img" aria-label={description} viewBox="0 0 180 180" fill="none">
      <defs>
        <linearGradient id={`${id}-case`} x2=".95" y2=".31">
          {FINISH[hardware].map((tone, index, colors) => (
            <stop key={tone} offset={index / (colors.length - 1)} stopColor={tone} />
          ))}
        </linearGradient>
        <linearGradient id={`${id}-edge`} x2=".3" y2="1">
          <stop stopColor="#f9fafb" />
          <stop offset=".27" stopColor="#898f96" />
          <stop offset=".61" stopColor="#e4e8ea" />
          <stop offset="1" stopColor="#626b73" />
        </linearGradient>
        <linearGradient id={`${id}-die`} x2="1" y2=".32">
          <stop stopColor={warm ? '#625a4f' : '#354452'} />
          <stop offset=".23" stopColor={warm ? '#c5bcaf' : '#687b8c'} />
          <stop offset=".37" stopColor={warm ? '#ede7dc' : '#a1b0bd'} />
          <stop offset=".58" stopColor={warm ? '#a5998b' : '#5c7081'} />
          <stop offset=".74" stopColor={warm ? '#706458' : '#334353'} />
          <stop offset="1" stopColor={warm ? '#b7ab9e' : '#758594'} />
        </linearGradient>
        <pattern id={`${id}-etch`} width="7" height="8" patternUnits="userSpaceOnUse">
          <path d="M1 1H6V7H1Z" stroke="white" strokeWidth=".4" opacity=".5" />
          <path d="M2 2V6M4 2V6" stroke="#151b20" opacity=".65" />
        </pattern>
        <g id={`${id}-rail`}>
          <path
            d="M34 15H74M106 15H146"
            stroke="#10171b"
            strokeWidth="5"
            strokeDasharray="1.3 2.7"
            opacity=".7"
          />
          <path
            d="M35 15H75M107 15H147"
            stroke="#e6e9eb"
            strokeWidth="5"
            strokeDasharray="1 3"
            opacity=".85"
          />
          <path
            d="M81 15H91M94 15H98M100 15H101"
            stroke={silver ? '#565e65' : '#b8c0c6'}
            strokeWidth="1.8"
          />
          <path d="M25 15H27M15 25V27" stroke="#c7a56b" strokeWidth="2" />
        </g>
        <g id={`${id}-bank`}>
          <rect width="17" height="109" fill="#49535c" stroke="#8a969f" />
          <path
            d="M4 3V106M9 3V106M14 3V106"
            stroke="#222c34"
            strokeWidth="3"
            strokeDasharray="6 1.5"
          />
          <path d="M2 2H16M2 107H16" stroke="#b7c1c9" />
          {hardware === 'trainium3' ? (
            <path d="M-1 54.5H18" stroke="#101519" strokeWidth="5" />
          ) : (
            hardware !== 'rubin' && (
              <path d="M-1 27H18M-1 54.5H18M-1 82H18" stroke="#101519" strokeWidth="4" />
            )
          )}
        </g>
      </defs>
      <path d={HOUSING} fill="#252b30" transform="translate(0 2)" />
      <path d={HOUSING} fill={paint('case')} stroke="#737c83" />
      <path d="M7 165V14L14 7H166L173 14" stroke={paint('edge')} strokeWidth="1.5" />
      {[0, 90, 180, 270].map((angle) => (
        <use key={angle} href={`#${id}-rail`} transform={`rotate(${angle} 90 90)`} />
      ))}
      <path d="M11 11H22L11 22Z" fill="#c6a878" />
      {[
        [165, 15],
        [165, 165],
        [15, 165],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <circle r="3" stroke={paint('edge')} strokeWidth="1.5" fill="#262c30" />
          <path d="M-1.5 1.5L1.5 -1.5" stroke="#beb59d" strokeWidth="1.2" />
        </g>
      ))}
      <path
        d="M29 23H151L157 29V151L151 157H29L23 151V29Z"
        fill="#343c43"
        stroke={paint('edge')}
        strokeWidth="1.6"
      />
      <path d="M36 28H144M36 152H144" stroke="#c1c9cd" strokeWidth="3" strokeDasharray="1.3 1.9" />
      <rect x="27" y="32" width="126" height="116" fill="#10161b" stroke="#646e76" />
      <use href={`#${id}-bank`} x="31" y="35.5" />
      <use href={`#${id}-bank`} x="132" y="35.5" />
      {counts.map((count, index) => (
        <g
          key={index === 0 ? 'first' : 'second'}
          transform={`translate(0 ${index === 0 ? 35 : 95})`}
        >
          <rect
            x="52"
            width="76"
            height="50"
            fill="#1c252e"
            stroke={paint('edge')}
            strokeWidth="1.5"
          />
          <path d="M54 48V2H126" stroke="#e3e7ea" opacity=".62" />
          <path d={lands(count, columns, rows)} fill={paint('die')} />
          <rect
            x="56"
            y="4"
            width="68"
            height="42"
            fill={paint('etch')}
            opacity={columns > 7 ? '.27' : '.76'}
          />
        </g>
      ))}
      <path d="M61 90H119" stroke="#9aa4aa" strokeWidth="4" strokeDasharray="1.5 2" />
      {leaders &&
        [60, 120].map((y) => (
          <g
            key={y}
            className="max-md:hidden"
            transform={y === 60 ? undefined : 'translate(0 180) scale(1 -1)'}
          >
            <path d="M116 60H132L147 45H180" stroke="white" strokeWidth="3.5" />
            <path d="M116 60H132L147 45H180" stroke="var(--ix-series-b)" strokeWidth="1.5" />
            <circle
              cx="116"
              cy="60"
              r="4.75"
              fill="var(--ix-signal, var(--ix-series-a))"
              stroke="white"
              strokeWidth="2.8"
            />
          </g>
        ))}
    </svg>
  );
}
