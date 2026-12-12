import { CSGO_AUDIO_EVENT, musicOn, soundOn } from './csgo-store';

/**
 * Radio clips from the theme folder, plus a procedural bed if the loop cannot start.
 * Nothing plays before a tap, a click or a key press; a swipe or a scroll never counts. Wired, not listened to.
 */

const CLIPS = {
  bombpl: '/decorative/csgo/bombpl.ogg',
  bombdef: '/decorative/csgo/bombdef.ogg',
  ctwin: '/decorative/csgo/ctwin.ogg',
  terwin: '/decorative/csgo/terwin.ogg',
  click: '/decorative/csgo/ui-click.ogg',
  accept: '/decorative/csgo/ui-accept.ogg',
  beep: '/decorative/csgo/c4-beep.ogg',
  tick: '/decorative/csgo/c4-tick.ogg',
  awp: '/decorative/csgo/awp.ogg',
  nice: '/decorative/csgo/very-nice.ogg',
  ez: '/decorative/csgo/ez4ence-start.ogg',
  ten: '/decorative/csgo/ez4ence-ten.ogg',
  loop: '/decorative/csgo/ez4ence-loop.ogg',
  molotov: '/decorative/csgo/molotov-burst.ogg',
  kit: '/decorative/csgo/kit-click.ogg',
  horn: '/decorative/csgo/halftime-horn.ogg',
  vopos: '/decorative/csgo/vo-in-position.ogg',
  voclear: '/decorative/csgo/vo-sector-clear.ogg',
  vosmoke: '/decorative/csgo/vo-smoke-out.ogg',
  volets: '/decorative/csgo/vo-lets-go.ogg',
  kitequip: '/decorative/csgo/kit-equip.ogg',
  knife: '/decorative/csgo/knife-clash.ogg',
  vorush: '/decorative/csgo/vo-rush-b.ogg',
  wallbang: '/decorative/csgo/wallbang.ogg',
  door: '/decorative/csgo/door-stuck.ogg',
  flashpop: '/decorative/csgo/flash-pop.ogg',
  buy: '/decorative/csgo/buy-item.ogg',
  headshot: '/decorative/csgo/headshot.ogg',
} as const;

type ClipId = keyof typeof CLIPS;

let unlocked = false;
let loopEl: HTMLAudioElement | null = null;
let loopOn = false;

interface Drive {
  intensity: number;
  heat: number;
}

const CLICKABLE =
  'button, a, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], [role="checkbox"], summary, [data-slot="button"]';

let ctx: AudioContext | null = null;
let musicGain: GainNode | null = null;
let sfxGain: GainNode | null = null;
let timer = 0;
let step = 0;
let drive: Drive = { intensity: 0.15, heat: 0.2 };
let ducked = false;
let started = false;

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain.gain.value = 0.05;
    sfxGain.gain.value = 0.18;
    musicGain.connect(ctx.destination);
    sfxGain.connect(ctx.destination);
  }
  return ctx;
}

function blip(freq: number, dur: number, type: OscillatorType, gain = 0.2, slide = 0) {
  if (!unlocked || !soundOn()) return;
  const audio = context();
  if (!audio || !sfxGain) return;
  const osc = audio.createOscillator();
  const amp = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audio.currentTime);
  if (slide)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audio.currentTime + dur);
  amp.gain.setValueAtTime(gain, audio.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  osc.connect(amp);
  amp.connect(sfxGain);
  osc.start();
  osc.stop(audio.currentTime + dur + 0.02);
}

function noise(dur: number, gain = 0.15, band = 1800) {
  if (!unlocked || !soundOn()) return;
  const audio = context();
  if (!audio || !sfxGain) return;
  const length = Math.floor(audio.sampleRate * dur);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = audio.createBufferSource();
  src.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = band;
  const amp = audio.createGain();
  amp.gain.value = gain;
  src.connect(filter);
  filter.connect(amp);
  amp.connect(sfxGain);
  src.start();
}

