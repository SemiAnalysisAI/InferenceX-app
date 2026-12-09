/** Touch pointerdown is also emitted at the start of a scroll; it is not activation. */
export function minecraftAudioActivated(): boolean {
  return (
    !document.hidden &&
    document.documentElement.classList.contains('minecraft') &&
    navigator.userActivation?.hasBeenActive === true
  );
}

/** Stop browser resources at the class change, without waiting for React's passive cleanup. */
export function untilMinecraftExit(stop: () => void): () => void {
  let done = false;
  const root = document.documentElement;
  const close = () => {
    if (done) return;
    done = true;
    observer.disconnect();
    stop();
  };
  const observer = new MutationObserver(() => {
    if (!root.classList.contains('minecraft')) close();
  });
  observer.observe(root, { attributes: true, attributeFilter: ['class'] });
  return close;
}

/** An early real click may predate the lazy theme bundle. Read the document's sticky activation
 * on subscription as well as on later trusted events. Do not treat wheel or scroll as gestures. */
export function onMinecraftActivation(start: () => void): () => void {
  const types = ['pointerup', 'click', 'keydown'] as const;
  const listeners = new AbortController();
  const activate = (event: Event) => {
    if (event.isTrusted && minecraftAudioActivated()) start();
  };
  for (const type of types) {
    document.addEventListener(type, activate, { capture: true, signal: listeners.signal });
  }
  if (minecraftAudioActivated()) start();
  return () => listeners.abort();
}
