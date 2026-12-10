'use client';

import { Bot, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { InferenceData } from '@/components/inference/types';
import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import { isPersistedBenchmarkId } from '@/lib/benchmarks/benchmark-id';
import { useLocale } from '@/lib/i18n/use-locale';
import type { ReproducePayload } from '@/lib/reproduce/reproduce-payload';

import type { ReproduceEntryPoint } from './ReproduceDrawer';

const STRINGS = {
  en: {
    copy: 'Copy agent instructions to deploy',
    copied: 'Copied agent instructions',
    failed: 'Could not copy to clipboard.',
  },
  zh: {
    copy: '复制 Agent 部署指令',
    copied: '已复制 Agent 部署指令',
    failed: '无法复制到剪贴板。',
  },
} as const;

const STATUS_RESET_MS = 2000;

interface CopyAgentInstructionsButtonProps {
  point: InferenceData;
  /** The drawer's reproduce record: undefined while loading, null when none is stored. */
  payload: ReproducePayload | null | undefined;
  source: ReproduceEntryPoint;
}

/**
 * Copies a Markdown prompt a coding agent can follow to deploy this point's configuration.
 * Persisted points wait for the drawer's reproduce record so the prompt carries the recorded
 * launch, routes, and sources; overlays have none and copy from the point alone.
 */
/**
 * Safari allows a clipboard write only while the click's user activation lasts, so the write must
 * start before the lazily loaded template resolves: `ClipboardItem` accepts the pending text.
 */
async function writeClipboard(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard.write === 'function') {
    const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
    return;
  }
  await navigator.clipboard.writeText(await text);
}

export function CopyAgentInstructionsButton({
  point,
  payload,
  source,
}: CopyAgentInstructionsButtonProps) {
  const t = STRINGS[useLocale()];
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persisted = isPersistedBenchmarkId(point.id);
  const loading = persisted && payload === undefined;

  useEffect(() => {
    setStatus('idle');
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, [point]);

  const copy = async () => {
    try {
      // The template is only needed on copy, so keep it out of the chart's first-load JS.
      const text = import('@/lib/reproduce/agent-deploy-instructions').then(
        ({ buildAgentDeployInstructions }) =>
          buildAgentDeployInstructions({
            point,
            payload: payload ?? null,
            origin: window.location.origin,
          }),
      );
      await writeClipboard(text);
      setStatus('copied');
      track('inference_agent_deploy_instructions_copied', {
        source,
        id: point.id,
        gpu: String(point.hwKey),
        framework: point.framework,
        overlay: !persisted,
      });
    } catch {
      setStatus('failed');
    }
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setStatus('idle'), STATUS_RESET_MS);
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      disabled={loading}
      data-testid="reproduce-copy-agent-instructions"
      title={status === 'failed' ? t.failed : undefined}
      className={status === 'failed' ? 'border-destructive/30 text-destructive' : undefined}
      onClick={copy}
    >
      {status === 'copied' ? <Check aria-hidden="true" /> : <Bot aria-hidden="true" />}
      <span aria-live="polite">
        {status === 'copied' ? t.copied : status === 'failed' ? t.failed : t.copy}
      </span>
    </Button>
  );
}
