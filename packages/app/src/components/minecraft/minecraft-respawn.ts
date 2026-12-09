export interface RespawnHistory {
  /** The Navigation API's `canGoBack`, which only counts same-origin entries. Undefined without it. */
  canGoBack: boolean | undefined;
  historyLength: number;
  referrer: string;
  origin: string;
}

/**
 * Whether the 404 page's Respawn button should step back in history. It does so only when the
 * previous entry is a page of this site. `history.length` also counts other sites, so without the
 * Navigation API the referrer has to be same-origin as well.
 */
export function respawnGoesBack({
  canGoBack,
  historyLength,
  referrer,
  origin,
}: RespawnHistory): boolean {
  if (canGoBack !== undefined) return canGoBack;
  if (historyLength <= 1 || !referrer) return false;
  try {
    return new URL(referrer).origin === origin;
  } catch {
    return false;
  }
}
