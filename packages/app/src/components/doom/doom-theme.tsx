'use client';
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Volume2, VolumeX, Radio, ChevronRight, ScanLine, KeyRound } from 'lucide-react';
import { ThemeHeaderToggles } from '@/components/effects/theme-header-toggles';
import { useLocale } from '@/lib/i18n/use-locale';
import { mixer, type Mixer } from './signals';
import { changePass, fresh, readPass } from './pass';
import { useTelemetry } from './telemetry';
import { logs } from './logbook';
import { FieldGuide } from './field-guide';
import { Intermission } from './intermission';
import { HangarAnnex } from './hangar-annex';
import Link from 'next/link';
import './doom-theme.css';
import './plot-sector.css';

const markDoomMounted = () => {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('doom')) {
    document.documentElement.dataset.doomMounted = 'true';
  }
};

if (typeof document !== 'undefined' && document.documentElement.classList.contains('doom')) {
  const f = document.fonts;
  if (f?.load) {
    void Promise.all([
      f.load('400 16px UacChakra'),
      f.load('600 16px UacChakra'),
      f.load('600 36px UacTeko'),
      f.load('700 24px UacTeko'),
    ]);
  }
}

const Cartridge = lazy(() => import('./sector-game'));
const pals = ['hangar', 'argent', 'inferno'] as const;

