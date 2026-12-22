'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

import { useLocale } from '@/lib/i18n/use-locale';

import { playClip } from './csgo-audio';
import { CsgoToggles } from './csgo-toggles';
import {
  CSGO_LINE_EVENT,
  CSGO_LINES,
  CSGO_MAPS,
  CSGO_MEMES,
  chartMemeNote,
  cueCsgoLine,
  emitCsgoLine,
  pairText,
  type CsgoLineId,
} from './csgo-radio';
import { chartSettled } from './csgo-geo';
import { csgoCopy } from './csgo-strings';
import {
  CSGO_SAVE_EVENT,
  CSGO_SCORE_EVENT,
  CSGO_SIDES,
  type CsgoSide,
  mergeSave,
  prefersReducedMotion,
  rankOf,
  readSave,
  readScore,
  readSide,
  writeSide,
} from './csgo-store';

/** How long a call a play has just made keeps the radio strip before an ambient call may take it. */
const PLAY_CALL_HOLD = 3000;

const CsgoGameDialog = dynamic(() => import('./csgo-game'), { ssr: false });

function clockLabel(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return `${mins}:${rest}`;
}

/** A radio press is the visitor's own call: it goes to the radio stack every time, past the 20 s event throttle. */
function say(id: CsgoLineId, clip?: 'accept' | 'ez' | 'ten' | 'bombpl') {
  emitCsgoLine(id);
  if (clip) playClip(clip);
}

