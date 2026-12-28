import { LogoImage, ModelLogo } from '@/components/ui/model-logo';
import type { BenchmarkApiRow } from '@/lib/benchmarks/benchmark-api-row';
import { Model } from '@/lib/catalog/data-mappings';
import { isZhPathname, localePath } from '@/lib/i18n/i18n';
import type { NudgeDefinition, NudgeDismissal } from '@/lib/nudges/types';

function MiniMaxIcon({ className }: { className?: string }) {
  return <ModelLogo model={Model.MiniMax_M4} className={className} />;
}

function openPreview(engine: 'sglang' | 'vllm') {
  const locale = isZhPathname(window.location.pathname) ? 'zh' : 'en';
  window.location.href = localePath(
    `/infx/inference/minimax-m4?g_engine=${engine}&i_seq=agentic-traces&i_prec=fp4`,
    locale,
  );
}

export async function loadM4Preview(
  signal: AbortSignal,
  storageKey: string,
  dismissal: NudgeDismissal,
): Promise<NudgeDefinition | null> {
  signal.throwIfAborted();
  const response = await fetch('/api/v1/benchmarks?model=MiniMax-M4', {
    signal,
    redirect: 'error',
  });
  if (!response.ok) return null;
  const rows: BenchmarkApiRow[] = await response.json();
  const selected = rows.filter(
    (r) =>
      r.model === 'minimaxm4' &&
      r.hardware === 'gb300' &&
      r.precision === 'fp4' &&
      r.benchmark_type === 'agentic_traces',
  );
  // Only announce the two complete partner submissions, before public CI replaces them.
  if (
    selected.some(
      (r) => r.github_run_id || (r.headline?.intvty ?? 0) <= 0 || !(r.metrics?.tput_per_gpu > 0),
    )
  )
    return null;
  const sglang = selected.filter((r) => r.framework === 'sglang');
  const vllm = selected.filter((r) => r.framework === 'dynamo-vllm' || r.framework === 'vllm');
  if (sglang.length !== 6 || vllm.length !== 5) return null;

  return {
    id: 'm4-preview',
    type: 'modal',
    trigger: { type: 'idle' },
    dismissal,
    storageKey,
    priority: 50,
    scope: 'landing',
    content: {
      icon: MiniMaxIcon,
      title: 'MiniMax M4 Official Preview',
      titleZh: 'MiniMax M4 官方预览',
      description: 'AgentX Preview Submissions on GB300',
      descriptionZh: 'GB300 上的 AgentX 预览结果',
      testId: 'm4-preview',
      centered: true,
      badge: 'New',
      badgeZh: '最新',
      hideDismissButton: true,
      primaryAction: {
        label: 'SGLang',
        icon: <LogoImage logo="sglang-mark.svg" />,
        onClick: () => openPreview('sglang'),
      },
      secondaryAction: {
        label: 'vLLM',
        icon: <LogoImage logo="vllm.svg" />,
        onClick: () => openPreview('vllm'),
      },
    },
  };
}
