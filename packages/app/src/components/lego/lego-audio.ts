/**
 * Web Audio engine for the LEGO theme. Nothing is fetched or created until the first user
 * gesture, every clip is fetched the first time it is needed, and `disposeLegoAudio` tears the
 * whole graph down when the theme unmounts. No media elements are ever added to the DOM.
 */
import { getLegoState } from './lego-store';

export type LegoClip =
  | 'snap-1'
  | 'snap-2'
  | 'snap-3'
  | 'snap-4'
  | 'tick'
  | 'pour'
  | 'shake-1'
  | 'shake-2'
  | 'rattle'
  | 'build'
  | 'breaking'
  | 'fall-apart'
  | 'stud'
  | 'awesome'
  | 'pants'
  | 'spaceship'
  | 'rest-in-pieces'
  | 'touch-that'
  | 'good-morning'
  | 'brick-system'
  | 'yoda-death'
  | 'destroy-you'
  | 'lego-city'
  | 'batman-black'
  | 'first-try'
  | 'whoops-cd'
  | 'minikit';

interface PlayOptions {
  volume?: number;
  rate?: number;
  /** Minimum gap in ms before the same clip may start again. */
  gap?: number;
  /** Seconds from now. */
  delay?: number;
  /** Discard a cue if its chart prop expired while the clip was loading. */
  current?: () => boolean;
}

const BASE = '/decorative/lego/audio/';
const SFX_VOLUME = 0.4;
const VOICE_VOLUME = 0.6;
const MUSIC_VOLUME = 0.16;
const MAX_VOICES = 10;
const SNAPS: readonly LegoClip[] = ['snap-1', 'snap-2', 'snap-3', 'snap-4'];

let context: AudioContext | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let disposed = false;
let activeVoices = 0;
let speech: AudioBufferSourceNode | null = null;
const buffers = new Map<LegoClip, Promise<AudioBuffer | null>>();
const lastStart = new Map<string, number>();
const abort = { controller: null as AbortController | null };

function ensureContext(): AudioContext | null {
  if (disposed) return null;
  if (context) return context;
  const Ctor =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  sfxBus = context.createGain();
  sfxBus.gain.value = 1;
  sfxBus.connect(context.destination);
  musicBus = context.createGain();
  musicBus.gain.value = MUSIC_VOLUME;
  musicBus.connect(context.destination);
  abort.controller = new AbortController();
  return context;
}

/** True once the page has seen a click, tap or key press. */
export function hasUserGesture(): boolean {
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
    .userActivation;
  return activation ? activation.hasBeenActive : context !== null;
}

/** Call from a user gesture. Creates the context on first use and resumes it if suspended. */
export function unlockLegoAudio(): boolean {
  disposed = false;
  const ctx = ensureContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return true;
}

export function legoAudioReady(): boolean {
  return context !== null && context.state !== 'closed';
}

function loadClip(name: LegoClip): Promise<AudioBuffer | null> {
  const cached = buffers.get(name);
  if (cached) return cached;
  const ctx = context;
  if (!ctx) return Promise.resolve(null);
  const promise = fetch(`${BASE}${name}.mp3`, { signal: abort.controller?.signal })
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(response.status)))
    .then((data) => ctx.decodeAudioData(data))
    .catch(() => null);
  buffers.set(name, promise);
  return promise;
}

function start(
  buffer: AudioBuffer,
  bus: GainNode,
  { volume = 1, rate = 1, delay = 0 }: PlayOptions,
): AudioBufferSourceNode | null {
  const ctx = context;
  // A clip that finished decoding after the audio was reset holds the old context's bus.
  if (!ctx || ctx.state === 'closed' || bus.context !== ctx) return null;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain).connect(bus);
  activeVoices += 1;
  source.addEventListener('ended', () => {
    activeVoices = Math.max(0, activeVoices - 1);
    source.disconnect();
    gain.disconnect();
  });
  source.start(ctx.currentTime + delay);
  return source;
}

function allowed(key: string, gap: number): boolean {
  const now = performance.now();
  if (now - (lastStart.get(key) ?? -Infinity) < gap) return false;
  lastStart.set(key, now);
  return true;
}

