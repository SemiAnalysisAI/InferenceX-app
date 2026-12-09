'use client';

import { QueryClientContext } from '@tanstack/react-query';
import { Check, Copy } from 'lucide-react';
import type * as React from 'react';
import { useContext, useEffect, useRef, useState } from 'react';

import type { ReproduceEntryPoint } from '@/components/inference/reproduce/ReproduceDrawer';
import type { InferenceData } from '@/components/inference/types';
import type { PointDetailAction, PointDetails } from '@/components/inference/utils/tooltipUtils';
import { Button } from '@/components/ui/button';
import { ChartPointDetails } from '@/components/ui/chart-point-details';
import { track } from '@/lib/analytics/analytics';
import { readJsonResponse } from '@/lib/api/gzip-json-response';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { useLocale } from '@/lib/i18n/use-locale';
import { buildAgentDeployInstructions } from '@/lib/reproduce/agent-deploy-instructions';
import type { ReproducePayload } from '@/lib/reproduce/reproduce-payload';

const REPRODUCE_STALE_TIME_MS = 5 * 60 * 1000;
const COPIED_RESET_MS = 2500;

const STRINGS = {
  en: {
    copyAgentInstructions: 'Copy agent instructions to deploy this config',
    copiedAgentInstructions: 'Copied agent instructions',
    copyFailed: 'Could not copy to clipboard.',
  },
  zh: {
    copyAgentInstructions: '复制 Agent 部署指令',
    copiedAgentInstructions: '已复制 Agent 部署指令',
    copyFailed: '无法复制到剪贴板。',
  },
} as const;

async function fetchReproducePayload(
  id: number,
  signal?: AbortSignal,
): Promise<ReproducePayload | null> {
  const res = await fetch(`/api/v1/reproduce?id=${id}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`reproduce ${res.status}`);
  return (await readJsonResponse(res)) as ReproducePayload;
}

interface CopyAgentDeployButtonProps {
  point: InferenceData;
  source?: ReproduceEntryPoint;
}

function CopyAgentDeployButton({ point, source = 'scatter' }: CopyAgentDeployButtonProps) {
  const t = STRINGS[useLocale()];
  const queryClient = useContext(QueryClientContext);
  const persistedId = isPersistedBenchmarkId(point.id) ? point.id : null;
  const [payload, setPayload] = useState<ReproducePayload | null>(() =>
    persistedId !== null && queryClient
      ? (queryClient.getQueryData<ReproducePayload | null>(['reproduce', persistedId]) ?? null)
      : null,
  );
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setStatus('idle');
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (persistedId === null) {
      setPayload(null);
      return;
    }
    const cached = queryClient?.getQueryData<ReproducePayload | null>(['reproduce', persistedId]);
    setPayload(cached ?? null);
    const controller = new AbortController();
    let active = true;
    const load = queryClient
      ? queryClient.fetchQuery({
          queryKey: ['reproduce', persistedId] as const,
          queryFn: ({ signal }) => fetchReproducePayload(persistedId, signal),
          staleTime: REPRODUCE_STALE_TIME_MS,
        })
      : fetchReproducePayload(persistedId, controller.signal);

    load
      .then((data) => {
        if (active) setPayload(data ?? null);
      })
      .catch(() => {
        // Fallback to point-only instructions if the reproduce record cannot be prefetched.
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [persistedId, queryClient]);

  useEffect(
    () => () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    },
    [],
  );

  const handleCopy = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const resolvedPayload =
      payload ??
      (persistedId !== null && queryClient
        ? (queryClient.getQueryData<ReproducePayload | null>(['reproduce', persistedId]) ?? null)
        : null);
    const origin = typeof window === 'undefined' ? undefined : window.location.origin;
    const instructions = buildAgentDeployInstructions({
      point,
      payload: resolvedPayload,
      origin,
    });
    try {
      await navigator.clipboard.writeText(instructions);
      setStatus('copied');
      track('inference_agent_deploy_instructions_copied', {
        source,
        id: point.id,
        gpu: String(point.hwKey),
        framework: point.framework,
        overlay: persistedId === null,
      });
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setStatus('idle'), COPIED_RESET_MS);
    } catch {
      setStatus('failed');
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="2xs"
      data-action="copy-agent-instructions"
      data-testid="point-details-copy-agent-instructions"
      title={status === 'failed' ? t.copyFailed : undefined}
      className={
        status === 'failed'
          ? 'h-auto min-h-7 w-full justify-center border-destructive/30 py-1 text-center whitespace-normal leading-snug text-destructive'
          : 'h-auto min-h-7 w-full justify-center py-1 text-center whitespace-normal leading-snug'
      }
      onClick={handleCopy}
    >
      {status === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">
        {status === 'copied' ? t.copiedAgentInstructions : t.copyAgentInstructions}
      </span>
    </Button>
  );
}

interface PointDetailsPanelProps {
  details: PointDetails;
  color: string;
  point?: InferenceData;
  source?: ReproduceEntryPoint;
  onClose: () => void;
  onAction?: (action: PointDetailAction, event: React.MouseEvent<HTMLElement>) => void;
}

export function PointDetailsPanel({
  details,
  color,
  point,
  source,
  onClose,
  onAction,
}: PointDetailsPanelProps) {
  return (
    <ChartPointDetails
      title={details.title}
      subtitle={details.subtitle}
      color={color}
      date={details.date}
      warning={details.unofficial}
      metrics={[]}
      links={details.links.map((link) => ({ ...link, external: link.action === 'run' }))}
      extraActions={point ? <CopyAgentDeployButton point={point} source={source} /> : undefined}
      onClose={onClose}
      onAction={onAction}
    >
      <div
        className="inferencex-pinned-tooltip"
        dangerouslySetInnerHTML={{ __html: details.html }}
      />
    </ChartPointDetails>
  );
}
