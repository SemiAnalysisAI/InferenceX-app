'use client';

import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChartButtons } from '@/components/ui/chart-buttons';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import styles from '../../ubenchx.module.css';
import { useTrainium3Theme } from '../use-trainium3-theme';
import { Trn3Select } from '../Trn3Select';
import {
  SYSTOLIC_ROLE_CLASSES,
  SYSTOLIC_ROLE_COLORS,
  SYSTOLIC_ROLE_STYLE,
  SYSTOLIC_ROLES,
  SYSTOLIC_TOKENS,
  systolicRoleColors,
} from './colors';
import {
  INITIAL_PLAYER,
  playerReducer,
  SYSTOLIC_PLAY_INTERVAL_MS,
  type SystolicSelection,
} from './player';
import { SYSTOLIC_ARRAY_COLUMNS, SYSTOLIC_ARRAY_MODELS, type SystolicColumns } from './result';
import { SystolicArrayDiagram } from './SystolicArrayDiagram';

const TEST = 'systolic-array';
const ID = 'trainium3-systolic-array';

/** The shared Button draws no focus indicator of its own. */
const FOCUS_RING = 'focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Arrow keys step the model unless focus is in a control that uses them itself. A closed select
 * is not one: its trigger only opens on the up and down keys.
 */
const KEYS_BELONG_TO =
  'input, textarea, select, [contenteditable], [role="textbox"], [role="listbox"], [role="menu"], [role="dialog"], [role="slider"], [role="tablist"], [role="radiogroup"]';

const STRINGS = {
  en: {
    aria: 'Trainium3 Tensor Engine systolic array model: one matrix multiply, step by step',
    title: 'Systolic array model of the Tensor Engine: z = {xt} @ y, step by step',
    subtitle: (n: number, steps: number) =>
      `4 × 4 weight-stationary array · K = 4, M = 4, N = ${n} · ${steps} MultiplyMoving cycles · an explanatory model, not a measurement`,
    columns: 'Moving columns (N)',
    columnsTooltip:
      'How many columns the moving matrix y has. The array stays 4 × 4, and one matmul takes N + K + M − 2 = N + 6 cycles.',
    columnsOption: (n: number, steps: number) => `N = ${n} (${steps} cycles)`,
    diagram: {
      aria: 'Systolic array diagram',
      description:
        '4 × 4 weight-stationary systolic array. The stationary x transposed loads into the array, a skewed queue of y values streams in from the left, outputs accumulate down column i and are written into row i of the PSUM matrix.',
      stationaryTitle: 'Stationary {xt} (K×M)',
      movingTitle: 'Moving y (K×N)',
      psumTitle: 'PSUM z (M×N)',
      psumGroup: 'PSUM outputs. Choose one to isolate it.',
      legend: {
        x: '{xt} (i,k), stationary',
        y: 'y (k,j), moving',
        z: 'z (i,j), output',
      },
      output: (i: number, j: number, terms: number, total: number) =>
        `z ${i},${j}: ${terms} of ${total} products${terms === total ? ', written to PSUM' : ''}`,
      isolateHint: 'Click to isolate this output',
    },
    reset: 'Reset',
    back: 'Back',
    next: 'Next',
    play: 'Play',
    pause: 'Pause',
    showAll: 'Show all',
    cycle: (cycle: string, last: number) => `Cycle: ${cycle}/${last}`,
    step: (instruction: string) => `${instruction}. `,
    scrollHint: 'Scroll the drawing sideways to see the whole array.',
  },
  zh: {
    aria: 'Trainium3 Tensor Engine 脉动阵列模型：逐步演示一次矩阵乘法',
    title: 'Tensor Engine 的脉动阵列模型：逐步演示 z = {xt} @ y',
    subtitle: (n: number, steps: number) =>
      `4 × 4 weight-stationary 阵列 · K = 4，M = 4，N = ${n} · ${steps} 个 MultiplyMoving 周期 · 示意模型，并非实测数据`,
    columns: 'moving 列数（N）',
    columnsTooltip:
      'moving 矩阵 y 的列数。阵列保持 4 × 4 不变，一次矩阵乘法需要 N + K + M − 2 = N + 6 个周期。',
    columnsOption: (n: number, steps: number) => `N = ${n}（${steps} 个周期）`,
    diagram: {
      aria: '脉动阵列示意图',
      description:
        '4 × 4 的 weight-stationary 脉动阵列。转置后的 stationary 矩阵 x 载入阵列，错位排列的 y 队列从左侧流入，输出沿第 i 列向下累加，并写入 PSUM 矩阵的第 i 行。',
      stationaryTitle: 'stationary 矩阵 {xt}（K×M）',
      movingTitle: 'moving 矩阵 y（K×N）',
      psumTitle: 'PSUM z（M×N）',
      psumGroup: 'PSUM 输出。选择其中一个可单独查看。',
      legend: {
        x: '{xt}（i,k），stationary',
        y: 'y（k,j），moving',
        z: 'z（i,j），输出',
      },
      output: (i: number, j: number, terms: number, total: number) =>
        `z ${i},${j}：已累加 ${terms}/${total} 个乘积${terms === total ? '，已写入 PSUM' : ''}`,
      isolateHint: '点击可单独查看该输出',
    },
    reset: '重置',
    back: '上一步',
    next: '下一步',
    play: '播放',
    pause: '暂停',
    showAll: '显示全部',
    cycle: (cycle: string, last: number) => `周期：${cycle}/${last}`,
    step: (instruction: string) => `${instruction}。`,
    scrollHint: '左右滑动可查看整个阵列。',
  },
} as const;

