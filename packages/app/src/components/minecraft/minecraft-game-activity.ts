// The near-fullscreen game and the dashboard drift have separate WebGL surfaces.
// Give the game exclusive ownership while its dialog is open.
let gameDialogs = 0;
const listeners = new Set<() => void>();

export const minecraftGameIsOpen = () => gameDialogs > 0;

export function onMinecraftGameActivity(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openMinecraftGame(): () => void {
  if (++gameDialogs === 1) listeners.forEach((listener) => listener());
  return () => {
    if (--gameDialogs === 0) listeners.forEach((listener) => listener());
  };
}
