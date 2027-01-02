import { ArrowLeftRight } from 'lucide-react';
import { useState } from 'react';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { Delta } from './BenchmarkDetails';
import { STRINGS } from './benchmark-copy';
import {
  compareAt,
  formatValue,
  percent,
  readingsAt,
  samplingAt,
  speedRanges,
  type Curve,
  type Match,
  type Pair,
  type Reading,
} from './benchmark-data';
import styles from './benchmark.module.css';

function headline({ subject, change }: Match, locale: 'en' | 'zh') {
  if (!change) return STRINGS[locale].tied;
  const direction =
    locale === 'zh' ? (change > 0 ? '领先' : '落后') : change > 0 ? 'leads by' : 'trails by';
  return (
    <>
      {subject.name} {direction} <strong>{percent(Math.abs(change)).slice(1)}</strong>
    </>
  );
}

export function PairSummary({ comparison, prompt }: { comparison: Match | null; prompt: string }) {
  const locale = useLocale();
  if (!comparison) {
    return (
      <div className={styles.verdict}>
        <h2>{STRINGS[locale].outOfRange}</h2>
        <p>{prompt}</p>
      </div>
    );
  }
  return (
    <div
      className={styles.verdict}
      data-lead={comparison.change === 0 ? undefined : comparison.change > 0 ? 'a' : 'b'}
    >
      <h2>{headline(comparison, locale)}</h2>
      <p>
        {STRINGS[locale].vsBase} {comparison.baseline.name} · {prompt}
      </p>
    </div>
  );
}

interface PickerProps {
  selected: Pair | null;
  names: ReadonlyMap<string, string>;
  curves: Curve[];
  speed: number;
  ranked: Reading[];
  units: string;
  onView: (pair: Pair, speed: number) => void;
}

// If this pair is unavailable at the current target, offer the nearest common
// speed explicitly. Do not move the visitor's target as they choose hardware.
function commonSpeed(curves: Curve[], pair: Pair, speed: number) {
  let nearest: number | null = null;
  for (const { min, max } of speedRanges(curves, pair)) {
    const candidate = Math.min(max, Math.max(min, speed));
    if (nearest === null || Math.abs(candidate - speed) < Math.abs(nearest - speed)) {
      nearest = candidate;
    }
  }
  return nearest;
}

export function PairPicker({ selected, names, curves, speed, ranked, units, onView }: PickerProps) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const choices = [...new Set([...ranked.map((row) => row.gpu), ...names.keys()])];
  const [draft, setDraft] = useState<Pair>(
    () => selected ?? { subject: choices[0], baseline: choices[1] },
  );
  const target = commonSpeed(curves, draft, speed);
  const best = target === null ? null : compareAt(readingsAt(curves, target), draft);
  const alternate = target !== null && target !== speed;
  const swapped = { subject: draft.baseline, baseline: draft.subject };
  return (
    <>
      <div className={styles.pairPick}>
        {(['subject', 'baseline'] as const).map((side) => (
          <label key={side} className={side === 'baseline' ? styles.base : undefined}>
            {t[side]}
            <select
              value={draft[side]}
              onChange={(e) => {
                const next = e.currentTarget.value;
                setDraft(next === swapped[side] ? swapped : { ...draft, [side]: next });
                track('inference_benchmark_system_selected', { gpu: next, side });
              }}
            >
              {choices.map((gpu) => (
                <option key={gpu} value={gpu}>
                  {names.get(gpu)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          type="button"
          aria-label={t.switch}
          className={styles.round}
          onClick={() => {
            setDraft(swapped);
            track('inference_benchmark_pair_swapped');
          }}
        >
          <ArrowLeftRight size={19} />
        </button>
      </div>
      <div className={styles.summary} aria-live="polite">
        {best && target !== null ? (
          <>
            {alternate && (
              <p>
                {locale === 'zh'
                  ? `在 ${speed} tok/s/user 下无法对比。最接近的可比速度为 ${target} tok/s/user。`
                  : `No comparison at ${speed}. The closest shared speed is ${target} tok/s/user.`}
              </p>
            )}
            <div className={styles.subHead}>
              <strong>
                {best.subject.name} {t.vs} {best.baseline.name}
              </strong>
              <strong>
                <Delta change={best.change} />
              </strong>
            </div>
            {[best.subject, best.baseline].map((row) => (
              <div key={row.gpu} className={styles.estimate}>
                <span>
                  {row.name} {samplingAt(row, target).preview && <small>{t.preview}</small>}
                </span>
                <span>
                  {formatValue(row.value)} {units}
                </span>
              </div>
            ))}
            <p>{t.evidence}</p>
          </>
        ) : target === null ? (
          t.noOverlap
        ) : (
          t.noPair
        )}
      </div>
      <button
        type="button"
        className={styles.primary}
        disabled={!best}
        onClick={() => {
          if (best && target !== null) onView(draft, target);
        }}
      >
        {alternate
          ? locale === 'zh'
            ? `以 ${target} tok/s/user 对比`
            : `Compare at ${target} tok/s/user`
          : t.view}
      </button>
    </>
  );
}
