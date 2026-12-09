/** Killfeed lines and rate-limited radio calls shared by the cast and the set pieces. */
import { playVoice } from './csgo-audio';
import { emitCsgoLine, type CsgoLineId } from './csgo-radio';
import { prefersReducedMotion } from './csgo-store';

let killLines: string[] = [];
/** Lines that read a pinned point: they stay in the strip only while a point is pinned. */
const pinBound = new Set<string>();
const saidAt = new Map<string, number>();

export function calm(): boolean {
  return prefersReducedMotion();
}

export function feed(pinned = true): readonly string[] {
  return pinned ? killLines : killLines.filter((line) => !pinBound.has(line));
}

export function clearFeed() {
  killLines = [];
  pinBound.clear();
  saidAt.clear();
}

export function pushKill(text: string, pinned = false) {
  if (!text) return;
  if (pinned) pinBound.add(text);
  if (killLines[0] === text) return;
  killLines = [text, ...killLines.filter((line) => line !== text)].slice(0, 2);
}

export function say(id: CsgoLineId, clip?: Parameters<typeof playVoice>[0]) {
  const now = Date.now();
  if (now - (saidAt.get(id) ?? 0) < 3500) return;
  saidAt.set(id, now);
  emitCsgoLine(id);
  if (clip) playVoice(clip);
}

export function short(name: string): string {
  return name.length > 14 ? `${name.slice(0, 13)}…` : name;
}

/** Series names read like the legend: hardware keys upper-cased. */
export function callName(name: string): string {
  return short(/^[a-z0-9_.-]+$/.test(name) ? name.toUpperCase() : name);
}