export default function DoomTheme() {
  const zh = useLocale() === 'zh',
    i = Number(zh),
    L = (en: string, cn: string) => (zh ? cn : en),
    path = usePathname(),
    compact = path !== '/' && path !== '/zh',
    chartRoute =
      /^\/(?:zh\/)?(?:infx(?:\/(?:inference|historical|evaluation|reliability|time-to-market))?|ubx|ubenchx)(?:\/|$)/.test(
        path ?? '',
      );
  const [radio, setRadio] = useState<Mixer | null>(null),
    [flags, setFlags] = useState([true, true]),
    [pass, setPass] = useState(fresh),
    [game, setGame] = useState<Mixer | null>(null),
    [gamePractice, setGamePractice] = useState(false),
    [page, setPage] = useState(0),
    [pal, setPal] = useState(0),
    [keypad, setKeypad] = useState(false),
    [marks, setMarks] = useState(true),
    [classic, setClassic] = useState(false),
    [face, setFace] = useState(0),
    [frags, setFrags] = useState(0),
    [caption, setCaption] = useState(''),
    [melt, setMelt] = useState(false);
  const open = useRef<HTMLButtonElement>(null),
    cartridgeAudio = useRef<Mixer | null>(null),
    wasRadioArmed = useRef(false),
    timer = useRef(0),
    pad = useRef<(n: number) => void>(() => {}),
    scene = useRef<HTMLDivElement>(null);
  const [consoleRoute, setConsoleRoute] = useState<string | null>(null);
  const [bootHold] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('uac_hold') === 'boot',
  );
  const expanded = consoleRoute !== `closed:${path}`;

  useEffect(() => {
    void document.fonts?.load('600 16px UacTeko');
    void document.fonts?.load('400 14px UacChakra');
    const pause = () => {
      if (document.hidden) document.documentElement.dataset.uacSleeping = 'yes';
      else delete document.documentElement.dataset.uacSleeping;
    };
    pause();
    document.addEventListener('visibilitychange', pause);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      delete document.documentElement.dataset.uacSleeping;
    };
  }, []);

  const launchPath = useRef<string | null>(null);
  useEffect(() => {
    if (!game) return;
    const leave = () => {
      if (location.pathname === launchPath.current) return;
      const surface = document.querySelector('.uac-game');
      if (document.pointerLockElement && surface?.contains(document.pointerLockElement))
        document.exitPointerLock();
      cartridgeAudio.current?.close();
      cartridgeAudio.current = null;
      launchPath.current = null;
      setGame(null);
      setGamePractice(false);
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>('main a[href],header a[href="/"],main button')
          ?.focus({ preventScroll: true }),
      );
    };
    leave();
    window.addEventListener('popstate', leave);
    return () => window.removeEventListener('popstate', leave);
  }, [game, path]);

  const returnTo = useRef<HTMLElement | null>(null);
  const reveal = (trigger: HTMLElement | null) => {
    returnTo.current = trigger;
    setConsoleRoute(path);
    requestAnimationFrame(() => {
      const controls = document.querySelector<HTMLElement>('#uac-field-console');
      controls?.scrollIntoView({ block: 'center' });
      controls?.querySelector('select')?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    const onOpen = (e: Event) => {
      returnTo.current = (e as CustomEvent<HTMLElement>).detail;
      setConsoleRoute(path);
      requestAnimationFrame(() => {
        const controls = document.querySelector<HTMLElement>('#uac-field-console');
        controls?.scrollIntoView({ block: 'center' });
        controls?.querySelector('select')?.focus({ preventScroll: true });
      });
    };
    window.addEventListener('doom-field-open', onOpen);
    return () => window.removeEventListener('doom-field-open', onOpen);
  }, [path]);

  const closeConsole = () => {
    setConsoleRoute(`closed:${path}`);
    requestAnimationFrame(() => returnTo.current?.focus());
  };

  useTelemetry(marks, zh, classic);

  const secret = (n: number) => {
    radio?.arm();
    radio?.cue('secret');
    setPass(
      changePass((p) => {
        p.cheats |= 1 << n;
        if (n) p.keys = 7;
      }),
    );
    setFace(n ? 3 : 4);
    window.dispatchEvent(new CustomEvent('doom-cheat', { detail: n }));
    setCaption(
      n
        ? L('IDKFA accepted. Three keycard trophies online.', 'IDKFA 已接受。三张门卡已上线。')
        : L('IDDQD accepted. Gold visor online.', 'IDDQD 已接受。金色面罩已上线。'),
    );
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setFace(0);
    }, 3200);
  };
  pad.current = secret;

  useLayoutEffect(() => {
    let fallbackTimer = 0;
    if (document.fonts?.check('400 16px UacChakra') && document.fonts.check('700 24px UacTeko')) {
      markDoomMounted();
    } else if (document.fonts?.load) {
      fallbackTimer = window.setTimeout(markDoomMounted, 120);
      void Promise.all([
        document.fonts.load('400 16px UacChakra'),
        document.fonts.load('600 16px UacChakra'),
        document.fonts.load('600 36px UacTeko'),
        document.fonts.load('700 24px UacTeko'),
      ]).finally(() => {
        window.clearTimeout(fallbackTimer);
        markDoomMounted();
      });
    } else {
      markDoomMounted();
    }
    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  useEffect(() => {
    const a = mixer();
    setRadio(a);
    setFlags(a.flags());
    setPass(readPass());
    let initPal = 0;
    try {
      initPal = Math.max(
        0,
        pals.indexOf(localStorage.getItem('doom-channel') as (typeof pals)[number]),
      );
      setMarks(localStorage.getItem('doom-marks') !== 'false');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setMelt(true);
    } catch {
      /* optional */
    }
    setPal(initPal);
    document.documentElement.dataset.uacChannel = pals[initPal];
    const meltTimer = window.setTimeout(() => setMelt(false), 3200);
    a.sync();
    setFlags(a.flags());
    const report = (event: Event) => {
      const { text, cue } = (
        event as CustomEvent<{ text: string; cue: Parameters<typeof a.cue>[0] }>
      ).detail;
      setCaption(text);
      a.cue(cue);
    };
    window.addEventListener('doom-sector-report', report);
    const onE1M1FirstPin = () => {
      a.arm();
      a.cue('e1m1');
      a.chartEntry();
    };
    window.addEventListener('doom-e1m1-first-pin', onE1M1FirstPin);
    const sync = () => setPass(readPass());
    const syncMix = () => {
      a.sync();
      setFlags(a.flags());
    };
    window.addEventListener('doom-mix', syncMix);
    window.addEventListener('doom-pass', sync);
    const onFrag = (e: Event) => {
      const n = Number((e as CustomEvent<number>).detail) || 0;
      if (n > 0) setFrags((v) => v + n);
    };
    window.addEventListener('doom-frag', onFrag);
    const trace = () => {
      a.cue('secret');
      setFace(3);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setFace(0), 1700);
    };
    window.addEventListener('doom-peak', trace);
    const onServiceCode = (e: Event) => {
      pad.current(Number((e as CustomEvent<number>).detail) ? 1 : 0);
    };
    window.addEventListener('doom-service-code', onServiceCode);
    const onToggleClassic = () => {
      setClassic((v) => !v);
      a.cue('tick');
    };
    window.addEventListener('doom-toggle-classic', onToggleClassic);
    const onTogglePulse = () => {
      a.station('pulse');
      a.arm();
      setCaption(L('Industrial pulse synth online.', '工业脉冲合成器已上线。'));
    };
    window.addEventListener('doom-toggle-pulse', onTogglePulse);
    const launch = (e: Event) => {
      const detail = (
        e as CustomEvent<HTMLButtonElement | { button: HTMLButtonElement; practice?: boolean }>
      ).detail;
      const button = detail instanceof HTMLElement ? detail : detail?.button;
      const practiceLaunch = !(detail instanceof HTMLElement) && Boolean(detail?.practice);
      if (cartridgeAudio.current) return;
      open.current = button ?? null;
      wasRadioArmed.current = a.armed();
      a.sleep();
      const cart = mixer('doom-game-beat');
      launchPath.current = location.pathname;
      cartridgeAudio.current = cart;
      cart.sync();
      cart.arm();
      setGamePractice(practiceLaunch);
      setGame(cart);
    };
    window.addEventListener('doom-direct', launch);
    let cheat = '',
      frame = 0,
      last = 0;
    const ptr = {
      id: -1,
      x: 0,
      y: 0,
      sx: 0,
      sy: 0,
      cancelled: false,
      moved: false,
    };
    let armTimer = 0;
    let faceDelayTimer = 0;
    const gestures = (ev: Event) => {
      if (!ev.isTrusted || document.hidden || cartridgeAudio.current) return;
      if (ev.target instanceof Element && ev.target.closest('.uac-audio,.uac-dials,.uac-launch'))
        return;
      if (
        ev instanceof KeyboardEvent &&
        ['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'Escape'].includes(ev.key)
      )
        return;
      const isBayPress =
        ev.target instanceof Element &&
        Boolean(ev.target.closest('.uac-tactical-bay,[data-uac-tool]'));
      if (
        ev instanceof KeyboardEvent ||
        isBayPress ||
        (ev.target instanceof Element && ev.target.closest('.uac-keypad,.uac-game'))
      ) {
        if (armTimer) {
          clearTimeout(armTimer);
          armTimer = 0;
        }
        a.arm(!isBayPress);
        return;
      }
      if (!armTimer) {
        const isChartHit =
          ev.target instanceof Element &&
          Boolean(
            ev.target.closest('figure,[data-testid="d3-chart-svg"],canvas.canvas-point-surface'),
          );
        armTimer = window.setTimeout(
          () => {
            armTimer = 0;
            if (!document.hidden && !cartridgeAudio.current) a.arm();
          },
          isChartHit ? 320 : 28,
        );
      }
    };
    const onPointerDownTrack = (ev: PointerEvent) => {
      ptr.id = ev.pointerId;
      ptr.x = ev.clientX;
      ptr.y = ev.clientY;
      ptr.sx = window.scrollX;
      ptr.sy = window.scrollY;
      ptr.cancelled = false;
      ptr.moved = false;
      if (
        ev.target instanceof Element &&
        ev.target.closest(
          'svg[data-testid="d3-chart-svg"],canvas.canvas-point-surface,[data-testid="point-details-panel"] button,[data-sheet="true"] button',
        )
      ) {
        (window as Window & { __uacPinAt?: number }).__uacPinAt = performance.now();
      }
    };
    const onPointerMoveTrack = (ev: PointerEvent) => {
      if (ev.pointerId !== ptr.id) return;
      if (
        Math.hypot(ev.clientX - ptr.x, ev.clientY - ptr.y) > 10 ||
        Math.hypot(window.scrollX - ptr.sx, window.scrollY - ptr.sy) > 4
      ) {
        ptr.moved = true;
      }
    };
    const onPointerCancelTrack = (ev: PointerEvent) => {
      if (ev.pointerId === ptr.id) ptr.cancelled = true;
    };
    const onPointerUpActivate = (ev: PointerEvent) => {
      if (
        ev.pointerId !== ptr.id ||
        ptr.cancelled ||
        ptr.moved ||
        Math.hypot(ev.clientX - ptr.x, ev.clientY - ptr.y) > 10 ||
        Math.hypot(window.scrollX - ptr.sx, window.scrollY - ptr.sy) > 4
      ) {
        return;
      }
      gestures(ev);
    };
    const BESPOKE_CUE_CONTROLS =
      '.uac-tactical-bay,[data-uac-tool],[data-testid="export-png-button"],[data-testid="export-csv-button"],[data-testid="export-mp4-button"],[data-testid="scatter-reset-filter"],[data-testid="zoom-reset-button"],[data-testid="reset-zoom-button"]';
    const click = (e: Event) => {
      const el = e.target instanceof Element ? e.target : null;
      if (
        el?.closest(
          'svg[data-testid="d3-chart-svg"],canvas.canvas-point-surface,.dot-group,.dot-hit-area,[data-testid="point-details-panel"] button,[data-sheet="true"] button',
        )
      ) {
        (window as Window & { __uacPinAt?: number }).__uacPinAt = performance.now();
      }
      gestures(e);
      if (!el || cartridgeAudio.current || el.closest('.uac-game,.uac-audio')) return;
      if (
        !el.closest(BESPOKE_CUE_CONTROLS) &&
        el.closest('button,a,[role="tab"],[role="switch"],select')
      ) {
        a.cue('door');
      }
      if (
        el.closest(
          '.dot-group,.unofficial-overlay-pt,canvas.canvas-point-surface,[data-testid*="pin"]',
        )
      ) {
        clearTimeout(faceDelayTimer);
        faceDelayTimer = window.setTimeout(() => {
          faceDelayTimer = 0;
          setFace(3);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setFace(0), 1400);
        }, 380);
      }
    };
    const hover = (e: Event) => {
      if (cartridgeAudio.current) return;
      if (
        !matchMedia('(hover: hover)').matches ||
        !(e.target instanceof Element) ||
        e.target.closest(BESPOKE_CUE_CONTROLS) ||
        !e.target.closest('button,[role="tab"]') ||
        performance.now() - last < 220
      )
        return;
      last = performance.now();
      a.cue('tick');
    };
    const type = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]'))
      )
        return;
      if (e.key.length === 1) {
        cheat = (cheat + e.key.toLowerCase()).slice(-6);
        if (cheat.endsWith('iddqd')) pad.current(0);
        if (cheat.endsWith('idkfa')) pad.current(1);
        if (cheat.endsWith('idclip')) {
          a.arm();
          setFace(3);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setFace(0), 2600);
          window.dispatchEvent(new CustomEvent('doom-idclip'));
        }
      }
    };
    const offset = () => {
      frame = 0;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const d = `${Math.min(96, scrollY * 0.085)}px`;
        scene.current?.style.setProperty('--uac-depth', d);
        document.documentElement.style.setProperty('--uac-depth', d);
      }
    };
    const scroll = () => {
      ptr.moved = true;
      if (!frame) frame = requestAnimationFrame(offset);
    };
    const vis = () => {
      if (document.hidden) a.sleep();
    };
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('pointerdown', onPointerDownTrack, { passive: true, capture: true });
    document.addEventListener('pointermove', onPointerMoveTrack, { passive: true, capture: true });
    document.addEventListener('pointercancel', onPointerCancelTrack, {
      passive: true,
      capture: true,
    });
    document.addEventListener('pointerup', onPointerUpActivate, true);
    document.addEventListener('keydown', gestures, true);
    document.addEventListener('keydown', type);
    document.addEventListener('click', click);
    document.addEventListener('pointerover', hover);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('doom-pass', sync);
      window.removeEventListener('doom-frag', onFrag);
      window.removeEventListener('doom-peak', trace);
      window.removeEventListener('doom-service-code', onServiceCode);
      window.removeEventListener('doom-toggle-classic', onToggleClassic);
      window.removeEventListener('doom-toggle-pulse', onTogglePulse);
      window.removeEventListener('doom-direct', launch);
      window.removeEventListener('doom-mix', syncMix);
      window.removeEventListener('doom-sector-report', report);
      window.removeEventListener('doom-e1m1-first-pin', onE1M1FirstPin);
      document.removeEventListener('pointerdown', onPointerDownTrack, true);
      document.removeEventListener('pointermove', onPointerMoveTrack, true);
      document.removeEventListener('pointercancel', onPointerCancelTrack, true);
      document.removeEventListener('pointerup', onPointerUpActivate, true);
      document.removeEventListener('keydown', gestures, true);
      document.removeEventListener('keydown', type);
      document.removeEventListener('click', click);
      document.removeEventListener('pointerover', hover);
      document.removeEventListener('visibilitychange', vis);
      clearTimeout(timer.current);
      clearTimeout(meltTimer);
      clearTimeout(armTimer);
      clearTimeout(faceDelayTimer);
      cancelAnimationFrame(frame);
      a.close();
      cartridgeAudio.current?.close();
      cartridgeAudio.current = null;
      delete document.documentElement.dataset.doomMounted;
      delete document.documentElement.dataset.uacChannel;
      document.documentElement.style.removeProperty('--uac-depth');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (radio && /\/(?:infx|ubx|ubenchx|overview)(?:\/|$)/.test(path ?? '')) radio.chartEntry();
  }, [path, radio]);

  const channel = (n: number) => {
    setPal(n);
    radio?.station((['gate', 'division', 'complex'] as const)[n]);
    radio?.arm();
    document.documentElement.dataset.uacChannel = pals[n];
    try {
      localStorage.setItem('doom-channel', pals[n]);
    } catch {
      /* optional */
    }
  };
  const toggle = () => {
    radio?.switch();
    if (radio) {
      setFlags(radio.flags());
      if (radio.master()) {
        document.documentElement.dataset.doomMusicSwitchedOn = '1';
        window.dispatchEvent(new CustomEvent('doom-music-switched-on'));
      }
    }
  };
  const totalKills = pass.rank * 4 + pass.waves * 3 + frags;
  const audio = (
    <div className="uac-audio">
      <span className="uac-kill-tally" aria-label={L(`Kills ${totalKills}`, `击败 ${totalKills}`)}>
        {L('KILLS', '击败')} <b>{totalKills}</b>
      </span>
      <button
        aria-label={L('DOOM audio', 'DOOM 声音')}
        title={L('DOOM audio', 'DOOM 声音')}
        aria-pressed={radio?.master() ?? true}
        onClick={toggle}
      >
        {(radio?.master() ?? true) ? <Volume2 size={15} /> : <VolumeX size={15} />}
      </button>
    </div>
  );
  const names = [L('Hangar', '机库'), L('Argent lab', '银色实验室'), L('Inferno', '炼狱')];
  const runCartridge = (button: HTMLButtonElement, practiceMode = false) => {
    if (cartridgeAudio.current) return;
    open.current = button;
    wasRadioArmed.current = Boolean(radio?.armed());
    radio?.sleep();
    const cart = mixer('doom-game-beat');
    launchPath.current = location.pathname;
    cartridgeAudio.current = cart;
    cart.sync();
    cart.arm();
    setGamePractice(practiceMode);
    setGame(cart);
  };
  return (
    <>
      <div ref={scene} className="doom-scene" data-testid="doom-scene" aria-hidden="true">
        <div className="uac-sky-band" />
        <picture>
          <source media="(max-width:640px)" srcSet="/decorative/doom/doom-hell-mobile.webp" />
          <img src="/decorative/doom/doom-hell.webp" alt="" />
        </picture>
        <div className="uac-ridge" />
        <div className="uac-embers" />
      </div>
      {melt && (
        <div className="uac-arrival no-export" aria-hidden="true">
          <div className="uac-arrival-columns">
            {Array.from({ length: 20 }, (_, n) => (
              <i key={n} style={{ animationDelay: `${(n * 73) % 320}ms` }} />
            ))}
          </div>
          <img className="uac-arrival-marine" src="/decorative/doom/marine-walk.webp" alt="" />
          <img className="uac-arrival-shot" src="/decorative/doom/plasma.webp" alt="" />
          <img className="uac-arrival-caco" src="/decorative/doom/caco.webp" alt="" />
          <span>E1M1: HANGAR</span>
        </div>
      )}
      <ThemeHeaderToggles>{audio}</ThemeHeaderToggles>
      <Intermission path={path ?? '/'} zh={zh} />
      {!bootHold && (
        <section
          data-testid="doom-theme-banner"
          className="uac-wrap container mx-auto px-4 lg:px-8"
          data-subroute={compact}
          data-chart-route={chartRoute ? 'true' : undefined}
          data-ubx={(path ?? '').includes('/ubx') ? 'true' : undefined}
          data-folded={!expanded}
          aria-label={L('UAC control station', 'UAC 控制站')}
        >
          <section
            className="uac-briefing"
            data-compact={compact}
            aria-label={L('UAC mission briefing', 'UAC 任务简报')}
          >
            <div className="uac-briefing-window">
              <img
                className="uac-window-scene"
                src={`/decorative/doom/${['zigzag', 'mars', 'babel'][pal]}.webp`}
                alt=""
              />
              <img className="uac-window-mark" src="/decorative/doom/doom-logo.webp" alt="" />
              {!compact && (
                <button
                  type="button"
                  className="uac-launch uac-direct-launch"
                  onClick={(e) => runCartridge(e.currentTarget, false)}
                >
                  {L('Run DOOM', '运行 DOOM')} <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="uac-briefing-text">
              <small>
                {L('UNION AEROSPACE  /  FIELD TRANSMISSION', '联合航天集团  /  战地通讯')}
              </small>
              <strong>E1M1: HANGAR</strong>
              <span>
                {
                  [
                    L('E1M1 Research Station · Knee-Deep in the Dead', 'E1M1 研究站 · 深入尸海'),
                    L('Argent delivery channel', '银色能量运输频道'),
                    L('The Shores of Hell', '地狱海岸'),
                  ][pal]
                }
              </span>
              {!compact && (
                <div className="uac-briefing-links">
                  <Link
                    className="uac-freight-clue"
                    href={`${zh ? '/zh' : ''}/infx/inference?g_model=DeepSeek-R1-0528&i_prec=fp4,fp8&i_linelabel=0`}
                    onClick={() => {
                      try {
                        sessionStorage.setItem('doom-freight', 'ticket');
                      } catch {
                        /* optional */
                      }
                    }}
                  >
                    {L('E1M1 freight slip → Deliver to Mars Core', 'E1M1 货运单 → 送往火星核心')}
                  </Link>
                  <button
                    type="button"
                    className="uac-practice-direct"
                    data-testid="uac-practice-launch"
                    onClick={(e) => runCartridge(e.currentTarget, true)}
                  >
                    {L('1993 Practice', '1993 练习卡带')}
                  </button>
                  <span className="uac-open-progress">
                    {L(
                      `SECTORS ${pass.rank}/5 · KEYS ${pass.keys}/7`,
                      `扇区 ${pass.rank}/5 · 门卡 ${pass.keys}/7`,
                    )}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              className="uac-field-open uac-ticket-open"
              aria-expanded={expanded}
              aria-controls="uac-field-console"
              onClick={(e) => reveal(e.currentTarget)}
            >
              <Radio size={15} aria-hidden="true" />
              {L('Field console', '战地控制台')}
            </button>
          </section>
          {!compact && (
            <div
              className="uac-patrol no-export"
              aria-label={L(
                'Hangar patrol: marine ambushes Cacodemon',
                '机库巡逻：陆战队员伏击巨脑魔',
              )}
            >
              <small>{L('SECURITY CAM · PHOBOS / 01', '安保监控 · 火卫一 / 01')}</small>
              <i aria-hidden="true">
                <img src="/decorative/doom/marine-walk.webp" alt="" />
              </i>
              <i aria-hidden="true">
                <img src="/decorative/doom/caco.webp" alt="" />
              </i>
              <i aria-hidden="true">
                <img src="/decorative/doom/plasma.webp" alt="" />
              </i>
            </div>
          )}
          <HangarAnnex path={path ?? '/'}>
            <div
              id="uac-field-console"
              className="doom-theme-banner"
              hidden={!expanded}
              data-compact={compact ? 'true' : 'false'}
              data-keypad={keypad ? 'true' : undefined}
            >
              {compact && (
                <>
                  <div className="uac-briefing uac-station-approach">
                    <div className="uac-briefing-window">
                      <img
                        className="uac-window-scene"
                        src={`/decorative/doom/${['zigzag', 'mars', 'babel'][pal]}.webp`}
                        alt=""
                      />
                      <img
                        className="uac-window-mark"
                        src="/decorative/doom/doom-logo.webp"
                        alt=""
                      />
                      <button
                        type="button"
                        className="uac-direct-launch"
                        onClick={(e) => runCartridge(e.currentTarget, false)}
                      >
                        {L('Run DOOM', '运行 DOOM')} <ChevronRight size={14} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="uac-briefing-text">
                      <small>
                        {L('UNION AEROSPACE  /  RESEARCH STATION', '联合航天集团  /  研究站')}
                      </small>
                      <strong>E1M1: HANGAR</strong>
                      <span>
                        {
                          [
                            L(
                              'E1M1 Research Station · Knee-Deep in the Dead',
                              'E1M1 研究站 · 深入尸海',
                            ),
                            L('Argent delivery channel', '银色能量运输频道'),
                            L('The Shores of Hell', '地狱海岸'),
                          ][pal]
                        }
                      </span>
                    </div>
                  </div>
                  <div
                    className="uac-patrol no-export"
                    aria-label={L(
                      'Hangar patrol: marine ambushes Cacodemon',
                      '机库巡逻：陆战队员伏击巨脑魔',
                    )}
                  >
                    <small>{L('SECURITY CAM · PHOBOS / 01', '安保监控 · 火卫一 / 01')}</small>
                    <i aria-hidden="true">
                      <img src="/decorative/doom/marine-walk.webp" alt="" />
                    </i>
                    <i aria-hidden="true">
                      <img src="/decorative/doom/caco.webp" alt="" />
                    </i>
                    <i aria-hidden="true">
                      <img src="/decorative/doom/plasma.webp" alt="" />
                    </i>
                  </div>
                </>
              )}
              <div className="uac-guide-frame">
                <FieldGuide zh={zh} radio={radio} />
              </div>
              <div className="uac-console">
                <div className="uac-portrait" data-god={Boolean(pass.cheats & 1)}>
                  <div
                    role="img"
                    aria-label={L('Marine status portrait', '陆战队员状态头像')}
                    className="uac-face"
                    style={{
                      backgroundPosition: `${(face || (pass.cheats & 1 ? 4 : page % 3)) * 20}% bottom`,
                    }}
                  />
                </div>
                <button
                  className="uac-log"
                  title={L('Next station log', '下一条站点日志')}
                  onClick={() => {
                    setCaption('');
                    setPage((v) => (v + 1) % logs.length);
                    radio?.cue('tick');
                  }}
                >
                  <small>
                    <Radio size={11} /> {L('STATION LOG', '站点日志')} /{' '}
                    {String(page + 1).padStart(2, '0')}
                  </small>
                  <span>
                    {caption ||
                      (!page && pass.rank > 0
                        ? L(
                            `E1M${pass.rank} secure · ${pass.scrap} salvage · armory ${pass.upgrades.join('/')}`,
                            `E1M${pass.rank} 已通关 · ${pass.scrap} 零件 · 军械库 ${pass.upgrades.join('/')}`,
                          )
                        : logs[page][i])}{' '}
                    <ChevronRight size={12} />
                  </span>
                </button>
                <button
                  type="button"
                  className="uac-cards"
                  aria-label={L('Saved keycard and sector trophies', '已保存的门卡与扇区奖杯')}
                  onClick={() => {
                    radio?.arm();
                    radio?.cue('tick');
                    setCaption(
                      L(
                        `Trophy rack · keys ${pass.keys}/7 · sectors ${pass.rank}/5 · kills ${totalKills}`,
                        `奖杯架 · 门卡 ${pass.keys}/7 · 扇区 ${pass.rank}/5 · 击败 ${totalKills}`,
                      ),
                    );
                  }}
                >
                  {[0, 1, 2].map((n) => (
                    <i key={n} data-on={Boolean(pass.keys & (1 << n))} title={names[n]} />
                  ))}
                  {[0, 1, 2].map((n) => (
                    <i
                      key={n + 3}
                      data-skull="true"
                      data-on={pass.rank > n || Boolean(pass.cheats & (1 << (n % 2)))}
                      title={`E1M${n + 1}`}
                    />
                  ))}
                </button>
                <button
                  className="uac-launch"
                  onClick={(e) => runCartridge(e.currentTarget, false)}
                >
                  <span>
                    {L('Run DOOM', '运行 DOOM')} <ChevronRight size={18} />
                  </span>
                  <small>
                    {L('SECTORS', '扇区')} {pass.rank}/5
                  </small>
                </button>
              </div>
              <div className="uac-rail">
                <div className="uac-dials">
                  {names.map((n, j) => (
                    <button
                      key={n}
                      aria-pressed={pal === j}
                      onClick={() => channel(j)}
                      title={
                        [
                          L('Hangar radio: At Doom’s Gate', '机库广播：毁灭之门'),
                          L('Argent radio: BFG Division', '银色广播：BFG 部门'),
                          L(
                            'Inferno radio: The Only Thing They Fear Is You',
                            '炼狱广播：他们唯一畏惧的就是你',
                          ),
                        ][j]
                      }
                    >
                      <i />
                      {n}
                    </button>
                  ))}
                </div>
                <div className="uac-aux">
                  <button type="button" className="uac-field-close" onClick={closeConsole}>
                    {L('Close console', '收起控制台')}
                  </button>
                  <button
                    aria-pressed={marks}
                    aria-label={L('Chart stencils', '图表模板')}
                    title={L('Chart stencils', '图表模板')}
                    onClick={() => {
                      setMarks(!marks);
                      try {
                        localStorage.setItem('doom-marks', String(!marks));
                      } catch {
                        /* optional */
                      }
                    }}
                  >
                    <ScanLine size={13} />
                  </button>
                  <button aria-expanded={keypad} onClick={() => setKeypad(!keypad)}>
                    <KeyRound size={12} />
                    {L('Keypad', '键盘')}
                  </button>
                  <span className="uac-mobile-audio">{audio}</span>
                </div>
              </div>
              {keypad && (
                <div className="uac-keypad">
                  <span>{L('Service codes', '维护代码')}</span>
                  <button onClick={() => secret(0)}>IDDQD</button>
                  <button onClick={() => secret(1)}>IDKFA</button>
                  <button
                    onClick={() => {
                      radio?.arm();
                      setFace(3);
                      clearTimeout(timer.current);
                      timer.current = window.setTimeout(() => setFace(0), 2600);
                      window.dispatchEvent(new CustomEvent('doom-idclip'));
                    }}
                  >
                    IDCLIP
                  </button>
                  <span>
                    {L('Record', '纪录')} {pass.best} · {L('Surges', '浪潮')} {pass.waves}
                  </span>
                </div>
              )}
              <div className="uac-soundboard">
                <span>{L('UAC AUDIO BUS', 'UAC 音频总线')}</span>
                {(['music', 'effects'] as const).map((part, n) => (
                  <button
                    key={part}
                    aria-pressed={flags[n]}
                    onClick={() => {
                      radio?.mixPart(part);
                      if (radio) {
                        const nextFlags = radio.flags();
                        setFlags(nextFlags);
                        if (part === 'music' && nextFlags[0]) {
                          document.documentElement.dataset.doomMusicSwitchedOn = '1';
                          window.dispatchEvent(new CustomEvent('doom-music-switched-on'));
                        }
                      }
                    }}
                  >
                    {n ? L('Effects', '音效') : L('Music', '音乐')}
                  </button>
                ))}
                <button
                  onClick={() => {
                    radio?.station('pulse');
                    radio?.arm();
                    document.documentElement.dataset.doomMusicSwitchedOn = '1';
                  }}
                >
                  {L('Industrial pulse', '工业脉冲')}
                </button>
                <button
                  onClick={() => {
                    radio?.station('gate');
                    radio?.arm();
                    document.documentElement.dataset.doomMusicSwitchedOn = '1';
                  }}
                >
                  {L('E1M1 radio', 'E1M1 电台')}
                </button>
                <button
                  onClick={() => {
                    radio?.station('fm-tower');
                    radio?.arm();
                  }}
                >
                  {L('Lost FM · 3 sides', '失落电台 · 三首轮播')}
                </button>
                <button aria-pressed={classic} onClick={() => setClassic(!classic)}>
                  {L('Classic scanner plates', '经典扫描标记')}
                </button>
              </div>
              <aside className="uac-earth" aria-label={L('Earth distress signal', '地球求救信号')}>
                <img src="/decorative/doom/earth.webp" alt="" />
                <img src="/decorative/doom/crucible.webp" alt="" />
                <div>
                  <small>{L('ARC / SURFACE RELAY', 'ARC / 地表中继站')}</small>
                  <strong>{L('Hell on Earth', '人间地狱')}</strong>
                  <span>
                    {L('Crucible telemetry · transmission retained', '熔炉遥测 · 信号已保留')}
                  </span>
                </div>
              </aside>
            </div>
          </HangarAnnex>
          <span role="status" className="sr-only">
            {caption}
          </span>
        </section>
      )}
      {game && (
        <Suspense fallback={null}>
          <Cartridge
            radio={game}
            initialPractice={gamePractice}
            onClose={() => {
              cartridgeAudio.current?.close();
              cartridgeAudio.current = null;
              setGame(null);
              setGamePractice(false);
              if (wasRadioArmed.current) radio?.arm();
              requestAnimationFrame(() => open.current?.focus());
            }}
          />
        </Suspense>
      )}
    </>
  );
}
