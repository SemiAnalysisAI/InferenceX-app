'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LinkIcon } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import type { Locale } from '@/lib/i18n/i18n';

const STRINGS = {
  en: { copy: 'Copy link to section', copied: 'Link copied' },
  zh: { copy: '复制本节链接', copied: '链接已复制' },
} as const;

export function HeadingLink({ id, locale = 'en' }: { id: string; locale?: Locale }) {
  const t = STRINGS[locale];
  const [state, setState] = useState<'idle' | 'copied' | 'fading'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      clearTimeout(timerRef.current);
      const url = `${window.location.origin}${window.location.pathname}#${id}`;
      navigator.clipboard.writeText(url).then(
        () => {
          track('blog_heading_link_copied', { id });
          setState('copied');
          clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            setState('fading');
            timerRef.current = setTimeout(() => setState('idle'), 300);
          }, 2000);
        },
        () => {},
      );
    },
    [id],
  );

  const visible = state !== 'idle';

  return (
    <a
      href={`#${id}`}
      onClick={handleClick}
      aria-label={t.copy}
      className={`inline-flex items-center ml-2 no-underline transition-opacity duration-300 text-muted-foreground hover:text-foreground ${visible ? (state === 'fading' ? 'opacity-0' : 'opacity-100') : 'opacity-0 group-hover:opacity-100'}`}
    >
      {state === 'idle' ? (
        <LinkIcon className="size-4" />
      ) : (
        <span className="text-xs">{t.copied}</span>
      )}
    </a>
  );
}
