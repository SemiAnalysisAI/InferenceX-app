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

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { Trn3Select } from '../Trn3Select';
import {
  SYSTOLIC_ROLE_CLASSES,
  SYSTOLIC_ROLE_COLORS,
  SYSTOLIC_ROLE_STYLE,
  type SystolicRole,
  type SystolicRoleColor,
} from './colors';
import { systolicOutputTimeline, type SystolicFrame, type SystolicModel } from './model';
import {
  INITIAL_PLAYER,
  playerReducer,
  SYSTOLIC_PLAY_INTERVAL_MS,
  type SystolicSelection,
} from './player';
import { SYSTOLIC_ARRAY_COLUMNS, SYSTOLIC_ARRAY_MODELS, type SystolicColumns } from './result';
import { SystolicArrayDiagram } from './SystolicArrayDiagram';

const TEST = 'systolic-array';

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
    hint: 'Step with the buttons or the ← and → keys. Click a z cell to isolate one output; Esc shows everything again.',
    scrollHint: 'Scroll the drawing sideways to see the whole array.',
    listSeparator: ', ',
    readout: {
      empty:
        'The array is empty. x (K×M) and y (K×N) both sit in SBUF with k on the partition axis. The next step loads x as the stationary matrix.',
      load: 'Stored element x[k,i], read as {x}, drops into the PE at array row k, column i and stays there. The {y} queue on the left is skewed: row k starts k slots further back.',
      multiply:
        'The PE at row k, column i does {z} += {x} · {y}: i from the PE’s column, k from its row, j from the y passing through.',
      entered: 'Entered this cycle: {values}.',
      draining: 'No new y is entering; the remaining values are draining through.',
      written: 'Written to PSUM this cycle:',
      none: 'Nothing reaches PSUM yet; the sums are still moving down.',
      isolating: 'Isolating {z}',
      isolatingRest:
        ' = row {i} of {xt} · column {j} of y. Needed: {xcolumn}, parked in array column {i}, and {ycolumn}, whose element {y} rides row k from the queue across to column {i}.',
      xColumn: (i: number) => `x column ${i}`,
      yColumn: (j: number) => `y column ${j}`,
      row: 'row {k}: + {x}·{y} ({status})',
      status: { done: 'done', now: 'now', upcoming: 'upcoming' },
      jump: (cycle: number) => `cycle ${cycle}`,
      writtenAt: 'Written to PSUM row {i}, column {j} at the end of cycle {cycle}.',
      writtenDone: ' (written)',
    },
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
    hint: '用按钮或 ← → 键逐步查看。点击某个 z 单元格可单独查看该输出，按 Esc 恢复显示全部。',
    scrollHint: '左右滑动可查看整个阵列。',
    listSeparator: '、',
    readout: {
      empty:
        '阵列为空。x（K×M）和 y（K×N）都存放在 SBUF 中，k 位于 partition 轴上。下一步将 x 作为 stationary 矩阵载入。',
      load: '存储的元素 x[k,i]（读作 {x}）落入阵列第 k 行、第 i 列的 PE，并一直留在那里。左侧的 {y} 队列错位排列：第 k 行的起点比第 0 行靠后 k 个位置。',
      multiply:
        '第 k 行、第 i 列的 PE 执行 {z} += {x} · {y}：i 取自 PE 所在的列，k 取自所在的行，j 取自正在经过的 y。',
      entered: '本周期进入阵列：{values}。',
      draining: '没有新的 y 进入，剩余的值正在流出阵列。',
      written: '本周期写入 PSUM：',
      none: '还没有结果到达 PSUM，部分和仍在向下传递。',
      isolating: '单独查看 {z}',
      isolatingRest:
        ' = {xt} 的第 {i} 行 · y 的第 {j} 列。需要：{xcolumn}（停放在阵列第 {i} 列），以及 {ycolumn}，其元素 {y} 从队列出发，沿第 k 行传到第 {i} 列。',
      xColumn: (i: number) => `x 的第 ${i} 列`,
      yColumn: (j: number) => `y 的第 ${j} 列`,
      row: '第 {k} 行：+ {x}·{y}（{status}）',
      status: { done: '已完成', now: '进行中', upcoming: '未开始' },
      jump: (cycle: number) => `周期 ${cycle}`,
      writtenAt: '在周期 {cycle} 结束时写入 PSUM 的第 {i} 行、第 {j} 列。',
      writtenDone: '（已写入）',
    },
  },
} as const;

