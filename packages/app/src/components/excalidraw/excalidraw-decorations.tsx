'use client';

import { memo, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import { usePathname } from 'next/navigation';
import { useLocale } from '@/lib/i18n/use-locale';
import { architectureNotes } from './board-notes';
import type { BoardAudio } from './board-audio';
import type { Stamp } from './board-collection';
import { bannerRect, bannerUnderline, type SketchPath } from './sketch-shapes';

function Sketch({ paths }: { paths: SketchPath[] }) {
  return paths.map((path, index) => (
    <path
      key={index}
      d={path.d}
      stroke={path.stroke}
      strokeWidth={path.strokeWidth}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ));
}

const ExcalidrawSketchCounter = memo(({ zh }: { zh: boolean }) => {
  const [sketchCount, setSketchCount] = useState(1);
  useEffect(() => {
    const bump = () => setSketchCount((n) => n + 1);
    window.addEventListener('excalidraw:sketch-count', bump);
    return () => window.removeEventListener('excalidraw:sketch-count', bump);
  }, []);
  return (
    <span className="excalidraw-sketch-counter" data-testid="excalidraw-sketch-counter">
      {zh ? ` · 草图 #${sketchCount}` : ` · Sketches #${sketchCount}`}
    </span>
  );
});

export function ExcalidrawThemeBanner({
  children,
  options,
  settingsJump,
  topPhoneControls,
  stamps,
  totalStamps,
  stampBookOpen = true,
  workbenchExpanded = false,
  audio,
  earn,
  unlocked,
}: {
  children?: ReactNode;
  options: ReactNode;
  settingsJump?: ReactNode;
  topPhoneControls?: ReactNode;
  stamps: number;
  totalStamps: number;
  stampBookOpen?: boolean;
  workbenchExpanded?: boolean;
  audio: BoardAudio;
  earn: (id: Stamp) => void;
  unlocked: boolean;
}) {
  const { resolvedTheme } = useTheme();
  const locale = useLocale();
  const pathname = usePathname();
  const compact = pathname !== '/' && pathname !== '/zh' && pathname !== '/zh/';
  const [note, setNote] = useState(-1);
  const [optionsOpen, setOptionsOpen] = useState(true);
  const [welcomeExpanded, setWelcomeExpanded] = useState(false);
  const [phoneSlot, setPhoneSlot] = useState<HTMLElement | null>(null);
  const [homeSlot, setHomeSlot] = useState<HTMLElement | null>(null);
  const [isPhoneViewport, setIsPhoneViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 639,
  );
  const hasSettingsJump = Boolean(settingsJump);
  const isHomeRoute = !compact;
  const zh = locale === 'zh';
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsPhoneViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (!hasSettingsJump) {
      setPhoneSlot(null);
      return;
    }
    const slot = document.createElement('div');
    slot.className = 'excalidraw-phone-board-slot no-export';
    slot.dataset.optionsOpen = String(optionsOpen);
    let lastFigure: Element | null | undefined;
    const observer = new MutationObserver(() => sync());
    const sync = () => {
      if (lastFigure?.isConnected && slot.isConnected && lastFigure.nextElementSibling === slot) {
        observer.disconnect();
        return;
      }
      const figure = document.querySelector<HTMLElement>(
        '[data-testid="inference-chart-display"] figure[data-testid="chart-figure"]',
      );
      if (lastFigure === figure && (!figure || figure.nextElementSibling === slot)) return;
      if (lastFigure instanceof HTMLElement && lastFigure !== figure) {
        delete lastFigure.dataset.excalidrawBoardSlotMounted;
      }
      lastFigure = figure;
      if (figure && figure.nextElementSibling !== slot) {
        figure.after(slot);
        figure.dataset.excalidrawBoardSlotMounted = 'true';
        setPhoneSlot(slot);
        observer.disconnect();
      } else if (figure && figure.nextElementSibling === slot) {
        figure.dataset.excalidrawBoardSlotMounted = 'true';
        setPhoneSlot(slot);
        observer.disconnect();
      } else if (!figure) {
        slot.remove();
        setPhoneSlot(null);
      }
    };
    observer.observe(document.body, { subtree: true, childList: true });
    sync();
    return () => {
      observer.disconnect();
      if (lastFigure instanceof HTMLElement) {
        delete lastFigure.dataset.excalidrawBoardSlotMounted;
      }
      slot.remove();
      setPhoneSlot(null);
    };
  }, [hasSettingsJump, pathname]);
  useEffect(() => {
    if (!isHomeRoute) {
      setHomeSlot(null);
      return;
    }
    const slot = document.createElement('div');
    slot.className = 'excalidraw-home-board-slot container mx-auto px-4 lg:px-8 no-export';
    let lastHost: Element | null | undefined;
    const observer = new MutationObserver(() => sync());
    const sync = () => {
      if (lastHost?.isConnected && slot.isConnected && slot.parentElement === lastHost) {
        observer.disconnect();
        return;
      }
      const host =
        document.querySelector('main > div.container') ??
        document.querySelector('main > div') ??
        document.querySelector('main');
      if (!host) return;
      lastHost = host;
      if (slot.parentElement !== host) {
        host.append(slot);
      }
      setHomeSlot(slot);
      observer.disconnect();
    };
    observer.observe(document.body, { subtree: true, childList: true });
    sync();
    return () => {
      observer.disconnect();
      slot.remove();
      setHomeSlot(null);
    };
  }, [isHomeRoute, pathname]);
  useEffect(() => {
    if (phoneSlot) {
      phoneSlot.dataset.optionsOpen = String(optionsOpen);
    }
  }, [phoneSlot, optionsOpen]);
  const activeExcalidraw =
    resolvedTheme === 'excalidraw' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('excalidraw'));
  if (!activeExcalidraw) return null;

  const boardOptions = (
    <div
      className="excalidraw-options-panel"
      id="excalidraw-desk-panel"
      data-options-open={optionsOpen}
    >
      <button
        type="button"
        className="excalidraw-note-doodle"
        data-testid="excalidraw-note-doodle"
        aria-label={zh ? '翻看下一张架构便签' : 'Flip to the next architecture note'}
        title={zh ? '24 张架构便签' : '24 architecture stickies'}
        onClick={() => {
          setNote((value) => (value < 0 ? 0 : (value + 1) % architectureNotes.length));
          audio.cue('flip');
          earn('note');
        }}
      >
        <svg
          viewBox="0 0 29 28"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        >
          <path d="M5 4l20-1-1 14-7 7-13 1zM17 24l1-8 6 1M8 9l12-1m-12 5 9-1" />
          <path d="M1 4l2 2M27 0l-1 3" />
        </svg>
      </button>
      {options}
      {note >= 0 && (
        <div className="excalidraw-architecture-note" data-testid="excalidraw-architecture-note">
          <span role="status">
            {String(note + 1).padStart(2, '0')}/{architectureNotes.length} ·{' '}
            {architectureNotes[note][zh ? 1 : 0]}
          </span>
          <button
            type="button"
            onClick={() => setNote(-1)}
            aria-label={zh ? '关闭便签' : 'Close architecture note'}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );

  const initialLayout =
    optionsOpen && stampBookOpen && note < 0 && !workbenchExpanded && !welcomeExpanded && !unlocked;

  return (
    <div
      className="container mx-auto px-4 lg:px-8"
      data-testid="excalidraw-theme-banner"
      data-plate-replaced="true"
      data-initial-layout={initialLayout ? 'true' : 'false'}
    >
      <ExcalidrawDecorations />
      <div
        className="excalidraw-theme-banner"
        data-compact={compact}
        data-chart-route={hasSettingsJump}
        data-options-open={optionsOpen}
      >
        <div className="excalidraw-banner-mark">
          <svg viewBox="0 0 240 56" aria-hidden="true" className="excalidraw-banner-frame">
            <Sketch paths={bannerRect} />
            <Sketch paths={bannerUnderline} />
          </svg>
          <p className="excalidraw-wordmark">
            <img src="/decorative/excalidraw/editor-mark.webp" alt="" width={30} height={30} />
            InferenceX
          </p>
        </div>
        <div className="excalidraw-banner-copy">
          <strong>{locale === 'zh' ? '白板实验室' : 'The Whiteboard Lab'}</strong>
          <p className="excalidraw-tagline">
            {locale === 'zh'
              ? '白板模式 · 基准测试，手绘风格'
              : 'Whiteboard mode · benchmarks, sketched by hand'}
            <ExcalidrawSketchCounter zh={locale === 'zh'} />
          </p>
        </div>
        <details
          open={optionsOpen}
          className="excalidraw-desk-options"
          data-testid="excalidraw-desk-options"
          onToggle={(event) => setOptionsOpen(event.currentTarget.open)}
        >
          <summary
            aria-label={zh ? '白板选项' : 'Board options'}
            aria-controls="excalidraw-desk-panel"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16M9 3v6m6 0v6m-7 0v6" />
            </svg>
            <span aria-hidden="true">
              {stamps}/{totalStamps}
            </span>
          </summary>
        </details>
        {compact && topPhoneControls && (
          <div
            className="excalidraw-mobile-audio excalidraw-top-phone-audio"
            data-testid="excalidraw-phone-audio"
          >
            {topPhoneControls}
          </div>
        )}
        <div className="excalidraw-chart-jumps">
          {settingsJump}
          {hasSettingsJump && phoneSlot && (
            <button
              type="button"
              onClick={() => {
                setOptionsOpen(true);
                requestAnimationFrame(() => {
                  const slot =
                    phoneSlot ??
                    document.querySelector<HTMLElement>('.excalidraw-phone-board-slot');
                  slot?.scrollIntoView({ block: 'center', behavior: 'instant' });
                  slot?.querySelector('button')?.focus({ preventScroll: true });
                });
              }}
            >
              {zh ? '白板工具栏 ↓' : 'Whiteboard tools ↓'}
            </button>
          )}
          {isHomeRoute && homeSlot && (
            <button
              type="button"
              onClick={() => {
                requestAnimationFrame(() => {
                  const slot =
                    homeSlot ?? document.querySelector<HTMLElement>('.excalidraw-home-board-slot');
                  slot?.scrollIntoView({ block: 'center', behavior: 'instant' });
                  slot?.querySelector('button')?.focus({ preventScroll: true });
                });
              }}
            >
              {zh ? '白板草图 ↓' : 'Whiteboard sketch ↓'}
            </button>
          )}
        </div>
        {hasSettingsJump ? (
          phoneSlot ? (
            createPortal(
              <div className="excalidraw-theme-banner excalidraw-studio-dock" data-compact={true}>
                {boardOptions}
                {children}
              </div>,
              phoneSlot,
            )
          ) : null
        ) : isHomeRoute ? (
          <>
            {!isPhoneViewport && boardOptions}
            {homeSlot
              ? createPortal(
                  <div
                    className="excalidraw-theme-banner excalidraw-studio-dock"
                    data-compact={false}
                  >
                    {isPhoneViewport && boardOptions}
                    <WelcomeBoard
                      zh={zh}
                      audio={audio}
                      earn={earn}
                      unlocked={unlocked}
                      onExpandChange={setWelcomeExpanded}
                    />
                    {children}
                  </div>,
                  homeSlot,
                )
              : null}
          </>
        ) : (
          <>
            {boardOptions}
            {children}
          </>
        )}
      </div>
    </div>
  );
}

function inkPoint(event: PointerEvent<SVGSVGElement>) {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
  const x = Math.min(600, Math.max(0, (600 * (event.clientX - left)) / (width || 1)));
  const y = Math.min(130, Math.max(0, (130 * (event.clientY - top)) / (height || 1)));
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

function WelcomeBoard({
  zh,
  audio,
  earn,
  unlocked,
  onExpandChange,
}: {
  zh: boolean;
  audio: BoardAudio;
  earn: (id: Stamp) => void;
  unlocked: boolean;
  onExpandChange?: (expanded: boolean) => void;
}) {
  const t = (en: string, cn: string) => (zh ? cn : en);
  const [tool, setTool] = useState(0);
  const [figuresOpen, setFiguresOpen] = useState(false);
  const expanded = tool === 2 || figuresOpen;
  useEffect(() => {
    onExpandChange?.(expanded);
  }, [expanded, onExpandChange]);
  const [poses, setPoses] = useState([0, 0]);
  const [greeted, setGreeted] = useState(0);
  const [rehearsal, setRehearsal] = useState(0);
  const [walkStep, setWalkStep] = useState(0);
  const [ink, setInk] = useState<string[]>([]);
  const pen = useRef<{ pointer: number; points: number } | null>(null);
  const posesCopy = [
    [
      t('Waiting for tokens', '等待词元'),
      t('One more run?', '再跑一次？'),
      t('Frontier found!', '找到前沿了！'),
    ],
    [t('Cache cold', '冷缓存'), t('Warming up…', '预热中…'), t('Cache hit!', '缓存命中！')],
  ];
  const tools = [
    [t('Select', '选择'), 'M5 3l14 9-7 1-3 7z'],
    [t('Arrow', '箭头'), 'M4 17Q10 12 19 6m-7 0h7v7'],
    [t('Draw', '手绘'), 'M4 18l2-6L17 3l4 4-11 10z'],
  ];
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) {
      setRehearsal(3);
      setWalkStep(3);
      return;
    }
    let elapsed = 0;
    const clock = window.setInterval(() => {
      if (document.hidden) return;
      elapsed++;
      if (elapsed === 1) setWalkStep(1);
      if (elapsed === 3) setWalkStep(2);
      if (elapsed === 5) {
        setWalkStep(3);
        audio.cue('flip');
      }
      if (elapsed === 7) {
        setRehearsal(1);
      }
      if (elapsed === 15) {
        setRehearsal(2);
        setWalkStep(4);
      }
      if (elapsed === 23) {
        setRehearsal(3);
        window.clearInterval(clock);
      }
    }, 1000);
    return () => window.clearInterval(clock);
  }, [audio]);
  const story = [
    t('Stick figure: “One simple service.”', '火柴人：「一个简单服务。」'),
    t('Robot: “The KV cache needs its own box.”', '机器人：「KV 缓存需要自己的方框。」'),
    t(
      'Stick figure: “Did the diagram just acquire a diagram?”',
      '火柴人：「这张图是不是又多了一张图？」',
    ),
    t(
      'Robot: “Cache hit. We can finally call it a diagram.”',
      '机器人：「缓存命中。现在总算是一张图了。」',
    ),
  ];
  return (
    <section
      className="excalidraw-welcome-sketch"
      data-tool={tool}
      data-unlocked={unlocked}
      data-rehearsal={rehearsal}
      aria-label={t('Interactive architecture whiteboard', '互动架构白板')}
    >
      <div
        className="excalidraw-welcome-tools"
        role="group"
        aria-label={t('Sketch tools', '草图工具')}
      >
        {tools.map(([label, path], i) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={tool === i}
            onClick={() => {
              setTool(i);
              setPoses([i, i]);
              audio.cue(i === 2 ? 'pencil' : i === 1 ? 'wire' : 'pick');
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={path} />
            </svg>
          </button>
        ))}
        <button
          type="button"
          className="excalidraw-welcome-show-figures"
          aria-expanded={figuresOpen}
          aria-controls="excalidraw-welcome-figures"
          aria-label={t('Library figures', '素材库角色')}
          title={t('Library figures', '素材库角色')}
          onClick={() => setFiguresOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 10Q3 2 11 2q8 0 6 6-2 4-9 2m3 1-1 5m-6-4 6 4 7-5m-7 5-5 6m5-6 5 6" />
          </svg>
        </button>
      </div>
      <div className="excalidraw-welcome-idea">
        <span>{t('Architecture sketch / 01', '架构草图 / 01')}</span>
        <strong>{t('From prompt to tokens', '从提示到词元')}</strong>
      </div>
      <div className="excalidraw-welcome-nodes">
        <div className="excalidraw-welcome-node" data-node="prompt">
          <img src="/decorative/excalidraw/wireframe.webp" alt="" width={80} height={84} />
          <span>{t('Prompt', '提示')}</span>
        </div>
        <span className="excalidraw-welcome-walker" data-walk={walkStep} aria-hidden="true">
          <span className="excalidraw-welcome-walker-inner">
            <img src="/decorative/excalidraw/stick-ready.webp" alt="" width={38} height={38} />
            <em>{walkStep >= 3 ? t('✓ tokens', '✓ 词元') : t('card', '卡片')}</em>
          </span>
        </span>
        <svg className="excalidraw-welcome-link" viewBox="0 0 90 44" aria-hidden="true">
          <path d="M2 30Q36-1 83 19m-14-12 16 12-15 9M4 32Q33 3 80 21" />
        </svg>
        <div className="excalidraw-welcome-node" data-node="cache">
          <img src="/decorative/excalidraw/architecture-db.webp" alt="" width={80} height={80} />
          <span>{t('KV cache', 'KV 缓存')}</span>
        </div>
        <svg className="excalidraw-welcome-link" viewBox="0 0 90 44" aria-hidden="true">
          <path d="M3 16q44 25 81 7m-14-6 16 5-13 11M6 15q39 21 74 9" />
        </svg>
        <div className="excalidraw-welcome-node" data-node="tokens" data-handoff={walkStep >= 3}>
          <img src="/decorative/excalidraw/sticky.webp" alt="" width={80} height={80} />
          <span>{t('Tokens', '词元')}</span>
          {walkStep >= 3 && (
            <small
              className="excalidraw-welcome-handoff-tag"
              data-testid="excalidraw-welcome-handoff"
            >
              {t('Sticky handed off', '便签已交接')}
            </small>
          )}
        </div>
        <svg
          className="excalidraw-welcome-ink"
          viewBox="0 0 600 130"
          preserveAspectRatio="none"
          aria-hidden="true"
          onPointerDown={(event) => {
            if (tool !== 2 || event.button !== 0 || pen.current) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pen.current = { pointer: event.pointerId, points: 1 };
            const xy = inkPoint(event);
            setInk((lines) => [...lines.slice(-11), `M ${xy} l 0.1 0 L ${xy}`]);
            audio.cue('pencil');
          }}
          onPointerMove={(event) => {
            if (pen.current?.pointer !== event.pointerId || pen.current.points >= 360) return;
            pen.current.points++;
            const xy = inkPoint(event);
            setInk((lines) => [...lines.slice(0, -1), `${lines.at(-1)} L ${xy}`]);
          }}
          onLostPointerCapture={() => {
            pen.current = null;
          }}
        >
          {ink.map((line, index) => (
            <path key={index} d={line} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
      <div
        id="excalidraw-welcome-figures"
        className="excalidraw-welcome-figures"
        data-open={figuresOpen}
      >
        {['stick-shrug', 'mood-robot'].map((item, i) => (
          <button
            key={item}
            type="button"
            data-pose={poses[i]}
            data-testid={`excalidraw-${item}`}
            aria-label={
              i === 0
                ? t('Greet the stick figure', '问候火柴人')
                : t('Greet the robot', '问候机器人')
            }
            onClick={() => {
              setPoses(poses.map((pose, j) => (j === i ? (pose + 1) % 3 : pose)));
              const next = greeted | (1 << i);
              setGreeted(next);
              if (next === 3) earn('figure');
              audio.cue('pencil');
            }}
          >
            <img
              src={`/decorative/excalidraw/${i === 0 && (poses[i] === 2 || rehearsal === 3) ? 'stick-ready' : i === 1 && (poses[i] === 1 || rehearsal === 1) ? 'robot-review' : item}.webp`}
              alt=""
              width={72}
              height={72}
            />
            <span aria-live="polite">{posesCopy[i][poses[i]]}</span>
          </button>
        ))}
      </div>
      <p className="excalidraw-home-rehearsal">
        <span>
          {t('Architecture rehearsal', '架构排演')} {rehearsal + 1}/4
        </span>{' '}
        {story[rehearsal]}
      </p>
      {tool === 2 && (
        <div className="excalidraw-welcome-ink-controls">
          <button
            type="button"
            onClick={() => {
              setInk((lines) => [...lines.slice(-11), 'M390 97q14 16 28 9 15-10 35-52']);
              audio.cue('pencil');
            }}
          >
            {t('Add check mark', '添加对勾')}
          </button>
          <button
            type="button"
            disabled={ink.length === 0}
            onClick={() => setInk((lines) => lines.slice(0, -1))}
          >
            {t('Undo ink', '撤销笔迹')}
          </button>
        </div>
      )}
      {unlocked && (
        <div className="excalidraw-review-stencil" data-testid="excalidraw-review-stencil">
          <img src="/decorative/excalidraw/imperfect-check.webp" alt="" width={30} height={30} />
          <span>{t('Review stencil', '评审模板')}</span>
        </div>
      )}
    </section>
  );
}

function ExcalidrawDecorations() {
  const scene = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let deferTimer = 0;
    let lastBurstAt = 0;
    const onInteract = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest(
          '[data-testid="scatter-reset-filter"], [data-testid="zoom-reset-button"], [data-testid="d3-chart-svg"], [data-testid="chart-legend"]',
        )
      ) {
        lastBurstAt = performance.now();
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
      }
    };
    const paint = () => {
      frame = 0;
      scene.current?.style.setProperty(
        '--excalidraw-scroll',
        `${motion.matches ? 0 : Math.min(48, window.scrollY * 0.075)}px`,
      );
    };
    const queue = () => {
      if (performance.now() - lastBurstAt < 650) {
        window.clearTimeout(deferTimer);
        deferTimer = window.setTimeout(() => {
          deferTimer = 0;
          if (!frame) frame = requestAnimationFrame(paint);
        }, 320);
        return;
      }
      if (!frame) frame = requestAnimationFrame(paint);
    };
    paint();
    window.addEventListener('pointerdown', onInteract, { capture: true, passive: true });
    window.addEventListener('click', onInteract, { capture: true, passive: true });
    window.addEventListener('scroll', queue, { passive: true });
    motion.addEventListener('change', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(deferTimer);
      window.removeEventListener('pointerdown', onInteract, true);
      window.removeEventListener('click', onInteract, true);
      window.removeEventListener('scroll', queue);
      motion.removeEventListener('change', queue);
    };
  }, []);

  return (
    <div ref={scene} className="excalidraw-scene" data-testid="excalidraw-scene" aria-hidden="true">
      <div className="excalidraw-gpu-collage" />
      <svg
        className="excalidraw-scene-ink"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 694 Q72 650 107 703 T195 716 M178 703l17 13-20 9 M29 702Q70 658 107 710" />
          <path d="M1238 167l132-8 18 100-139 10z M1245 173l119-8 15 89-125 11z M1264 194l86-7 M1269 211l62-6 M1276 230l78-9" />
          <path d="M1336 768q43 17 64-51 M1385 730l15-13 7 20 M44 198l34 7 M60 185l4 34" />
        </g>
      </svg>
    </div>
  );
}