/** x with a raised T, for running text. */
const X_TRANSPOSED = (
  <>
    x<sup>T</sup>
  </>
);

/** A template with each `{xt}` set as x with a raised T. */
function fill(template: string): ReactNode {
  return template.split('{xt}').map((part, index) => (
    // eslint-disable-next-line react/no-array-index-key -- the parts of one fixed template
    <Fragment key={index}>
      {index > 0 && X_TRANSPOSED}
      {part}
    </Fragment>
  ));
}

export function SystolicArrayContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const colors = SYSTOLIC_ROLE_COLORS;
  const roleColors = systolicRoleColors(useTrainium3Theme());
  // A PNG export keeps no stylesheet, so the theme's role colours go inline on its container.
  const exportStyle = Object.fromEntries(
    SYSTOLIC_ROLES.flatMap((role) =>
      SYSTOLIC_TOKENS.map((token) => [`--systolic-${role}-${token}`, roleColors[role][token]]),
    ),
  ) as CSSProperties;
  const [player, dispatch] = useReducer(playerReducer, INITIAL_PLAYER);
  const { n, step, direction, tick, playing, selection } = player;

  const model = SYSTOLIC_ARRAY_MODELS[n];
  const frame = model.schedule[step];
  const previous = direction === 0 ? null : model.schedule[step - direction];
  const cycleText = t.cycle(
    frame.cycle === null ? '–' : String(frame.cycle),
    model.schedule.at(-1)!.cycle!,
  );

  // The drawing keeps a readable minimum size, so a narrow screen scrolls it sideways.
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageScrolls, setStageScrolls] = useState(false);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    // Observing reports the size once straight away, and again whenever the stage is resized.
    const observer = new ResizeObserver(() =>
      setStageScrolls(stage.scrollWidth > stage.clientWidth),
    );
    observer.observe(stage);
    return () => observer.disconnect();
  }, [n]);

  useEffect(() => {
    if (!playing) return;
    // A step key or button reads `step` from the last render, so a played frame must commit
    // before the next input event can run.
    const timer = window.setInterval(
      () => flushSync(() => dispatch({ type: 'advance' })),
      SYSTOLIC_PLAY_INTERVAL_MS,
    );
    return () => window.clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest(KEYS_BELONG_TO)) return;
      if (event.key === 'ArrowRight') {
        dispatch({ type: 'go', to: step + 1 });
        track('ubenchx_systolic_stepped', { test: TEST, action: 'key_next' });
      } else if (event.key === 'ArrowLeft') {
        dispatch({ type: 'go', to: step - 1 });
        track('ubenchx_systolic_stepped', { test: TEST, action: 'key_back' });
      } else if (event.key === 'Escape' && selection !== null) {
        dispatch({ type: 'pick', cell: null });
        track('ubenchx_systolic_output_cleared', { test: TEST, action: 'key_escape' });
      } else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step, selection]);

  const go = (to: number, action: string) => {
    dispatch({ type: 'go', to });
    track('ubenchx_systolic_stepped', { test: TEST, action });
  };
  const pick = (cell: SystolicSelection) => {
    dispatch({ type: 'pick', cell });
    track('ubenchx_systolic_output_selected', { test: TEST, row: cell.i, column: cell.j });
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <Trn3Select
            id="trainium3-systolic-columns"
            label={t.columns}
            tooltip={t.columnsTooltip}
            value={String(n)}
            options={SYSTOLIC_ARRAY_COLUMNS.map((value) => ({
              value: String(value),
              label: t.columnsOption(value, SYSTOLIC_ARRAY_MODELS[value].steps),
            }))}
            onChange={(value) => dispatch({ type: 'columns', n: Number(value) as SystolicColumns })}
            test={TEST}
            control="columns"
          />
        }
      />

      <section className={styles.result}>
        <figure className="relative min-w-0">
          <Card
            className={`relative ${SYSTOLIC_ROLE_CLASSES}`}
            style={SYSTOLIC_ROLE_STYLE as CSSProperties}
          >
            <ChartButtons
              chartId={ID}
              analyticsPrefix="ubenchx"
              hideZoomReset
              hidePngAspectRatio
              exportFileName={`InferenceX_${ID}_n${model.n}`}
              className="md:absolute md:z-10 md:mb-0"
            />
            <div id={ID} data-export-width="live" className="min-w-0">
              <figcaption className="md:pr-24">
                <Heading as="h2" level="card">
                  {fill(t.title)}
                  <HeadingQualifier>{t.subtitle(model.n, model.steps)}</HeadingQualifier>
                </Heading>
              </figcaption>

              <div
                ref={stageRef}
                className="mt-4 overflow-x-auto"
                data-testid="systolic-stage"
                // A PNG export unrolls a drawing that scrolls. One that fits keeps the card's width.
                data-chart-scroll={stageScrolls || undefined}
              >
                <SystolicArrayDiagram
                  model={model}
                  frame={frame}
                  previous={previous}
                  direction={direction}
                  tick={tick}
                  selection={selection}
                  onPick={pick}
                  colors={colors}
                  labels={t.diagram}
                />
              </div>
              {stageScrolls && (
                <p
                  className="no-export mt-1 text-xs text-muted-foreground"
                  data-testid="systolic-scroll-hint"
                >
                  {t.scrollHint}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3 [&_button]:shadow-none">
                {/* A PNG export leaves out the playback buttons and keeps the cycle counter. */}
                <div className="no-export contents">
                  <Button
                    variant="outline"
                    size="sm"
                    className={FOCUS_RING}
                    data-testid="systolic-reset"
                    onClick={() => go(0, 'reset')}
                  >
                    <RotateCcw aria-hidden="true" />
                    {t.reset}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={FOCUS_RING}
                    data-testid="systolic-back"
                    onClick={() => go(step - 1, 'back')}
                  >
                    <ChevronLeft aria-hidden="true" />
                    {t.back}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={FOCUS_RING}
                    data-testid="systolic-next"
                    onClick={() => go(step + 1, 'next')}
                  >
                    {t.next}
                    <ChevronRight aria-hidden="true" />
                  </Button>
                  <Button
                    variant="brand"
                    size="sm"
                    className={FOCUS_RING}
                    data-testid="systolic-play"
                    aria-pressed={playing}
                    onClick={() => {
                      dispatch({ type: 'toggle-play' });
                      track('ubenchx_systolic_play_toggled', { test: TEST, enabled: !playing });
                    }}
                  >
                    {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                    {playing ? t.pause : t.play}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className={FOCUS_RING}
                    data-testid="systolic-show-all"
                    disabled={selection === null}
                    onClick={() => {
                      dispatch({ type: 'pick', cell: null });
                      track('ubenchx_systolic_output_cleared', { test: TEST, action: 'show_all' });
                    }}
                  >
                    {t.showAll}
                  </Button>
                </div>
                {/*
                The live region that announces a step. The card has no text under its controls, so
                the instruction of the step is read out only: the empty array and LoadStationary
                show the same cycle counter, and the name is what tells them apart.
              */}
                <span
                  role="status"
                  aria-live="polite"
                  className="ml-auto text-sm font-medium tabular-nums"
                  data-testid="systolic-status"
                >
                  {frame.phase !== 'empty' && (
                    <span className="sr-only" data-testid="systolic-step">
                      {t.step(frame.phase)}
                    </span>
                  )}
                  <span data-testid="systolic-cycle">{cycleText}</span>
                </span>
              </div>
              <div className="max-h-0 overflow-hidden" aria-hidden="true">
                <div id={`${ID}-export`} className="p-4" style={exportStyle} />
              </div>
            </div>
          </Card>
        </figure>
      </section>
    </div>
  );
}