function tickMusic() {
  const audio = context();
  if (!audio || !musicGain || !musicOn()) return;
  if (audio.state === 'suspended') {
    // The bed waits for the context to run, then plays its first beat. A context the theme has
    // since closed, or music switched off meanwhile, ends the wait.
    void audio.resume().then(
      () => {
        if (ctx === audio && audio.state === 'running' && started && musicOn()) tickMusic();
      },
      () => undefined,
    );
    return;
  }
  const tempo = 92 + drive.intensity * 56;
  const beat = 60 / tempo;
  const now = audio.currentTime;
  const root = ducked ? 98 : 110;
  const notes = [root, root * 1.25, root * 1.5, root * 2];
  const freq = notes[step % notes.length]!;
  const osc = audio.createOscillator();
  const filter = audio.createBiquadFilter();
  const amp = audio.createGain();
  osc.type = step % 4 === 0 ? 'sawtooth' : 'square';
  osc.frequency.value = freq / (step % 8 > 5 ? 2 : 1);
  filter.type = 'lowpass';
  filter.frequency.value = 280 + (1 - drive.heat) * 1600 + drive.intensity * 400;
  amp.gain.setValueAtTime(ducked ? 0.04 : 0.07, now);
  amp.gain.exponentialRampToValueAtTime(0.001, now + beat * 0.85);
  osc.connect(filter);
  filter.connect(amp);
  amp.connect(musicGain);
  osc.start(now);
  osc.stop(now + beat);
  if (step % 2 === 0) noise(0.03, ducked ? 0.02 : 0.04, 4200);
  step = (step + 1) % 32;
  try {
    window.sessionStorage.setItem('csgo-music-step', String(step));
  } catch {
    // Private mode can reject sessionStorage. The bed still plays.
  }
  window.clearTimeout(timer);
  timer = window.setTimeout(tickMusic, beat * 1000);
}

/**
 * The procedural bed stands in when the loop file fails. A failure from an element stopCsgoAudio has
 * already dropped (clearing its src raises an error and rejects play) is the theme leaving, not a failure.
 */
function loopFailed(el: HTMLAudioElement) {
  if (loopEl !== el || !unlocked) return;
  loopOn = false;
  if (!started && musicOn()) {
    started = true;
    tickMusic();
  }
}

function startLoop() {
  if (!musicOn() || !unlocked) return;
  if (loopOn && loopEl && !loopEl.paused) return;
  if (!loopEl) {
    const created = new Audio(CLIPS.loop);
    created.loop = true;
    created.volume = 0.22;
    created.addEventListener('error', () => loopFailed(created));
    loopEl = created;
  }
  const el = loopEl;
  loopOn = true;
  void el.play().then(
    () => {
      // The file plays after all (a later press got it going): the procedural bed that stood in stops.
      if (loopEl !== el) return;
      window.clearTimeout(timer);
      started = false;
    },
    () => loopFailed(el),
  );
}

const clipEls = new Map<ClipId, HTMLAudioElement>();
let contextTimer = 0;

/** The clip that started last, on the root element, so a recipe or a test can see that a sound was started. */
function stamp(id: ClipId) {
  const root = document.documentElement;
  root.dataset.csgoClip = id;
  // The last dozen clips, so a clip another sound followed within the same frame is still on record.
  const seen = (root.dataset.csgoClips ?? '').split(' ').filter(Boolean);
  root.dataset.csgoClips = [...seen, id].slice(-12).join(' ');
}

let lastClickAt = 0;