export function CsgoBanner({ toast }: { toast: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const copy = csgoCopy(locale);
  const home = pathname === '/' || pathname === '/zh';
  const [open, setOpen] = useState(false);
  const [radio, setRadio] = useState(false);
  const [side, setSide] = useState<CsgoSide>('ct');
  const [score, setScore] = useState(readScore);
  const [save, setSave] = useState(readSave);
  const [splash, setSplash] = useState(0);
  const [clock, setClock] = useState(115);
  const [line, setLine] = useState('');
  // A meme waiting for the chart to settle owns the line only until something else writes it. The
  // payoff names the meme the line belongs to, or is empty for a map callout.
  const memeTimer = useRef(0);
  const writeLine = (text: string, meme = '') => {
    window.clearTimeout(memeTimer.current);
    setLine(text);
    setPayoff(meme);
  };
  const [pairs, setPairs] = useState<string[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [payoff, setPayoff] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [defuse, setDefuse] = useState(false);
  const [eggNext, setEggNext] = useState(false);
  const [lost, setLost] = useState(false);
  const [eggDone, setEggDone] = useState(false);
  const [mapName, setMapName] = useState('Dust II');
  const [poseLock, setPoseLock] = useState(0);
  const [tPose, setTPose] = useState<'idle' | 'aim' | 'plant'>('idle');

  const pathRef = useRef(pathname);
  useEffect(() => {
    if (pathRef.current !== pathname) {
      setOpen(false);
      document.body.style.overflow = '';
      if (document.pointerLockElement) void document.exitPointerLock();
    }
    pathRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const onPop = () => {
      setOpen(false);
      document.body.style.overflow = '';
      if (document.pointerLockElement) void document.exitPointerLock();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const readMap = () => setMapName(document.documentElement.dataset.csgoMap || 'Dust II');
    readMap();
    const watch = new MutationObserver(readMap);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-csgo-map'],
    });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => setScore({ ...readScore() });
    sync();
    window.addEventListener(CSGO_SCORE_EVENT, sync);
    // Half-time swaps the side on the page for this visit only; the buttons follow it.
    const follow = () => {
      const now = document.documentElement.dataset.csgoSide;
      if (now === 'ct' || now === 't' || now === 'night' || now === 'day') setSide(now);
    };
    const watch = new MutationObserver(follow);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-csgo-side'],
    });
    return () => {
      window.removeEventListener(CSGO_SCORE_EVENT, sync);
      watch.disconnect();
    };
  }, []);

  useEffect(() => {
    setSide(readSide());
    const sync = () => setSave(readSave());
    window.addEventListener(CSGO_SAVE_EVENT, sync);
    return () => window.removeEventListener(CSGO_SAVE_EVENT, sync);
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('csgo-lines-found');
      if (saved) setFound(saved.split(',').filter(Boolean));
      setEggDone(sessionStorage.getItem('csgo-egg') === 'defused');
    } catch {
      /* private mode */
    }
  }, [pathname]);

  useEffect(() => {
    let tries = 0;
    let drop = 0;
    const mark = window.setInterval(() => {
      tries += 1;
      // The stock 404 page's own heading, not any page that happens to quote the phrase.
      const missing = [...document.querySelectorAll('h1')].some((h1) => {
        const text = h1.textContent?.trim();
        return text === 'Page Not Found' || text === '页面不存在';
      });
      if (!missing && tries < 16) return;
      window.clearInterval(mark);
      setLost(missing);
      if (!missing) return;
      setPairs((current) =>
        ['fallback', ...current.filter((item) => item !== 'fallback')].slice(0, 2),
      );
      cueCsgoLine('fallback');
      drop = window.setTimeout(() => {
        setPairs((current) => current.filter((item) => item !== 'fallback'));
      }, 5500);
    }, 300);
    return () => {
      window.clearInterval(mark);
      window.clearTimeout(drop);
    };
  }, [pathname]);

  useEffect(() => {
    const onMeme = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const meme = CSGO_MEMES.find((row) => row.id === id);
      if (!meme) return;
      const text = locale === 'zh' ? meme.zh : meme.en;
      setPayoff(id);
      // The count is read from the settled chart: wait for the plot to stop moving (up to 3 s).
      let tries = 0;
      const show = () => {
        const settled = chartSettled();
        if (!settled && tries < 12) {
          tries += 1;
          memeTimer.current = window.setTimeout(show, 250);
          return;
        }
        const note = chartMemeNote(id, locale);
        setLine(note ? `${text} ${note}` : text);
      };
      window.clearTimeout(memeTimer.current);
      setLine(text);
      show();
    };
    window.addEventListener('csgo-meme', onMeme);
    return () => {
      window.removeEventListener('csgo-meme', onMeme);
      window.clearTimeout(memeTimer.current);
    };
  }, [locale]);

  useEffect(() => {
    // A call a play has just made stays in the strip for a beat: the ambient smoke call (one per puff) waits behind it.
    const playCalls = ['knife', 'rush', 'wallbang', 'noscope', 'ace'];
    let held: { id: string; until: number } | null = null;
    const onLine = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!pairText(id)) return;
      const now = Date.now();
      if (playCalls.includes(id)) held = { id, until: now + PLAY_CALL_HOLD };
      setFound((current) => {
        if (current.includes(id)) return current;
        const next = [...current, id];
        try {
          sessionStorage.setItem('csgo-lines-found', next.join(','));
        } catch {
          /* private mode */
        }
        return next;
      });
      if (id === 'smoke' && held && held.until > now) {
        const after = held;
        window.setTimeout(
          () => {
            setPairs((current) => (current[0] === after.id ? ['smoke'] : current));
          },
          after.until - now + 40,
        );
        return;
      }
      setPairs((current) => [id, ...current.filter((item) => item !== id)].slice(0, 1));
    };
    window.addEventListener(CSGO_LINE_EVENT, onLine);
    return () => window.removeEventListener(CSGO_LINE_EVENT, onLine);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(
      () => setSplash((index) => (index + 1) % copy.splash.length),
      5200,
    );
    return () => window.clearInterval(timer);
  }, [copy.splash.length]);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(
      () => setClock((value) => (value <= 0 ? 115 : value - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const rank = rankOf(save);
  const rankLabel = locale === 'zh' ? rank.zh : rank.en;
  const [pose, setPose] = useState<'idle' | 'aim' | 'fire'>('idle');
  const [react, setReact] = useState('');
  const medals = [
    { id: 'silver', en: 'Silver', zh: '白银' },
    { id: 'ace', en: 'Ace', zh: '五杀' },
    { id: 'rushb', en: 'Rush B', zh: 'Rush B' },
    { id: 'plant', en: 'Plant', zh: '下包' },
    { id: 'defuse', en: 'Defuse', zh: '拆包' },
    { id: 'awp', en: 'AWP', zh: 'AWP' },
    { id: 'major', en: 'Major', zh: 'Major' },
    { id: 'global', en: 'Global', zh: '全球精英' },
  ];

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const order = ['idle', 'aim', 'fire'] as const;
    const tOrder = ['idle', 'aim', 'plant'] as const;
    const timer = window.setInterval(() => {
      if (Date.now() < poseLock) return;
      setPose((current) => order[(order.indexOf(current) + 1) % order.length] ?? 'idle');
      setTPose((current) => tOrder[(tOrder.indexOf(current) + 1) % tOrder.length] ?? 'idle');
    }, 1800);
    return () => window.clearInterval(timer);
  }, [poseLock]);
  return (
    <div
      className="container mx-auto px-4 lg:px-8"
      data-testid="csgo-theme-banner"
      data-banner-compact={home ? 'false' : 'true'}
    >
      <div
        className="csgo-theme-banner"
        data-compact={home ? 'false' : 'true'}
        data-open={drawer ? 'true' : 'false'}
        data-radio={radio ? 'true' : 'false'}
      >
        <div className="csgo-phone-strip" data-testid="csgo-phone-strip">
          <span>CT</span>
          <span>T</span>
          <span>
            {locale === 'zh'
              ? (CSGO_MAPS.find((map) => map.id === mapName)?.zh.split('。')[0] ?? '炙热沙城 II')
              : mapName}
          </span>
        </div>
        <div className="csgo-banner-top csgo-brand">
          <img
            src="/decorative/csgo/csgo-logo.webp"
            alt="Counter-Strike: Global Offensive"
            width={243}
            height={69}
            decoding="async"
          />
          <span
            className="csgo-map-label text-xs font-mono tracking-eyebrow text-primary"
            data-testid="csgo-map-label"
          >
            {locale === 'zh'
              ? (CSGO_MAPS.find((map) => map.id === mapName)?.zh.split('。')[0] ?? '炙热沙城 II')
              : mapName.toUpperCase()}
          </span>
          <div className="csgo-brand-copy">
            <div className="csgo-word">{copy.word}</div>
            <div className="csgo-tag text-sm">{copy.tag}</div>
          </div>
        </div>
        <div className="csgo-glance">
          <img
            className="csgo-glance-still"
            src="/decorative/csgo/fp-hud.webp"
            alt={
              locale === 'zh'
                ? '第一人称步枪、雷达和计分板'
                : 'First-person rifle, radar and scoreboard'
            }
            width={1280}
            height={720}
            decoding="async"
          />
          <span className="csgo-sticker" data-testid="csgo-sticker-iwnl">
            IWNL
          </span>
          <div className="csgo-figures" data-testid="csgo-figures">
            <figure
              className="csgo-fig"
              data-side="ct"
              data-pose={pose}
              data-testid="csgo-fig-ct"
              onClick={() => {
                setPose('fire');
                setReact('duck');
                setTPose('plant');
                setPoseLock(Date.now() + 3200);
                window.setTimeout(() => setReact(''), 2400);
              }}
            >
              <img
                src="/decorative/csgo/fig-ct.webp"
                alt={
                  locale === 'zh'
                    ? '反恐精英，海豹突击队士兵'
                    : 'Counter-Terrorist, Seal Team 6 soldier'
                }
                width={297}
                height={663}
              />
              <figcaption>CT</figcaption>
            </figure>
            <figure
              className="csgo-fig"
              data-side="t"
              data-pose={react === 'duck' ? 'duck' : tPose}
              data-react={react}
              data-testid="csgo-fig-t"
              onClick={() => {
                setTPose((current) =>
                  current === 'idle' ? 'aim' : current === 'aim' ? 'plant' : 'idle',
                );
                setPose('aim');
                setPoseLock(Date.now() + 3200);
              }}
            >
              <img
                src="/decorative/csgo/fig-t.webp"
                alt={locale === 'zh' ? '恐怖分子，精英小队' : 'Terrorist, Elite Crew'}
                width={242}
                height={640}
              />
              <figcaption>T</figcaption>
            </figure>
          </div>
        </div>
        <div className="csgo-score" aria-label={locale === 'zh' ? '比分' : 'Score'}>
          <span data-side="ct" data-testid="csgo-score-ct">
            CT {score.ct}
          </span>
          <strong>{clockLabel(clock)}</strong>
          <span data-side="t" data-testid="csgo-score-t">
            T {score.t}
          </span>
          <span className="csgo-score-extra" data-testid="csgo-score-round">
            R{score.round}
          </span>
          <span className="csgo-score-extra">$800</span>
          <span className="csgo-score-extra">HP 100</span>
          <span className="csgo-score-extra">{locale === 'zh' ? '护甲' : 'ARMOR'}</span>
          <span data-testid="csgo-kits">
            {copy.kits} {save.kits.length}
          </span>
          <div className="csgo-line-stack">
            {pairs.map((id) => {
              const pair = pairText(id);
              if (!pair) return null;
              return (
                <p key={id} className="csgo-line" data-testid="csgo-line" data-line={id}>
                  <span lang={locale === 'zh' ? 'zh' : 'en'}>
                    {locale === 'zh' ? pair.zh : pair.en}
                  </span>
                </p>
              );
            })}
          </div>
        </div>
        <div className="csgo-rank">
          <div className="text-3xs">{copy.rank}</div>
          <strong>{rankLabel}</strong>
          <div className="text-3xs">
            {'★'.repeat(Math.min(5, rank.stars)) || '—'} {rank.stars} {copy.stars}
          </div>
          <div className="text-3xs">
            {copy.best} {save.bestEndless}
          </div>
        </div>
        <div className="csgo-medals" data-testid="csgo-medals">
          {medals.map((medal) => (
            <span
              key={medal.id}
              data-earned={save.medals[medal.id] || medal.id === 'silver' ? 'true' : 'false'}
            >
              {locale === 'zh' ? medal.zh : medal.en}
            </span>
          ))}
        </div>
        <div className="csgo-cast">
          <img src="/decorative/csgo/loc-b.webp" alt="" width={180} height={100} />
          <img
            src="/decorative/csgo/loc-mirage.webp"
            alt=""
            width={180}
            height={100}
            data-testid="csgo-still-mirage"
          />
          <img
            src="/decorative/csgo/loc-overpass.webp"
            alt=""
            width={180}
            height={100}
            data-testid="csgo-still-overpass"
          />
        </div>
        <p className="csgo-splash">{copy.splash[splash] ?? copy.splash[0]}</p>
        <div className="csgo-banner-actions">
          <div className="csgo-side-row" role="group" aria-label={copy.sides.ct}>
            {CSGO_SIDES.map((id) => (
              <button
                key={id}
                type="button"
                data-side={id}
                data-testid={`csgo-side-${id}`}
                aria-pressed={side === id}
                onClick={() => {
                  setSide(id);
                  writeSide(id);
                  say(
                    id === 't' ? 'go' : id === 'night' ? 'hold' : id === 'day' ? 'clear' : 'roger',
                    'accept',
                  );
                }}
              >
                {copy.sides[id]}
              </button>
            ))}
          </div>
          <div className="csgo-maps" role="group" aria-label={locale === 'zh' ? '地图' : 'Maps'}>
            {CSGO_MAPS.map((map) => (
              <button
                key={map.id}
                type="button"
                data-testid={`csgo-map-${map.id.toLowerCase().replaceAll(' ', '-')}`}
                onClick={() => {
                  writeLine(locale === 'zh' ? map.zh : map.en);
                  document.documentElement.dataset.csgoMap = map.id;
                }}
              >
                {map.id}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-testid="csgo-play"
            onClick={() => {
              say('follow', 'accept');
              setOpen(true);
            }}
          >
            {copy.play}
          </button>
          <button
            type="button"
            data-testid="csgo-jump-btn"
            onClick={() => {
              document.documentElement.dataset.csgoJump = String(Date.now());
              window.dispatchEvent(new Event('csgo-jump'));
              say('coldzera');
            }}
          >
            {locale === 'zh' ? '冷神跳枪' : 'Coldzera'}
          </button>
          <button
            type="button"
            data-testid="csgo-radio"
            aria-expanded={radio}
            onClick={() => setRadio((value) => !value)}
          >
            {locale === 'zh' ? '无线电' : 'Radio'}
          </button>
          <button
            type="button"
            data-csgo-silent
            data-testid="csgo-defuse-btn"
            aria-label={copy.eggBomb}
            onClick={() => {
              if (pathname.includes('/inference')) {
                setDefuse(true);
                setEggNext(true);
                document.documentElement.dataset.csgoDefuse = String(Date.now());
                try {
                  sessionStorage.setItem('csgo-egg', 'defused');
                } catch {
                  /* private mode */
                }
                setEggDone(true);
                window.setTimeout(() => setDefuse(false), 5500);
                return;
              }
              const next = mergeSave({ xp: readSave().xp + 80, medal: { id: 'defuse', tier: 1 } });
              setSave(next);
              say('backup', 'bombpl');
            }}
          >
            C4
          </button>
          <button
            type="button"
            data-testid="csgo-loadout"
            aria-expanded={drawer}
            onClick={() => setDrawer((value) => !value)}
          >
            {locale === 'zh' ? '装备' : 'Loadout'}
          </button>
          <CsgoToggles placement="banner" />
        </div>
        {radio ? (
          <div className="csgo-radio">
            {CSGO_LINES.map((row) => (
              <button key={row.id} type="button" onClick={() => say(row.id, 'accept')}>
                {locale === 'zh' ? row.zh : row.en}
              </button>
            ))}
            {CSGO_MEMES.map((meme) => (
              <button
                key={meme.id}
                type="button"
                data-testid={`csgo-meme-${meme.id}`}
                onClick={() => {
                  const note = chartMemeNote(meme.id, locale);
                  const text = locale === 'zh' ? meme.zh : meme.en;
                  writeLine(note ? `${text} ${note}` : text, meme.id);
                  if (meme.id === 'ez') playClip('ez');
                  if (meme.id === 'redraw') {
                    const root = document.documentElement;
                    if (root.dataset.csgoRedraw) delete root.dataset.csgoRedraw;
                    else root.dataset.csgoRedraw = '1';
                  }
                }}
              >
                {meme.label}
              </button>
            ))}
          </div>
        ) : null}
        {home ? (
          <a
            className="csgo-egg-clue"
            data-testid="csgo-egg-clue"
            href={`${locale === 'zh' ? '/zh' : ''}/infx/inference?g_model=DeepSeek-R1-0528`}
            onClick={() => {
              try {
                sessionStorage.setItem('csgo-egg', 'clue');
              } catch {
                /* private mode */
              }
            }}
          >
            {locale === 'zh'
              ? '炸弹在图表上。去拆。'
              : 'The bomb is on the chart. Defuse it there.'}
          </a>
        ) : null}
        {home ? (
          <ul className="csgo-line-index" data-testid="csgo-line-index">
            {CSGO_LINES.filter((row) => row.id !== 'coldzera').map((row) => (
              <li
                key={row.id}
                data-found={found.includes(row.id) ? 'true' : 'false'}
                data-line={row.id}
              >
                {locale === 'zh' ? row.zh : row.en}
              </li>
            ))}
          </ul>
        ) : null}
        {defuse ? (
          <div className="csgo-defuse" data-testid="csgo-defuse">
            <img src="/decorative/csgo/loc-overpass.webp" alt="" width={180} height={100} />
            <p>
              {locale === 'zh'
                ? `奥拉夫。火里拆包。死亡游乐园。${clockLabel(clock)}`
                : `Olofmeister. Defuse in the flames. Overpass. ${clockLabel(clock)}`}
            </p>
          </div>
        ) : null}
        {eggNext ? (
          <a
            className="csgo-egg-next"
            data-testid="csgo-egg-next"
            href={`${locale === 'zh' ? '/zh' : ''}/this-route-does-not-exist`}
          >
            {locale === 'zh' ? '这一回合在缺失页结束。' : 'The round ends on a missing page.'}
          </a>
        ) : null}
        {lost && eggDone ? (
          <p className="csgo-egg-payoff" data-testid="csgo-egg-payoff">
            {locale === 'zh'
              ? '区域安全。波士顿是翻盘。这一页不是。'
              : 'Sector clear. Boston was the comeback. This page is not.'}
          </p>
        ) : null}
        {toast ? <p className="csgo-splash">{toast}</p> : null}
      </div>
      {home ? null : (
        <div className="csgo-drawer" data-testid="csgo-drawer">
          <button
            type="button"
            data-testid="csgo-play-phone"
            onClick={() => {
              say('follow', 'accept');
              setOpen(true);
            }}
          >
            {copy.play}
          </button>
          <button
            type="button"
            data-testid="csgo-board-btn"
            onClick={() => window.dispatchEvent(new Event('csgo-board'))}
          >
            {locale === 'zh' ? '计分板' : 'Scoreboard'}
          </button>
          <button
            type="button"
            data-testid="csgo-buy-btn"
            onClick={() => window.dispatchEvent(new Event('csgo-buy'))}
          >
            {locale === 'zh' ? '购买' : 'Buy wheel'}
          </button>
          <button
            type="button"
            data-testid="csgo-scope-btn"
            onClick={() => window.dispatchEvent(new Event('csgo-scope'))}
          >
            {locale === 'zh' ? '开镜' : 'Scope'}
          </button>
        </div>
      )}
      {line ? (
        <p className="csgo-payoff" data-testid="csgo-payoff" data-meme={payoff || undefined}>
          {line}
        </p>
      ) : null}
      {open ? (
        <CsgoGameDialog
          locale={locale}
          onClose={() => {
            setOpen(false);
            window.setTimeout(() => {
              document.querySelector<HTMLButtonElement>('[data-testid="csgo-play"]')?.focus();
            }, 0);
          }}
        />
      ) : null}
    </div>
  );
}
