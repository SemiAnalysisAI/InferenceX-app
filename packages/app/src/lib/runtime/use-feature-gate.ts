'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

import { track } from '@/lib/analytics/analytics';

import { FEATURE_GATE_KEY } from './feature-gate-key';

export { FEATURE_GATE_KEY };
export const FEATURE_GATE_UNLOCKED_EVENT = 'inferencex:feature-gate:unlocked';
export const FEATURE_GATE_LOCKED_EVENT = 'inferencex:feature-gate:locked';

const UNLOCK_SEQUENCE = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'B',
  'A',
];

export function relockFeatureGate(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(FEATURE_GATE_KEY);
  window.dispatchEvent(new Event(FEATURE_GATE_LOCKED_EVENT));
}

/** Whether this browser has unlocked the gate. `useFeatureGate` hydrates locked, then adopts this. */
export function readFeatureGateUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(FEATURE_GATE_KEY) === '1';
  } catch {
    // The browser blocks site data, so nothing is saved.
    return false;
  }
}

function subscribeFeatureGate(onChange: () => void): () => void {
  window.addEventListener(FEATURE_GATE_LOCKED_EVENT, onChange);
  window.addEventListener(FEATURE_GATE_UNLOCKED_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(FEATURE_GATE_LOCKED_EVENT, onChange);
    window.removeEventListener(FEATURE_GATE_UNLOCKED_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useFeatureGate(): boolean {
  const unlocked = useSyncExternalStore(subscribeFeatureGate, readFeatureGateUnlocked, () => false);
  const sequenceRef = useRef<string[]>([]);

  useEffect(() => {
    try {
      localStorage.removeItem('inferencex-feature-gate');
    } catch {}
  }, []);

  useEffect(() => {
    if (unlocked) return;
    sequenceRef.current = [];
    const handleKeyDown = (e: KeyboardEvent) => {
      // Let Shift or Caps Lock produce uppercase letters without interrupting the code.
      if (e.repeat || e.key === 'Shift' || e.key === 'CapsLock') return;
      sequenceRef.current.push(e.key);
      if (sequenceRef.current.length > UNLOCK_SEQUENCE.length) {
        sequenceRef.current = sequenceRef.current.slice(-UNLOCK_SEQUENCE.length);
      }
      if (
        sequenceRef.current.length === UNLOCK_SEQUENCE.length &&
        sequenceRef.current.every((k, i) => k === UNLOCK_SEQUENCE[i])
      ) {
        localStorage.setItem(FEATURE_GATE_KEY, '1');
        window.dispatchEvent(new Event(FEATURE_GATE_UNLOCKED_EVENT));
        track('feature_gate_unlocked');
      }
    };
    const handleLock = () => {
      sequenceRef.current = [];
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener(FEATURE_GATE_LOCKED_EVENT, handleLock);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(FEATURE_GATE_LOCKED_EVENT, handleLock);
    };
  }, [unlocked]);

  return unlocked;
}