export function playClip(id: ClipId) {
  stamp(id);
  if (id === 'click') {
    // One interface click per action, however many handlers ask for it.
    const now = performance.now();
    if (now - lastClickAt < 120) return;
    lastClickAt = now;
  }
  if (!unlocked || !soundOn() || typeof Audio === 'undefined') return;
  // One element per clip, rewound for each play: a long session never piles up media elements.
  let el = clipEls.get(id);
  if (!el) {
    el = new Audio(CLIPS[id]);
    clipEls.set(id, el);
  }
  el.volume = id === 'ez' || id === 'ten' || id === 'loop' ? 0.32 : 0.48;
  try {
    el.currentTime = 0;
  } catch {
    // A clip that has not loaded yet starts from its beginning anyway.
  }
  void el.play().catch(() => undefined);
}

export function unlockCsgoAudio() {
  unlocked = true;
  // The audio graph is built a moment after the press, so the press itself is never held up by it.
  if (!ctx && !contextTimer) {
    contextTimer = window.setTimeout(() => {
      contextTimer = 0;
      if (!unlocked) return;
      const audio = context();
      if (audio && audio.state === 'suspended') void audio.resume();
    }, 80);
  } else if (ctx && ctx.state === 'suspended') void ctx.resume();
  if (musicOn()) startLoop();
}

export function setCsgoDrive(next: Partial<Drive>) {
  drive = { ...drive, ...next };
}

let voiceEl: HTMLAudioElement | null = null;

export function playVoice(id: ClipId) {
  stamp(id);
  if (!unlocked || !soundOn() || typeof Audio === 'undefined') return;
  if (voiceEl) {
    voiceEl.pause();
    voiceEl = null;
  }
  voiceEl = new Audio(CLIPS[id]);
  voiceEl.volume = id === 'loop' || id === 'ez' || id === 'ten' ? 0.4 : 0.62;
  void voiceEl.play().catch(() => undefined);
}

export function duckCsgoMusic(on: boolean) {
  ducked = on;
  if (loopEl) loopEl.volume = on ? 0.05 : 0.22;
  if (musicGain && ctx) musicGain.gain.setTargetAtTime(on ? 0.02 : 0.05, ctx.currentTime, 0.05);
}

function playClick() {
  // One interface click per action: a click that fans out into many handlers (a legend press that hides
  // eight series clicks eight boxes) sounds once, with or without the sound clips.
  const now = performance.now();
  if (now - lastClickSound < 120) return;
  lastClickSound = now;
  if (unlocked && soundOn()) playClip('click');
  else blip(740 + Math.random() * 80, 0.045, 'square', 0.08);
}

function playHover() {
  if (!unlocked) return;
  blip(520, 0.03, 'triangle', 0.03);
  document.documentElement.dataset.csgoHoverBlip = '1';
}

export function playShot(kind: 'usp' | 'mp9' | 'ak' | 'awp') {
  if (kind === 'awp' && unlocked && soundOn()) {
    playClip('awp');
    return;
  }
  const band = kind === 'awp' ? 280 : kind === 'ak' ? 520 : kind === 'mp9' ? 900 : 1400;
  noise(kind === 'awp' ? 0.18 : 0.07, kind === 'usp' ? 0.12 : 0.2, band);
  blip(kind === 'awp' ? 90 : 140, 0.08, 'sawtooth', 0.06, -40);
}

export function playHit() {
  blip(880, 0.05, 'square', 0.07, 200);
}

export function playBomb(progress: number) {
  if (unlocked && soundOn()) playClip(progress > 70 ? 'beep' : 'tick');
  else blip(220 + progress * 8, 0.06, 'square', 0.06);
}

export function playSting() {
  blip(523, 0.12, 'square', 0.1, 80);
  window.setTimeout(() => blip(659, 0.14, 'square', 0.1), 90);
}

