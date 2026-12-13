'use client';

import { useEffect, useState } from 'react';

import { useUrlState } from '@/hooks/useUrlState';

const FILTER_ID = 'focus-curve-glow';
const HARDWARE_KEY = /^[\w.-]+$/u;

/**
 * Makes the curve and line label of `i_focus` (a dashboard hardware key such as
 * `gb200_tokenspeed`) glow in their own color and fades the other curves and labels. The label's
 * glow pulses unless the reader prefers reduced motion.
 */
export function FocusCurveGlow() {
  const { getUrlParam } = useUrlState();
  const focus = getUrlParam('i_focus');
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    setPulse(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  if (!focus || !HARDWARE_KEY.test(focus)) return null;
  const target = `[data-hw-key="${focus}"]`;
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
        {`.roofline-path${target}{stroke-width:4px;--canvas-glow:12}` +
          `.roofline-path:not(${target}){stroke-opacity:.3}` +
          `.line-label${target}{filter:url(#${FILTER_ID})}` +
          `.line-label[data-visible="1"]:not(${target}){opacity:.45!important}`}
      </style>
    </>
  );
}