type Copy = (typeof STRINGS)[keyof typeof STRINGS];
type RoleColors = Record<SystolicRole, SystolicRoleColor>;

/** x with a raised T, for running text. */
const X_TRANSPOSED = (
  <>
    x<sup>T</sup>
  </>
);

/** Replaces each `{name}` of a template by the node given for it. */
function fill(template: string, slots: Record<string, ReactNode> = {}): ReactNode {
  return template.split(/(?<slot>\{[a-z]+\})/u).map((part, index) => {
    const name = /^\{(?<name>[a-z]+)\}$/u.exec(part)?.groups?.name;
    let node: ReactNode = part;
    if (name === 'xt') node = X_TRANSPOSED;
    else if (name !== undefined) node = slots[name];
    return (
      // eslint-disable-next-line react/no-array-index-key -- the parts of one fixed template
      <Fragment key={index}>{node}</Fragment>
    );
  });
}

/** Nodes joined by a separator, as one line of running text. */
function join(nodes: ReactNode[], separator: string): ReactNode {
  return nodes.map((node, index) => (
    // eslint-disable-next-line react/no-array-index-key -- a list rebuilt for every frame
    <Fragment key={index}>
      {index > 0 && separator}
      {node}
    </Fragment>
  ));
}

/** A matrix element in running text, in its role's ink: x with a raised T, then its indices. */
function Term({
  role,
  colors,
  indices,
  children,
}: {
  role: SystolicRole;
  colors: RoleColors;
  /** Subscript: digits for one element, letters for the general one. */
  indices?: string;
  children?: ReactNode;
}) {
  return (
    <span className="font-medium whitespace-nowrap" style={{ color: colors[role].ink }}>
      {children ?? (role === 'x' ? X_TRANSPOSED : role)}
      {indices !== undefined && <sub>{indices}</sub>}
    </span>
  );
}