/** Plays a short effect. Silently does nothing when muted, locked or rate-limited. */
export function playSfx(name: LegoClip, options: PlayOptions = {}): void {
  if (!context || !sfxBus || !getLegoState().sound) return;
  if (options.current && !options.current()) return;
  if (activeVoices >= MAX_VOICES || !allowed(name, options.gap ?? 70)) return;
  const bus = sfxBus;
  void loadClip(name).then((buffer) => {
    if (!buffer || !getLegoState().sound || (options.current && !options.current())) return;
    start(buffer, bus, { ...options, volume: (options.volume ?? 1) * SFX_VOLUME });
  });
}

/** A brick snap with a little pitch variation so repeated clicks do not sound identical. */
export function playSnap(volume = 1, rate = 1): void {
  if (!allowed('snap', 55)) return;
  const clip = SNAPS[Math.floor(Math.random() * SNAPS.length)];
  playSfx(clip, { volume, rate: rate * (0.92 + Math.random() * 0.2), gap: 0 });
}

function duck(seconds: number) {
  const ctx = context;
  if (!ctx || !musicBus) return;
  const now = ctx.currentTime;
  musicBus.gain.cancelScheduledValues(now);
  musicBus.gain.setTargetAtTime(MUSIC_VOLUME * 0.25, now, 0.05);
  musicBus.gain.setTargetAtTime(MUSIC_VOLUME, now + seconds, 0.3);
}

/**
 * Plays a spoken line or the song sting. Only one plays at a time; a new one replaces the old.
 * `channel` picks which preference gates it.
 */
export function playVoice(name: LegoClip, channel: 'sound' | 'music' = 'sound'): void {
  if (!context || !sfxBus || !getLegoState()[channel]) return;
  if (!allowed(`voice:${name}`, 1200)) return;
  const bus = sfxBus;
  void loadClip(name).then((buffer) => {
    if (!buffer || !getLegoState()[channel]) return;
    try {
      speech?.stop();
    } catch {
      // Already ended.
    }
    speech = start(buffer, bus, { volume: VOICE_VOLUME });
    duck(buffer.duration);
  });
}

// ---------------------------------------------------------------- music
// One looped cut of the instrumental of "Everything Is Awesome!!!" (see the README for where
// it came from). The file carries 0.3 s of the loop's own audio before and after the loop
// points, so the decoder's padding never lands inside the loop. It plays through a buffer
// source, never a media element, and the position is kept for the tab so a reload resumes it.

const MUSIC_FILE = 'everything-is-awesome';
const LOOP_START = 0.3;
const LOOP_END = 52.1911;
const MUSIC_AT_SLOT = 'lego-music-at';

let musicSource: AudioBufferSourceNode | null = null;
let musicBuffer: Promise<AudioBuffer | null> | null = null;
let musicWanted = false;
/** Context time at which the loop point was (or would have been) at its start. */
let musicEpoch = 0;

function loadMusic(): Promise<AudioBuffer | null> {
  if (musicBuffer) return musicBuffer;
  const ctx = context;
  if (!ctx) return Promise.resolve(null);
  musicBuffer = fetch(`${BASE}${MUSIC_FILE}.mp3`, { signal: abort.controller?.signal })
    .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(response.status)))
    .then((data) => ctx.decodeAudioData(data))
    .catch(() => null);
  return musicBuffer;
}

function musicPosition(): number {
  const ctx = context;
  if (!ctx) return 0;
  const length = LOOP_END - LOOP_START;
  return (((ctx.currentTime - musicEpoch) % length) + length) % length;
}

function rememberMusic() {
  try {
    window.sessionStorage.setItem(MUSIC_AT_SLOT, musicPosition().toFixed(2));
  } catch {
    // Storage is optional: the tune then starts from the top.
  }
}

