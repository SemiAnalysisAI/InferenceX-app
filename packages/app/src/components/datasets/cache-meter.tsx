import { SEG } from './trace-palette';
import styles from './trace.module.css';

/** A scaled companion to an already labelled cache hit percentage. */
export function CacheMeter({ fraction }: { fraction?: number }) {
  if (fraction === undefined || !Number.isFinite(fraction) || fraction < 0 || fraction > 1)
    return null;
  return (
    <span aria-hidden="true" className="relative flex h-2 overflow-hidden rounded-xs">
      <span
        className={styles.cache}
        style={{ width: `${100 * fraction}%`, backgroundColor: SEG.cached }}
      />
      <span className={styles.prefill} style={{ flex: 1, backgroundColor: SEG.uncached }} />
    </span>
  );
}
