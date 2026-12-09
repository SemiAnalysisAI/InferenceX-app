'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale } from '@/lib/i18n/use-locale';
import { usePathname } from 'next/navigation';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ThemeHeaderToggles } from '@/components/effects/theme-header-toggles';
import { AUDIO_KEYS, audioEnabled, createBoardAudio } from './board-audio';
import { mountBoardCharts } from './board-charts';
import { mountChartInk } from './board-chart-ink';
import { mountBoardCast } from './board-cast';
import { BoardLibrary } from './board-library';
import { type BoardStamp, readBoardStamp, SAVE_EVENT } from './board-stamp';
import { readStamps, stampNames, type Stamp } from './board-collection';
import { ExcalidrawThemeBanner } from './excalidraw-decorations';
import {
  getOnionChartContext,
  isOnionToolActive,
  subscribeOnionChartContext,
  subscribeOnionToolActive,
} from './excalidraw-onion-store';

// Keep this as a separate loader so Next does not emit a preload for the game
// when the theme or the desk is opened. Relay calls it only when rendered.
const loadRelay = () => import('./board-relay');
const Relay = dynamic(() => loadRelay(), { ssr: false });
const OnionBridge = dynamic(() => import('./excalidraw-onion-bridge'), { ssr: false });
const palettes = ['paper', 'vellum', 'blueprint'] as const;
type Palette = (typeof palettes)[number];
interface DeskSession {
  route: string;
  address: string;
  playing: boolean;
}

