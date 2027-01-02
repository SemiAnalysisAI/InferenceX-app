import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ticks } from 'd3';
import { Check, ChevronDown } from 'lucide-react';
import { useLocale } from '@/lib/i18n/use-locale';
import { STRINGS } from './benchmark-copy';
import { coveredStep } from './benchmark-scale';
import type { ComparisonReadout } from './comparison-readout';
import styles from './BenchmarkReadout.module.css';

interface Props {
  target: number;
  committed: number;
  ranges: ComparisonReadout['ranges'];
  paired: boolean;
  onSpeed: (speed: number, commit: boolean) => void;
}

const rangeKeys = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

// Pointer values are absolute. Rounding a gap in the direction of the last
// move would alternate between its two ends during a single, continuous drag.
export function nearestSpeed(value: number, ranges: Props['ranges']) {
  let best = ranges[0].min;
  for (const { min, max } of ranges) {
    if (value < min) return min - value < value - best ? min : best;
    if (value <= max) return value;
    best = max;
  }
  return best;
}

/** Exact entry and a native slider share the same whole-speed intervals. A pointer
 * can preview estimates, but only its release updates the saved selection. */
export function TargetSpeed({ target, committed, ranges, paired, onSpeed }: Props) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const hint = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const pointer = useRef<{ id: number; value: number; cancelled?: boolean } | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const editing = draft !== null;
  const min = ranges[0].min;
  const max = ranges.at(-1)!.max;
  const valid =
    draft !== null &&
    /^\d+$/.test(draft) &&
    ranges.some((r) => r.min <= Number(draft) && Number(draft) <= r.max);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (editing) {
      field.current?.focus({ preventScroll: true });
      field.current?.select();
      // A blur fires before the tapped target gets its click. Collapsing the
      // scale on blur would move the Chart/Table tabs out from under a finger.
      const dismiss = (event: MouseEvent) => {
        if (event.target instanceof Node && !editor.current?.contains(event.target)) setDraft(null);
      };
      document.addEventListener('click', dismiss, true);
      return () => document.removeEventListener('click', dismiss, true);
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus({ preventScroll: true });
    }
  }, [editing]);

  // Losing capture can send the release to another element. Once the pointer
  // is up, assistive input without a preceding keydown must work again.
  useLayoutEffect(() => {
    const release = (event: PointerEvent) => {
      if (pointer.current?.cancelled && pointer.current.id === event.pointerId) {
        pointer.current = null;
      }
    };
    document.addEventListener('pointerup', release, true);
    document.addEventListener('pointercancel', release, true);
    return () => {
      document.removeEventListener('pointerup', release, true);
      document.removeEventListener('pointercancel', release, true);
    };
  }, []);

  function finish(apply: boolean) {
    restoreFocus.current = true;
    setDraft(null);
    if (apply && valid) onSpeed(Number(draft), true);
  }

  function endDrag(id: number | undefined, cancel = false) {
    if (!pointer.current || pointer.current.id !== id) return;
    const { value, cancelled } = pointer.current;
    pointer.current = null;
    if (cancelled) return;
    if (editing) setDraft(String(cancel ? committed : value));
    onSpeed(cancel ? committed : value, true);
  }

  function cancelPreview() {
    // A native range can emit changes after Escape or blur, right up until
    // pointerup. Do not mistake the remainder of the drag for keyboard input.
    if (!pointer.current || pointer.current.cancelled) return;
    pointer.current.cancelled = true;
    if (editing) setDraft(String(committed));
    onSpeed(committed, true);
  }

  const speed = (
    <>
      P90 <strong>{target}</strong> tok/s/user
    </>
  );
  if (min === max) return <span className={styles.speed}>{speed}</span>;
  const description = ranges
    .map(({ min: lo, max: hi }) => (lo === hi ? String(lo) : `${lo}–${hi}`))
    .join(locale === 'zh' ? '、' : ', ');
  const marks = ticks(min, max, 5).filter(
    (tick) =>
      Number.isInteger(tick) &&
      tick > min &&
      tick < max &&
      ranges.some(({ min: lo, max: hi }) => tick >= lo && tick <= hi),
  );

  return (
    <div
      ref={editor}
      className={styles.editor}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && (editing || pointer.current)) {
          event.preventDefault();
          event.stopPropagation();
          cancelPreview();
          if (editing) finish(false);
        } else if (event.key === 'Enter' && editing) {
          event.preventDefault();
          if (valid) finish(true);
        }
      }}
    >
      {editing ? (
        <div className={styles.entry}>
          <span>P90</span>
          <input
            ref={field}
            type="text"
            inputMode="numeric"
            enterKeyHint="done"
            value={draft}
            aria-label={`${t.speed} (tok/s/user)`}
            aria-describedby={hint}
            aria-invalid={!valid}
            onChange={(e) => setDraft(e.currentTarget.value)}
          />
          <span>tok/s/user</span>
          <button
            type="button"
            aria-label={t.apply}
            disabled={!valid}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => finish(true)}
          >
            <Check size={16} aria-hidden />
          </button>
        </div>
      ) : (
        <button
          className={styles.speed}
          type="button"
          ref={trigger}
          aria-label={`${t.target} · P90 ${target} tok/s/user`}
          title={t.target}
          onClick={() => setDraft(String(committed))}
        >
          <span>{speed}</span>
          <ChevronDown size={14} aria-hidden />
        </button>
      )}
      <div className={styles.scale} data-open={editing}>
        <span aria-hidden>{min}</span>
        <div className={styles.track}>
          <span className={styles.intervals} aria-hidden>
            {ranges.map(({ min: lo, max: hi }) => (
              <span
                key={lo}
                style={{
                  left: `${((lo - min) / (max - min)) * 100}%`,
                  width: `${((hi - lo) / (max - min)) * 100}%`,
                }}
              />
            ))}
            {marks.map((tick) => (
              <i key={tick} style={{ left: `${((tick - min) / (max - min)) * 100}%` }}>
                <span>{tick}</span>
              </i>
            ))}
          </span>
          <input
            type="range"
            min={min}
            max={max}
            step={1}
            value={target}
            aria-label={t.speed}
            aria-valuetext={`${target} tok/s/user`}
            aria-describedby={hint}
            onPointerDown={(e) => {
              if (e.button === 0 && (!pointer.current || pointer.current.cancelled)) {
                pointer.current = { id: e.pointerId, value: committed };
              }
            }}
            onKeyDown={(event) => {
              if (pointer.current?.cancelled && rangeKeys.has(event.key)) pointer.current = null;
            }}
            onChange={(e) => {
              if (pointer.current?.cancelled) return;
              const value = e.currentTarget.valueAsNumber;
              const next = pointer.current
                ? nearestSpeed(value, ranges)
                : coveredStep(value, committed, min, max, ranges);
              if (pointer.current) pointer.current.value = next;
              if (editing) setDraft(String(next));
              onSpeed(next, pointer.current === null);
            }}
            onPointerUp={(e) => endDrag(e.pointerId)}
            onPointerCancel={(e) => endDrag(e.pointerId, true)}
            onLostPointerCapture={(e) => {
              if (pointer.current?.id === e.pointerId) cancelPreview();
            }}
            onBlur={cancelPreview}
          />
        </div>
        <span aria-hidden>{max}</span>
      </div>
      <span className={editing && !valid ? styles.hint : 'sr-only'} id={hint}>
        {t.speedHelp} {paired ? t.commonRange : t.range} {description}
      </span>
    </div>
  );
}
