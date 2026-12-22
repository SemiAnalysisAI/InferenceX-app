'use client';

import { createContext, lazy, Suspense, useContext, useId, useMemo, useState } from 'react';
import { useLocale } from '@/lib/i18n/use-locale';
import { computeLegendSelection } from '@/lib/shared/toggle-set';

const ChartLegend = lazy(() => import('@/components/ui/chart-legend'));

interface Entry {
  key: string;
  label: string;
  color: string;
}

export function useSeriesControls() {
  const [selection, select] = useState<{ scope: string; keys: Set<string> }>();
  const [expanded, setExpanded] = useState(true);
  const [tooltips, setTooltips] = useState(true);
  return { selection, select, expanded, setExpanded, tooltips, setTooltips };
}

export const SeriesControls = createContext<ReturnType<typeof useSeriesControls> | null>(null);

export function useSeriesLegend(entries: Entry[], lines: boolean) {
  const local = useSeriesControls();
  const controls = useContext(SeriesControls) ?? local;
  const { selection, select } = controls;
  const [hover, setHover] = useState<string | null>(null);
  const all = useMemo(() => new Set(entries.map((entry) => entry.key)), [entries]);
  const scope = JSON.stringify([...all]);
  const active = selection?.scope === scope ? selection.keys : all;
  const highlighted = hover !== null && active.has(hover) ? hover : null;
  const choose = (keys: Set<string>) => {
    setHover(null);
    select(keys.size === all.size ? undefined : { scope, keys });
  };
  const legend =
    entries.length > 1 ? (
      <Suspense fallback={null}>
        <SeriesLegend
          entries={entries}
          lines={lines}
          controls={controls}
          active={active}
          highlighted={highlighted}
          setHover={setHover}
          choose={choose}
          all={all}
        />
      </Suspense>
    ) : undefined;
  return { active, highlighted, legend, ...controls, tooltips: !legend || controls.tooltips };
}

function SeriesLegend({
  entries,
  lines,
  controls,
  active,
  highlighted,
  setHover,
  choose,
  all,
}: {
  entries: Entry[];
  lines: boolean;
  controls: ReturnType<typeof useSeriesControls>;
  active: Set<string>;
  highlighted: string | null;
  setHover: (key: string | null) => void;
  choose: (keys: Set<string>) => void;
  all: Set<string>;
}) {
  const id = useId();
  const locale = useLocale();
  return (
    <ChartLegend
      variant="sidebar"
      isLegendExpanded={controls.expanded}
      onExpandedChange={controls.setExpanded}
      legendItems={entries.map(({ key, color, label }) => ({
        idScope: id,
        name: key,
        color,
        label,
        lineDasharray: lines ? 'none' : undefined,
        isActive: active.has(key),
        isHighlighted: highlighted === key,
        onClick: () => choose(computeLegendSelection(active, key, all)),
      }))}
      onItemHover={setHover}
      onItemHoverEnd={() => setHover(null)}
      onItemRemove={(key) => choose(computeLegendSelection(active, key, all, true))}
      reset={{ id: `${id}-reset`, disabled: active.size === all.size, onClick: () => choose(all) }}
      switches={[
        {
          id: `${id}-tooltips`,
          label: locale === 'zh' ? '悬停提示' : 'Tooltips',
          checked: controls.tooltips,
          onCheckedChange: controls.setTooltips,
        },
      ]}
    />
  );
}