function resumeMusicAt(): number {
  try {
    const at = Number.parseFloat(window.sessionStorage.getItem(MUSIC_AT_SLOT) ?? '');
    return Number.isFinite(at) && at >= 0 && at < LOOP_END - LOOP_START ? at : 0;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------- the set's own tune
// The second side: the theme's own 32-bar tune from the first version (marimba from sine
// partials, a triangle bass, percussion from the brick samples). The two sides take turns:
// one pass of the film cut, then the 32 bars, and round again.

const BPM = 108;
const STEP = 60 / BPM / 4;
const BARS = 32;
const STEPS = BARS * 16;
const MUSIC_BAR_SLOT = 'lego-music-bar';
const MIDDLE_C = 261.63;

/** Chord tones in semitones from middle C, low to high. */
const CHORDS = {
  C: [0, 4, 7, 12],
  Am: [-3, 0, 4, 9],
  F: [-7, -3, 0, 5],
  G: [-5, -1, 2, 7],
  Em: [-8, -5, -1, 4],
} as const;
type Chord = keyof typeof CHORDS;

const PROGRESSION: readonly Chord[] = [
  // Intro: percussion and bass first, the marimba arrives half way.
  ...(['C', 'C', 'Am', 'Am', 'F', 'F', 'G', 'G'] as const),
  // Tune.
  ...(['C', 'C', 'Am', 'Am', 'F', 'F', 'G', 'G'] as const),
  // Lift.
  ...(['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'] as const),
  // Breakdown, then the build back to the top.
  ...(['Am', 'Am', 'F', 'F', 'C', 'C', 'G', 'G'] as const),
];

// One entry per 16th note. A digit picks a chord tone, a capital letter the same tone an
// octave up (A = tone 0), '.' rests.
const PATTERNS = {
  sparse: '0..1..2..1..2.3.',
  tuneA: '2.3.21.0..1.2...',
  tuneB: '3.2.1.23..2.1.0.',
  liftA: '012.3.2.1.2.321.',
  liftB: '3..2..1.2.......',
  climb: '0123A321012.A...',
  bells: '0...2...1...3...',
  roll: '01230123A123A1B.',
} as const;
type Pattern = keyof typeof PATTERNS;

/** Which marimba pattern each bar plays; null leaves the bar to the rhythm section. */
const LEAD_BARS: readonly (Pattern | null)[] = [
  ...([null, null, null, null, 'sparse', 'sparse', 'sparse', 'bells'] as const),
  ...(['tuneA', 'tuneB', 'tuneA', 'liftB', 'tuneA', 'tuneB', 'liftA', 'liftB'] as const),
  ...(['liftA', 'tuneB', 'liftA', 'liftB', 'climb', 'tuneB', 'tuneA', 'bells'] as const),
  ...(['bells', 'bells', 'sparse', 'sparse', 'sparse', 'climb', 'liftA', 'roll'] as const),
];

let tuneTimer: number | undefined;
let nextStep = 0;
let nextTime = 0;
let musicKit: Partial<Record<LegoClip, AudioBuffer>> | null = null;

function pitch(semitones: number): number {
  return MIDDLE_C * 2 ** (semitones / 12);
}

/** One sine partial with a struck envelope: fast attack, exponential ring-out. */
function partial(
  frequency: number,
  at: number,
  length: number,
  peak: number,
  type: OscillatorType,
) {
  const ctx = context;
  if (!ctx || !musicBus) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(musicBus);
  oscillator.addEventListener('ended', () => {
    oscillator.disconnect();
    gain.disconnect();
  });
  oscillator.start(at);
  oscillator.stop(at + length + 0.02);
}

/** A wooden bar: the fundamental rings, the fourth partial gives the knock and dies fast. */
function marimba(semitones: number, at: number, peak: number) {
  const frequency = pitch(semitones);
  partial(frequency, at, 0.42, peak, 'sine');
  partial(frequency * 4, at, 0.07, peak * 0.22, 'sine');
}

function bassNote(semitones: number, at: number, peak: number) {
  partial(pitch(semitones), at, 0.34, peak, 'triangle');
}

function hit(name: LegoClip, at: number, volume: number, rate: number) {
  const ctx = context;
  const buffer = musicKit?.[name];
  if (!ctx || !musicBus || !buffer) return;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  gain.gain.value = volume;
  source.connect(gain).connect(musicBus);
  source.addEventListener('ended', () => {
    source.disconnect();
    gain.disconnect();
  });
  source.start(at);
}

function rememberBar(bar: number) {
  try {
    window.sessionStorage.setItem(MUSIC_BAR_SLOT, String(bar));
  } catch {
    // Storage is optional: the tune then starts from the top.
  }
}

function resumeBar(): number {
  try {
    const bar = Number.parseInt(window.sessionStorage.getItem(MUSIC_BAR_SLOT) ?? '', 10);
    return Number.isFinite(bar) && bar >= 0 ? bar % BARS : 0;
  } catch {
    return 0;
  }
}

function scheduleStep(step: number, at: number) {
  const bar = Math.floor(step / 16);
  const beat = step % 16;
  const section = Math.floor(bar / 8);
  const chord = CHORDS[PROGRESSION[bar]];
  const breakdown = section === 3 && bar < 28;
  const lastBar = bar % 8 === 7;
  if (beat === 0) rememberBar(bar);

  // Brick percussion: a low clack for the kick, a snap on the backbeat, ticks for the hats.
  if (!breakdown) {
    if (beat === 0 || beat === 8 || (section > 0 && beat === 10)) hit('snap-3', at, 0.8, 0.5);
    if (beat === 4 || beat === 12) hit('snap-1', at, 0.6, 1);
  }
  if (beat % 2 === 0 && (section > 0 || beat % 4 === 2)) {
    hit('tick', at, beat % 4 === 2 ? 0.42 : 0.2, breakdown ? 1.9 : 1.5);
  }
  if (section === 2 && beat % 4 === 3) hit('tick', at, 0.16, 2.1);
  // A handful of bricks shaken into the next section.
  if (lastBar && beat === 12) hit(section === 3 ? 'shake-2' : 'shake-1', at, 0.5, 1.1);

  // Bass: root on one, a pickup, and the fifth before the bar turns.
  if (!breakdown) {
    if (beat === 0) bassNote(chord[0] - 12, at, 0.55);
    else if (beat === 6) bassNote(chord[0] - 12, at, 0.3);
    else if (beat === 10) bassNote(chord[2] - 24, at, 0.4);
    else if (lastBar && beat === 14) bassNote(chord[1] - 12, at, 0.3);
  } else if (beat === 0) bassNote(chord[0] - 12, at, 0.35);

  const pattern = LEAD_BARS[bar];
  if (!pattern) return;
  const mark = PATTERNS[pattern][beat];
  if (mark === '.') return;
  const high = mark >= 'A';
  const index = high ? (mark.codePointAt(0) ?? 65) - 65 : Number(mark);
  const note = chord[index % chord.length] + (high ? 12 : 0);
  const accent = beat % 4 === 0 ? 1 : 0.78;
  marimba(note, at, (breakdown ? 0.3 : 0.42) * accent);
  // The lift doubles the tune a sixth below, quietly.
  if (section === 2 && beat % 4 === 0) marimba(note - 8, at, 0.14);
}

function pump() {
  const ctx = context;
  if (!ctx || ctx.state !== 'running') return;
  if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
  while (nextTime < ctx.currentTime + 0.2) {
    scheduleStep(nextStep, nextTime);
    nextStep += 1;
    nextTime += STEP;
    if (nextStep >= STEPS) {
      // Thirty-two bars played: the other side of the record.
      nextStep = 0;
      rememberBar(0);
      turnOver('film', Math.max(0, nextTime - ctx.currentTime));
      return;
    }
  }
}

type Side = 'film' | 'tune';
const MUSIC_SIDE_SLOT = 'lego-music-side';
let side: Side = 'film';
let sideTimer: number | undefined;

function rememberSide() {
  try {
    window.sessionStorage.setItem(MUSIC_SIDE_SLOT, side);
  } catch {
    // Storage is optional: the film cut then plays first.
  }
}

function resumeSide(): Side {
  const first = matchMedia('(pointer: coarse)').matches ? 'tune' : 'film';
  try {
    const saved = window.sessionStorage.getItem(MUSIC_SIDE_SLOT);
    return saved === 'tune' || saved === 'film' ? saved : first;
  } catch {
    return first;
  }
}

function stopFilm(remember: boolean, fade = 0) {
  const source = musicSource;
  musicSource = null;
  if (!source) return;
  if (remember) rememberMusic();
  try {
    source.stop((context?.currentTime ?? 0) + fade);
  } catch {
    // Already ended.
  }
  if (fade === 0) source.disconnect();
  else source.addEventListener('ended', () => source.disconnect());
}

function stopTune() {
  if (tuneTimer === undefined) return;
  window.clearInterval(tuneTimer);
  tuneTimer = undefined;
}

function playFilm(ctx: AudioContext) {
  void loadMusic().then((buffer) => {
    const bus = musicBus;
    if (!buffer || !bus || !musicWanted || musicSource || context !== ctx) return;
    if (side !== 'film' || !getLegoState().music || ctx.state === 'closed') return;
    const offset = resumeMusicAt();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_START;
    source.loopEnd = Math.min(LOOP_END, buffer.duration);
    source.connect(bus);
    // Fade in so the tune never starts with a click.
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(MUSIC_VOLUME, now + 0.6);
    source.start(now, LOOP_START + offset);
    musicEpoch = now - offset;
    musicSource = source;
    // One pass to the loop point, then the set's own tune takes over.
    window.clearTimeout(sideTimer);
    sideTimer = window.setTimeout(
      () => turnOver('tune', 0),
      Math.max(400, (LOOP_END - LOOP_START - offset) * 1000 - 300),
    );
  });
}

function playTune(ctx: AudioContext, lead: number) {
  const names: LegoClip[] = ['snap-1', 'snap-3', 'tick', 'shake-1', 'shake-2'];
  // Reserve the timer slot first so two quick calls cannot start two loops.
  tuneTimer = window.setInterval(pump, 60);
  nextStep = resumeBar() * 16;
  nextTime = ctx.currentTime + lead + 0.1;
  const bus = musicBus;
  if (bus) {
    const at = ctx.currentTime + lead;
    bus.gain.cancelScheduledValues(at);
    bus.gain.setValueAtTime(MUSIC_VOLUME, at);
  }
  void Promise.all(names.map((name) => loadClip(name))).then((loaded) => {
    if (tuneTimer === undefined) return;
    musicKit = {};
    names.forEach((name, index) => {
      const buffer = loaded[index];
      if (buffer && musicKit) musicKit[name] = buffer;
    });
  });
}

/** Hands the music over to the other side after `lead` seconds. */
function turnOver(to: Side, lead: number) {
  const ctx = context;
  window.clearTimeout(sideTimer);
  sideTimer = undefined;
  if (!ctx || !musicWanted) return;
  side = to;
  rememberSide();
  if (to === 'tune') {
    // Fade the film cut out over its last 0.3 s, then the marimba comes in.
    const bus = musicBus;
    const now = ctx.currentTime;
    if (bus) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + 0.3);
    }
    stopFilm(false, 0.3);
    try {
      window.sessionStorage.setItem(MUSIC_AT_SLOT, '0');
    } catch {
      // Storage is optional.
    }
    rememberBar(0);
    playTune(ctx, 0.35);
    return;
  }
  stopTune();
  sideTimer = window.setTimeout(
    () => {
      sideTimer = undefined;
      if (musicWanted && side === 'film' && context === ctx) playFilm(ctx);
    },
    Math.round(lead * 1000) + 250,
  );
}

