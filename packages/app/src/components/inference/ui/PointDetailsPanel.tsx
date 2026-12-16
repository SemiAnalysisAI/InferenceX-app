'use client';

import type * as React from 'react';

import { ChartPointDetails } from '@/components/ui/chart-point-details';
import type { PointDetailAction, PointDetails } from '@/components/inference/utils/tooltipUtils';
import { track } from '@/lib/analytics/analytics';
import { usePowerXSurface } from './powerx-surface';

interface PointDetailsPanelProps {
  details: PointDetails;
  color: string;
  onClose: () => void;
  onAction?: (action: PointDetailAction, event: React.MouseEvent<HTMLElement>) => void;
}

export function PointDetailsPanel({ details, color, onClose, onAction }: PointDetailsPanelProps) {
  const powerX = usePowerXSurface();
  const links = details.links.map((link) => ({
    ...link,
    external: link.action === 'run',
    label: powerX && link.action === 'run' ? 'GitHub ↗' : link.label,
    secondary: powerX && ['view-charts', 'view-logs', 'reproduce'].includes(link.action),
  }));
  return (
    <ChartPointDetails
      className={powerX ? 'powerx-run bg-card p-3 wrap-anywhere' : undefined}
      pointKey={details.html}
      title={details.title}
      subtitle={details.subtitle}
      color={color}
      date={details.date}
      warning={details.unofficial}
      metrics={[]}
      links={links}
      onClose={onClose}
      onAction={onAction}
    >
      <div
        className="inferencex-pinned-tooltip"
        onClickCapture={({ target }) => {
          if (target instanceof HTMLElement && target.matches('[data-run-config] > summary')) {
            track('powerx_run_configuration_toggled', {
              enabled: !target.parentElement?.hasAttribute('open'),
            });
          }
        }}
        dangerouslySetInnerHTML={{ __html: details.html }}
      />
    </ChartPointDetails>
  );
}