function Readout({
  model,
  frame,
  selection,
  colors,
  t,
  onJump,
}: {
  model: SystolicModel;
  frame: SystolicFrame;
  selection: SystolicSelection | null;
  colors: RoleColors;
  t: Copy;
  onJump: (step: number) => void;
}) {
  const text = t.readout;
  const x = (i: number | string, k: number | string) => (
    <Term role="x" colors={colors} indices={`${i}${k}`} />
  );
  const y = (k: number | string, j: number | string) => (
    <Term role="y" colors={colors} indices={`${k}${j}`} />
  );
  const z = (i: number | string, j: number | string) => (
    <Term role="z" colors={colors} indices={`${i}${j}`} />
  );
  if (selection !== null) {
    const { i, j } = selection;
    const timeline = systolicOutputTimeline(model, i, j);
    return (
      <>
        <p>
          <span className="font-medium text-foreground">
            {fill(text.isolating, { z: z(i, j) })}
          </span>
          {fill(text.isolatingRest, {
            i,
            j,
            xcolumn: (
              <Term role="x" colors={colors}>
                {text.xColumn(i)}
              </Term>
            ),
            ycolumn: (
              <Term role="y" colors={colors}>
                {text.yColumn(j)}
              </Term>
            ),
            y: y('k', j),
          })}
        </p>
        <ul className="space-y-1">
          {timeline.products.map((product) => {
            const status =
              frame.step > product.step ? 'done' : frame.step === product.step ? 'now' : 'upcoming';
            return (
              <li
                key={product.k}
                className="flex flex-wrap items-center gap-x-2"
                data-testid={`systolic-term-${product.k}`}
                data-status={status}
              >
                <Button
                  variant="outline"
                  size="2xs"
                  className={FOCUS_RING}
                  data-testid={`systolic-jump-${product.k}`}
                  onClick={() => onJump(product.step)}
                >
                  {text.jump(product.cycle)}
                </Button>
                <span className={status === 'now' ? 'font-medium text-foreground' : undefined}>
                  {fill(text.row, {
                    k: product.k,
                    x: x(i, product.k),
                    y: y(product.k, j),
                    status: text.status[status],
                  })}
                </span>
              </li>
            );
          })}
        </ul>
        <p>
          {fill(text.writtenAt, { i, j, cycle: timeline.written.cycle })}
          {frame.step >= timeline.written.step && text.writtenDone}
        </p>
      </>
    );
  }

  if (frame.phase === 'empty') return <p>{text.empty}</p>;
  if (frame.phase === 'LoadStationary')
    return (
      <p>
        {fill(text.load, {
          x: x('i', 'k'),
          y: <Term role="y" colors={colors} />,
        })}
      </p>
    );
  return (
    <>
      <p>{fill(text.multiply, { z: z('i', 'j'), x: x('i', 'k'), y: y('k', 'j') })}</p>
      <p>
        {frame.entering.length > 0
          ? fill(text.entered, {
              values: join(
                frame.entering.map((value) => y(value.k, value.j)),
                t.listSeparator,
              ),
            })
          : text.draining}
      </p>
      {frame.written.length > 0 ? (
        <>
          <p className="font-medium text-foreground">{text.written}</p>
          <ul>
            {frame.written.map(({ i, j }) => (
              <li key={`${i}-${j}`} data-testid={`systolic-written-${i}-${j}`}>
                {z(i, j)}
                {' = '}
                {join(
                  systolicOutputTimeline(model, i, j).products.map((product) => (
                    <>
                      {x(i, product.k)}·{y(product.k, j)}
                    </>
                  )),
                  ' + ',
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>{text.none}</p>
      )}
    </>
  );
}

export function SystolicArrayContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const colors = SYSTOLIC_ROLE_COLORS;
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
    const timer = window.setInterval(
      () => dispatch({ type: 'advance' }),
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

      <section>
        <figure className="relative min-w-0">
          <Card className={SYSTOLIC_ROLE_CLASSES} style={SYSTOLIC_ROLE_STYLE as CSSProperties}>
            <figcaption>
              <Heading as="h2" level="card">
                {fill(t.title)}
                <HeadingQualifier>{t.subtitle(model.n, model.steps)}</HeadingQualifier>
              </Heading>
            </figcaption>

            <div ref={stageRef} className="mt-4 overflow-x-auto" data-testid="systolic-stage">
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
              <p className="mt-1 text-xs text-muted-foreground" data-testid="systolic-scroll-hint">
                {t.scrollHint}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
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
                variant="outline"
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
              <span
                className="ml-1 text-sm text-muted-foreground tabular-nums"
                data-testid="systolic-cycle"
              >
                {cycleText}
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground" data-testid="systolic-hint">
              {t.hint}
            </p>

            <div
              role="status"
              aria-live="polite"
              className="mt-3 min-h-48 space-y-1 rounded-lg border border-border/30 bg-muted/10 px-4 py-3 text-sm leading-6 text-muted-foreground"
              data-testid="systolic-readout"
            >
              <p className="sr-only">{cycleText}</p>
              <Readout
                model={model}
                frame={frame}
                selection={selection}
                colors={colors}
                t={t}
                onJump={(to) => go(to, 'jump')}
              />
            </div>
          </Card>
        </figure>
      </section>
    </div>
  );
}