export function legoMusicPlaying(): boolean {
  return musicWanted;
}

/** Starts the music if the music preference is on and audio has been unlocked. */
export function startLegoMusic(): void {
  const ctx = context;
  if (!ctx || musicWanted || !getLegoState().music || document.hidden) return;
  // Reserve the slot first so two quick calls cannot start two loops.
  musicWanted = true;
  side = resumeSide();
  rememberSide();
  if (side === 'tune') playTune(ctx, 0);
  else playFilm(ctx);
}

export function stopLegoMusic(): void {
  if (!musicWanted) return;
  musicWanted = false;
  window.clearTimeout(sideTimer);
  sideTimer = undefined;
  stopFilm(true);
  if (tuneTimer !== undefined) {
    stopTune();
    const ctx = context;
    if (ctx && musicBus) {
      // Mute what is already scheduled, then restore the bus for the next start.
      const bus = musicBus;
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setValueAtTime(0, ctx.currentTime);
      bus.gain.setValueAtTime(MUSIC_VOLUME, ctx.currentTime + 0.5);
    }
  }
}

/** Stops every sound and releases the context. Safe to call more than once. */
export function disposeLegoAudio(): void {
  disposed = true;
  stopLegoMusic();
  abort.controller?.abort();
  abort.controller = null;
  try {
    speech?.stop();
  } catch {
    // Already ended.
  }
  speech = null;
  musicBuffer = null;
  buffers.clear();
  lastStart.clear();
  activeVoices = 0;
  const ctx = context;
  context = null;
  sfxBus = null;
  musicBus = null;
  if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
}