function stopCsgoAudio() {
  window.clearTimeout(timer);
  started = false;
  loopOn = false;
  if (loopEl) {
    loopEl.pause();
    // An empty src resolves to the page URL and fetches it. Dropping the attribute unloads the file.
    loopEl.removeAttribute('src');
    loopEl.load();
    loopEl = null;
  }
  window.clearTimeout(contextTimer);
  contextTimer = 0;
  for (const el of clipEls.values()) {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  clipEls.clear();
  if (voiceEl) {
    voiceEl.pause();
    voiceEl = null;
  }
  unlocked = false;
  if (ctx) void ctx.close();
  ctx = null;
  musicGain = null;
  sfxGain = null;
}

const SCROLL_KEYS = new Set([
  ' ',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
]);

let lastClickSound = -1000;
let lastInputAt = 0;
let handledAt = 0;
let pressFrom: { x: number; y: number } | null = null;

/** When a tap, click or key press last reached the page, in Date.now() time; 0 before any. */
export function lastCsgoInput(): number {
  return lastInputAt;
}

/** A tap, a mouse click or a key press unlocks sound. A swipe or a scroll never does. */
function press(event: Event) {
  lastInputAt = Date.now();
  handledAt = performance.now();
  unlockCsgoAudio();
  const target = event.target;
  if (!(target instanceof Element)) return;
  const hit = target.closest(CLICKABLE);
  if (!hit || hit.closest('[data-csgo-silent]')) return;
  playClick();
}

function onPressStart(event: Event) {
  const at = event as PointerEvent;
  pressFrom = { x: at.clientX, y: at.clientY };
}

function onPressEnd(event: Event) {
  const at = event as PointerEvent;
  const from = pressFrom;
  pressFrom = null;
  if (!from || Math.hypot(at.clientX - from.x, at.clientY - from.y) > 8) return;
  press(event);
}

function onClickPress(event: Event) {
  // Clicks the page makes on its own (a legend row that toggles its boxes) are not presses.
  if (!event.isTrusted) return;
  // A pointer press that already counted is not counted again by the click that follows it.
  if (performance.now() - handledAt < 600) return;
  press(event);
}

function onKeyPress(event: Event) {
  const key = event as KeyboardEvent;
  if (key.metaKey || key.ctrlKey || key.altKey || key.key === 'Shift') return;
  // Scrolling with the keyboard is a scroll like any other: it never unlocks sound. (Space or Enter on a
  // button reaches the click handler, which does.)
  if (SCROLL_KEYS.has(key.key)) return;
  lastInputAt = Date.now();
  unlockCsgoAudio();
}

function onToggle() {
  if (musicOn()) {
    if (unlocked) startLoop();
  } else {
    window.clearTimeout(timer);
    started = false;
    loopOn = false;
    if (loopEl) loopEl.pause();
  }
}

export function bindCsgoAudio(): () => void {
  let lastHover = 0;
  const onHover = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest(CLICKABLE) || target.closest('[data-csgo-silent]')) return;
    const now = performance.now();
    if (now - lastHover < 180) return;
    lastHover = now;
    playHover();
  };
  let lastChartHover = 0;
  const onChartHover = (event: Event) => {
    if (!unlocked) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest('[data-testid="d3-chart-svg"], [data-testid="chart-figure"]')) return;
    const now = performance.now();
    if (now - lastChartHover < 220) return;
    lastChartHover = now;
    playHover();
  };
  document.addEventListener('pointerdown', onPressStart, true);
  document.addEventListener('pointerup', onPressEnd, true);
  document.addEventListener('click', onClickPress, true);
  document.addEventListener('keydown', onKeyPress, true);
  document.addEventListener('mouseover', onHover, true);
  document.addEventListener('pointermove', onChartHover, true);
  window.addEventListener(CSGO_AUDIO_EVENT, onToggle);
  return () => {
    document.removeEventListener('pointerdown', onPressStart, true);
    document.removeEventListener('pointerup', onPressEnd, true);
    document.removeEventListener('click', onClickPress, true);
    document.removeEventListener('keydown', onKeyPress, true);
    document.removeEventListener('mouseover', onHover, true);
    document.removeEventListener('pointermove', onChartHover, true);
    window.removeEventListener(CSGO_AUDIO_EVENT, onToggle);
    stopCsgoAudio();
  };
}
