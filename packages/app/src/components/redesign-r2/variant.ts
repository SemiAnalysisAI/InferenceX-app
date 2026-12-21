'use client';

import { useEffect, useState } from 'react';

export const REPLAY_VARIANTS = [
  { id: 1, slug: 'evidence-desk', name: 'Evidence Desk', nameZh: '证据工作台' },
  { id: 2, slug: 'replay-console', name: 'Replay Console', nameZh: '回放控制台' },
  { id: 3, slug: 'technical-archive', name: 'Technical Archive', nameZh: '技术档案' },
] as const;

export type ReplayVariant = (typeof REPLAY_VARIANTS)[number]['id'];

export function replayVariantFromValue(value: string | null | undefined): ReplayVariant | null {
  if (value !== '1' && value !== '2' && value !== '3') return null;
  return Number(value) as ReplayVariant;
}

export function currentReplayVariant(): ReplayVariant | null {
  if (typeof document === 'undefined') return null;
  return replayVariantFromValue(document.documentElement.dataset.uiv);
}

export function useReplayVariant(): ReplayVariant | null {
  // Match the server/null render first; the prepaint CSS keeps the default surface hidden meanwhile.
  const [variant, setVariant] = useState<ReplayVariant | null>(null);
  useEffect(() => {
    const update = () => setVariant(currentReplayVariant());
    update();
    window.addEventListener('popstate', update);
    window.addEventListener('infx:uiv', update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener('infx:uiv', update);
    };
  }, []);
  return variant;
}

/**
 * Runs before first paint. Static and ISR renders stay untouched because variant
 * state comes from the URL/cookie in the browser, never from the server layout.
 * Invalid values opt out rather than falling into an arbitrary design.
 */
export const replayPrepaintScript = String.raw`(()=>{try{const d=document.documentElement,p=new URLSearchParams(location.search);let v=null;if(p.has('uiv')){const q=p.get('uiv');if(q==='1'||q==='2'||q==='3'){v=q;document.cookie='infx-uiv='+q+'; Path=/; Max-Age=31536000; SameSite=Lax'}else if(q==='0'||q===''||q===null){document.cookie='infx-uiv=; Path=/; Max-Age=0; SameSite=Lax'}}else{const m=document.cookie.match(/(?:^|;\s*)infx-uiv=([^;]+)/);const q=m?decodeURIComponent(m[1]):null;if(q==='1'||q==='2'||q==='3')v=q}if(v)d.setAttribute('data-uiv',v);else d.removeAttribute('data-uiv');window.dispatchEvent(new Event('infx:uiv'))}catch{document.documentElement.removeAttribute('data-uiv')}})();`;
