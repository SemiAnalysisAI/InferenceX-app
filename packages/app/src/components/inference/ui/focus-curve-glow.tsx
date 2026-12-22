'use client';

import { useEffect, useState } from 'react';

import { useUrlState } from '@/hooks/useUrlState';

import { isRunComparisonEntry } from '../utils/comparisonEntry';

const FILTER_ID = 'focus-curve-glow';
const HARDWARE_KEY = /^[\w.-]+$/u;
const RUN_DATE = /^\d{4}-\d{2}-\d{2}$/u;

function focusTargets(
  hwKeys: string[],
  date: string,
  precisions: string[],
): { path: string; label: string } {
  if (!date) {
    const keys = hwKeys.map((hw) => `[data-hw-key="${hw}"]`);
    return { path: keys.join(','), label: keys.join(',') };
  }
  // Comparison charts key each curve by run date: `<date>_<hw>` labels and `<date>_<hw>_<precision>` paths.
  return {
    path: hwKeys
      .flatMap((hw) => precisions.map((prec) => `[class~="roofline-${date}_${hw}_${prec}"]`))
      .join(','),
    label: hwKeys.map((hw) => `[data-graph-id="${date}_${hw}"]`).join(','),
  };
}

/**
 * Makes the curves and line labels of `i_focus` (comma-separated dashboard hardware keys such as
 * `gb200_tokenspeed`) glow in their own color and fades the other curves and labels. With
 * `i_focus_date`, only those systems' curves from that run date glow, as in a before vs after
 * comparison. The label's glow pulses unless the reader prefers reduced motion.
 */
export function FocusCurveGlow() {
  const { getUrlParam, isSaved } = useUrlState();
  const focus = getUrlParam('i_focus');
  const focusDate = getUrlParam('i_focus_date');
  const precision = getUrlParam('i_prec');
  const [pulse, setPulse] = useState<boolean | null>(null);
  useEffect(() => {
    setPulse(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  // Only the saved chart knows its focus on the server. Dashboard links read it after hydration.
  if (!isSaved && pulse === null) return null;
  const hwKeys = (focus ?? '').split(',').filter((key) => HARDWARE_KEY.test(key));
  const date =
    focusDate && (RUN_DATE.test(focusDate) || isRunComparisonEntry(focusDate)) ? focusDate : '';
  const precisions = (precision ?? '').split(',').filter((key) => HARDWARE_KEY.test(key));
  if (hwKeys.length === 0 || (date && precisions.length === 0)) return null;
  const { path, label } = focusTargets(hwKeys, date, precisions);
  return (
    <>
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <filter id={FILTER_ID} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur">
            {pulse && (
              <animate
                attributeName="stdDeviation"
                values="2;7;2"
                dur="1.6s"
                repeatCount="indefinite"
              />
            )}
          </feGaussianBlur>
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </svg>
      <style>
        {`.roofline-path:is(${path}){stroke-width:4px;--canvas-glow:12}` +
          `.roofline-path:not(${path}){stroke-opacity:.65}` +
          `.line-label:is(${label}){filter:url(#${FILTER_ID})}` +
          `.line-label:not(${label}){filter:opacity(.75)}`}
      </style>
    </>
  );
}
