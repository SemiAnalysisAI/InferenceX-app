import { ArrowRight, ChartLine } from 'lucide-react';
import { useState } from 'react';

import type { BenchmarkApiRow } from '@/lib/benchmarks/benchmark-api-row';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import type { NudgeDefinition, NudgeDismissal } from '@/lib/nudges/types';

interface Point {
  x: number;
  y: number;
}

export async function loadM4Preview(
  signal: AbortSignal,
  storageKey: string,
  dismissal: NudgeDismissal,
) {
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
  // Retire the partner preview when the public CI measurements arrive.
  if (selected.some((r) => r.github_run_id)) return null;

  const curve = (framework: string) =>
    selected
      .filter((r) => r.framework === framework)
      .flatMap((r) => {
        const x = r.headline?.intvty;
        const y = r.metrics?.tput_per_gpu;
        return x && x > 0 && y > 0 && Number.isFinite(x) && Number.isFinite(y) ? [{ x, y }] : [];
      })
      .toSorted((a, b) => a.x - b.x);
  const vllm = selected.some((r) => r.framework === 'dynamo-vllm') ? 'dynamo-vllm' : 'vllm';
  const engines = [
    { name: 'SGLang', key: 'sglang', points: curve('sglang') },
    { name: 'vLLM', key: vllm, points: curve(vllm) },
  ];
  // The two submissions contain six and five measurements. Never advertise a partial import.
  if (engines[0].points.length !== 6 || engines[1].points.length !== 5) return null;
  const definition: NudgeDefinition = {
    id: 'm4-preview',
    scope: 'landing',
    type: 'modal',
    trigger: { type: 'idle' },
    priority: 50,
    storageKey,
    dismissal,
    content: {
      icon: ChartLine,
      title: 'MiniMax M4 Preview',
      titleZh: 'MiniMax M4 官方预览',
      description: 'Switch between SGLang and vLLM to explore their AgentX results on GB300.',
      descriptionZh: '切换 SGLang 和 vLLM，查看两个引擎在 GB300 上的 AgentX 测试结果。',
      centered: true,
      testId: 'm4-preview',
    },
  };
  return { definition, body: <M4Preview engines={engines} /> };
}

function M4Preview({ engines }: { engines: { name: string; key: string; points: Point[] }[] }) {
  const locale = useLocale();
  const zh = locale === 'zh';
  const [index, setIndex] = useState(0);
  const { name, key, points } = engines[index];
  const href = `${localePath(
    '/infx/inference/minimax-m4',
    locale,
  )}?i_seq=agentic-traces&i_prec=fp4&i_metric=y_tpPerGpu&i_xmode=interactivity&i_pctl=p90&i_best=0&i_optimal=0&i_gpus=gb300_${key}`;
  const allPoints = engines.flatMap((engine) => engine.points);
  const maxX = Math.ceil(Math.max(...allPoints.map((p) => p.x)) / 20) * 20;
  const maxY = Math.ceil(Math.max(...allPoints.map((p) => p.y)) / 400) * 400;
  const x = (p: Point) => (100 * p.x) / maxX;
  const y = (p: Point) => 100 - (100 * p.y) / maxY;
  const xTitle = zh ? 'P90 交互速度（词元/秒/用户）' : 'P90 interactivity (tok/s/user)';
  const yTitle = zh ? '单卡总吞吐量（词元/秒）' : 'Total throughput (tok/s/GPU)';
  return (
    <div className="overflow-y-auto px-4 pb-4 sm:px-6 sm:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">AgentX · GB300 · FP4</p>
        <div className="flex rounded-lg bg-muted/40 p-1">
          {engines.map((engine, i) => (
            <button
              type="button"
              key={engine.key}
              aria-pressed={index === i}
              onClick={() => setIndex(i)}
              className="min-h-10 rounded-md px-4 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {engine.name}
            </button>
          ))}
        </div>
      </div>
      <figure className="my-4 text-xs text-muted-foreground" aria-live="polite">
        <figcaption>{yTitle}</figcaption>
        <div className="relative mt-4 mr-4 mb-7 ml-12 h-48 border-b border-l border-border sm:h-60">
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
            <div key={tick}>
              <div
                className="absolute w-full border-t border-border/25"
                style={{ bottom: `${tick * 100}%` }}
              >
                <span className="absolute right-full -translate-y-1/2 pr-2 tabular-nums">
                  {(maxY * tick).toLocaleString('en-US')}
                </span>
              </div>
              <span
                className="absolute top-full mt-2 -translate-x-1/2 tabular-nums"
                style={{ left: `${tick * 100}%` }}
              >
                {maxX * tick}
              </span>
            </div>
          ))}
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute size-full text-brand"
          >
            <polyline
              points={points.map((p) => `${x(p)},${y(p)}`).join(' ')}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((p, i) => (
            <span
              key={i}
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-brand"
              style={{ left: `${x(p)}%`, top: `${y(p)}%` }}
              title={`${p.x.toFixed(1)} tok/s/user · ${p.y.toFixed(1)} tok/s/GPU`}
            >
              <span className="sr-only">
                {name} · {p.x.toFixed(1)} tok/s/user · {p.y.toFixed(1)} tok/s/GPU
              </span>
            </span>
          ))}
        </div>
        <p className="text-center">{xTitle}</p>
      </figure>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="min-w-48 flex-1 text-sm text-muted-foreground">
          {zh
            ? '结果由引擎团队提供。模型开源后，InferenceX 将重新测试。'
            : 'Official preview from the engine teams. InferenceX will retest M4 when the weights are public.'}
        </p>
        <a
          href={href}
          className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background hover:bg-foreground/90 max-sm:w-full"
        >
          {zh ? '查看 M4 结果' : 'Explore M4 results'}{' '}
          <ArrowRight aria-hidden="true" className="size-4" />
        </a>
      </div>
    </div>
  );
}