export default function ExcalidrawThemeRoot() {
  const zh = useLocale() === 'zh';
  const pathname = usePathname();
  const [audio] = useState(createBoardAudio);
  const [audible, setAudible] = useState(false);
  const [mix, setMix] = useState({ sound: false, music: false });
  const [palette, setPalette] = useState<Palette>('paper');
  const [save, setSave] = useState<BoardStamp | null>(null);
  const [desk, setDesk] = useState<DeskSession | null>(null);
  const deskOpen = desk?.route === pathname;
  const playing = deskOpen && desk.playing;
  const [stamps, setStamps] = useState<Stamp[]>([]);
  const [stampBookOpen, setStampBookOpen] = useState(true);
  const ackedStampsRef = useRef(0);
  const [workbenchExpanded, setWorkbenchExpanded] = useState(false);
  const hasOnionContext = useSyncExternalStore(
    subscribeOnionChartContext,
    () => Boolean(getOnionChartContext()),
    () => false,
  );
  const onionToolActive = useSyncExternalStore(
    subscribeOnionToolActive,
    isOnionToolActive,
    () => false,
  );
  const t = (en: string, cn: string) => (zh ? cn : en);

  useEffect(() => {
    setDesk((current) => (current?.route === pathname ? current : null));
  }, [pathname]);

  useEffect(() => {
    // Browser Back may update the address before the new route finishes rendering.
    const closeOnBack = () => {
      const address = window.location.pathname;
      setDesk((current) => (current?.address === address ? current : null));
    };
    window.addEventListener('popstate', closeOnBack);
    return () => window.removeEventListener('popstate', closeOnBack);
  }, []);

  const earn = useCallback(
    (id: Stamp) => {
      const current = readStamps();
      if (current.includes(id)) return;
      const next = [...current, id];
      try {
        localStorage.setItem('excalidraw-desk-stamps', JSON.stringify(next));
      } catch {
        // The desk still works when storage is blocked.
      }
      setStamps(next);
      audio.cue('stamp');
    },
    [audio],
  );

  useEffect(() => {
    const saved = {
      sound: audioEnabled('sound'),
      music: audioEnabled('music'),
    };
    setMix(saved);
    setAudible(saved.sound || saved.music);
    const initialStamps = readStamps();
    ackedStampsRef.current = initialStamps.length;
    setStamps(initialStamps);
    const value = palettes.find((id) => id === localStorage.getItem('excalidraw-paper'));
    if (value) setPalette(value);
    setSave(readBoardStamp());
    const onSave = (event: Event) => {
      const result = (event as CustomEvent<BoardStamp>).detail;
      setSave(result);
      if (result.medals.some(Boolean)) earn('relay');
    };
    const refreshSave = () => {
      const latest = readBoardStamp();
      setSave(latest);
      if (latest?.medals.some(Boolean)) earn('relay');
    };
    const press = (event: PointerEvent) => {
      if (!document.documentElement.classList.contains('excalidraw')) return;
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest(
          '[data-testid="d3-chart-svg"], [data-testid="point-details-close"], [data-testid="scatter-reset-filter"], [data-testid="zoom-reset-button"]',
        )
      ) {
        return;
      }
      if (event.target.closest('[data-testid="theme-toggle"]')) {
        return;
      }
      audio.unlock();
      if (
        !event.target.closest('.excalidraw-plot-tool') &&
        event.target.closest('button, [role="tab"], [role="combobox"], [role="option"], a, label')
      ) {
        window.setTimeout(() => {
          if (document.documentElement.classList.contains('excalidraw')) audio.cue('tap');
        }, 45);
      }
    };
    const enter = (event: PointerEvent) => {
      if (!document.documentElement.classList.contains('excalidraw')) return;
      if (
        event.pointerType === 'mouse' &&
        event.target instanceof Element &&
        event.target.closest('button, a') &&
        !event.target.closest('.excalidraw-relay-node')
      )
        audio.cue('hover');
    };
    const key = (event: KeyboardEvent) => {
      if (event.repeat || !document.documentElement.classList.contains('excalidraw')) return;
      audio.unlock();
      if (event.key === 'Enter' || event.key === ' ') audio.cue('tap');
    };
    window.addEventListener(SAVE_EVENT, onSave);
    window.addEventListener('excalidraw:relay-save', refreshSave);
    window.addEventListener('pointerdown', press, { passive: true });
    window.addEventListener('pointerover', enter, { passive: true });
    window.addEventListener('keydown', key);
    document.addEventListener('visibilitychange', audio.sync);
    let cleanCharts: (() => void) | undefined;
    let cleanInk: (() => void) | undefined;
    let cleanCast: (() => void) | undefined;
    let tornDown = false;
    let raf2 = 0;
    const teardownNow = () => {
      if (tornDown) return;
      tornDown = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      delete document.documentElement.dataset.excalidrawSyncBatch;
      delete document.documentElement.dataset.excalidrawPaper;
      window.removeEventListener(SAVE_EVENT, onSave);
      window.removeEventListener('excalidraw:relay-save', refreshSave);
      window.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerover', enter);
      window.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', audio.sync);
      cleanCast?.();
      cleanCast = undefined;
      cleanInk?.();
      cleanInk = undefined;
      cleanCharts?.();
      cleanCharts = undefined;
      audio.dispose();
    };
    // Tear down synchronously in the same frame/microtask as <html> losing `.excalidraw`.
    const rootClassObserver = new MutationObserver(() => {
      if (!document.documentElement.classList.contains('excalidraw')) {
        rootClassObserver.disconnect();
        teardownNow();
      }
    });
    rootClassObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    const raf1 = requestAnimationFrame(() => {
      if (tornDown || !document.documentElement.classList.contains('excalidraw')) return;
      cleanCharts = mountBoardCharts();
      cleanInk = mountChartInk();
      raf2 = requestAnimationFrame(() => {
        if (tornDown || !document.documentElement.classList.contains('excalidraw')) return;
        cleanCast = mountBoardCast(audio);
      });
    });
    return () => {
      rootClassObserver.disconnect();
      teardownNow();
    };
  }, [audio, earn]);

  useEffect(() => {
    if (palette === 'paper') {
      delete document.documentElement.dataset.excalidrawPaper;
    } else {
      document.documentElement.dataset.excalidrawPaper = palette;
    }
    audio.scene(palette, pathname.includes('/infx'));
    return () => {
      delete document.documentElement.dataset.excalidrawPaper;
    };
  }, [audio, palette, pathname]);

  function applyMix(next: typeof mix) {
    try {
      for (const track of ['sound', 'music'] as const)
        localStorage.setItem(AUDIO_KEYS[track], String(next[track]));
    } catch {
      // Without storage the choice lasts for this page only, and audio reads it as off.
    }
    setMix(next);
    setAudible(next.sound || next.music);
    audio.unlock();
    audio.sync();
  }

  function toggle() {
    applyMix({ sound: !audible, music: !audible });
    if (!audible) audio.cue('tap');
  }

  const settingsJump = /\/infx\/inference(?:\/|$)/.test(pathname) && (
    <button
      type="button"
      className="excalidraw-settings-jump"
      onClick={() => {
        const control = document.querySelector<HTMLElement>('[data-testid="model-selector"]');
        const trigger = control?.matches('button, [tabindex]')
          ? control
          : control?.querySelector<HTMLElement>('button, [tabindex]');
        trigger?.scrollIntoView({ block: 'center', behavior: 'instant' });
        trigger?.focus({ preventScroll: true });
      }}
    >
      {t('Model & chart settings ↓', '模型与图表设置 ↓')}
    </button>
  );

  const controls = (
    <div
      className="excalidraw-board-toggles"
      role="group"
      aria-label={t('Whiteboard audio', '白板音频')}
    >
      <button
        type="button"
        aria-pressed={audible}
        onClick={toggle}
        title={t('Opt-in whiteboard and Relay sounds', '自选白板与中继音效')}
        data-testid="excalidraw-board-audio"
      >
        {t('Board audio', '白板音频')}
      </button>
      <button
        type="button"
        aria-pressed={mix.sound}
        onClick={() => applyMix({ ...mix, sound: !mix.sound })}
      >
        {t('Sound', '音效')}
      </button>
      <button
        type="button"
        aria-pressed={mix.music}
        onClick={() => applyMix({ ...mix, music: !mix.music })}
      >
        {t('Music', '音乐')}
      </button>
    </div>
  );

  return (
    <>
      {hasOnionContext && onionToolActive && <OnionBridge />}
      <ThemeHeaderToggles>{controls}</ThemeHeaderToggles>
      <ExcalidrawThemeBanner
        audio={audio}
        earn={earn}
        unlocked={stamps.length >= 8}
        stamps={stamps.length}
        totalStamps={Object.keys(stampNames).length}
        stampBookOpen={stampBookOpen}
        workbenchExpanded={workbenchExpanded}
        settingsJump={settingsJump}
        topPhoneControls={controls}
        options={
          <>
            <div className="excalidraw-banner-tools">
              <button
                type="button"
                className="excalidraw-restored-relay"
                aria-haspopup="dialog"
                onClick={() => {
                  window.dispatchEvent(new Event('excalidraw:open-desk'));
                  setDesk({ route: pathname, address: window.location.pathname, playing: false });
                }}
              >
                {t('Open Relay desk', '打开中继工作台')}
              </button>
              <div
                className="excalidraw-palette-chips"
                role="group"
                aria-label={t('Canvas', '画布')}
              >
                {palettes.map((value, index) => (
                  <button
                    key={value}
                    type="button"
                    data-paper={value}
                    aria-pressed={palette === value}
                    onClick={() => {
                      setPalette(value);
                      localStorage.setItem('excalidraw-paper', value);
                      audio.cue('paper');
                      if (value !== 'paper') earn('palette');
                    }}
                  >
                    {
                      [
                        t('Whiteboard', '白板'),
                        t('Vellum', '描图纸'),
                        t('Night blueprint', '夜间蓝图'),
                      ][index]
                    }
                  </button>
                ))}
              </div>
              {(() => {
                const roomMedals = save ? save.medals.filter(Boolean).length : 0;
                const phaseMedals = save ? (save.medals[4] ?? 0) : 0;
                const endlessBest = save ? save.best : 0;
                const hasBlueprint = Boolean(
                  save && (save.blueprint.length > 0 || save.nodes.length > 0),
                );
                return (
                  <span
                    className="excalidraw-board-stamp"
                    data-testid="excalidraw-board-stamp"
                    data-phase-medals={phaseMedals}
                    data-room-medals={roomMedals}
                    data-endless-best={endlessBest}
                  >
                    {roomMedals > 0 && (
                      <strong className="excalidraw-board-medal-chip" aria-hidden="true">
                        ★{' '}
                      </strong>
                    )}
                    {t('Phase medals', '阶段奖章')} {phaseMedals}/3 · {t('Medals', '奖章')}{' '}
                    {roomMedals}/5 · {t('Endless best', '无尽纪录')} {endlessBest}
                    {hasBlueprint && ` · ${t('Blueprint saved', '蓝图已存')}`}
                  </span>
                );
              })()}
            </div>
            <div className="excalidraw-mobile-audio">{controls}</div>
            <details
              open={stampBookOpen}
              className="excalidraw-stamp-book"
              data-testid="excalidraw-stamp-book"
              onToggle={(event) => setStampBookOpen(event.currentTarget.open)}
            >
              <summary
                onClick={(event) => {
                  if (stampBookOpen && stamps.length > ackedStampsRef.current) {
                    event.preventDefault();
                    ackedStampsRef.current = stamps.length;
                    setStampBookOpen(true);
                  } else {
                    ackedStampsRef.current = stamps.length;
                  }
                }}
              >
                {t('Sketchbook stamps', '草图册印章')} {stamps.length}/
                {Object.keys(stampNames).length}
              </summary>
              <ul>
                {(Object.keys(stampNames) as Stamp[]).map((id) => (
                  <li key={id} data-earned={stamps.includes(id)}>
                    <span aria-hidden="true">{stamps.includes(id) ? '✓' : '□'}</span>{' '}
                    {stampNames[id][zh ? 1 : 0]}
                  </li>
                ))}
              </ul>
              <p role="status">
                {stamps.length >= 8
                  ? t(
                      'Review stencil unlocked and pinned to the board.',
                      '评审模板已解锁并固定在白板。',
                    )
                  : t(
                      'Collect 8 marks to pin the review stencil.',
                      '收集 8 枚印章以固定评审模板。',
                    )}
              </p>
            </details>
          </>
        }
      >
        <BoardLibrary
          zh={zh}
          path={pathname}
          openRelay={() =>
            setDesk({ route: pathname, address: window.location.pathname, playing: false })
          }
          audio={audio}
          earn={earn}
          onExpandChange={setWorkbenchExpanded}
        />
      </ExcalidrawThemeBanner>
      <Dialog
        open={deskOpen}
        onOpenChange={(open) => {
          if (!open) setDesk(null);
        }}
      >
        <DialogContent
          className={playing ? 'excalidraw-relay-dialog' : 'excalidraw-desk-dialog'}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document
              .querySelector<HTMLButtonElement>('.excalidraw-ip-open-relay')
              ?.focus({ preventScroll: true });
          }}
        >
          <DialogTitle>
            {playing
              ? t('Cluster Relay', '集群中继')
              : t('Whiteboard Relay desk', '白板中继工作台')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'Sketch a path for requests, then balance throughput, interactivity, and memory as the load changes.',
              '为请求绘制路径，随负载变化权衡吞吐、交互速率与显存。',
            )}
          </DialogDescription>
          {playing ? (
            <Relay zh={zh} audio={audio} audible={audible} toggleAudio={toggle} />
          ) : (
            <div className="excalidraw-desk-card">
              <svg className="excalidraw-restored-patch" viewBox="0 0 320 69" aria-hidden="true">
                <path d="M7 10l76 1 3 43-78 3zM12 15l66-2 4 39M117 12l78-3 3 46-79 1zM124 14l67 1 1 36M228 10l82 1 3 45-81 1zM232 15l75-1 3 38M87 33q14-7 26 0m-8-5 9 5-8 6M199 33q14-7 26 0m-8-5 9 5-8 6" />
              </svg>
              <img
                src="/decorative/excalidraw/architecture-strip.webp"
                alt=""
                width={798}
                height={134}
              />
              <p>
                {t(
                  'Five rooms, one cluster. Route the campaign, survive endless load, or save a Freehand blueprint.',
                  '五个房间，一个集群。完成布线战役、挑战无尽负载，或在沙盒中保存蓝图。',
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  audio.unlock();
                  audio.cue('route');
                  setDesk((current) => (current ? { ...current, playing: true } : current));
                }}
              >
                {t('Launch Cluster Relay', '启动集群中继')} →
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
