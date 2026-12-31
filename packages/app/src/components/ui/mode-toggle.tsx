'use client';

import { track } from '@/lib/analytics/analytics';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import * as React from 'react';

import { nextTheme } from '@/lib/themes/themes';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { HEADER_ACTION_STYLE } from './control-styles';

const STRINGS = {
  en: {
    switchTheme: 'Switch theme',
    currentTheme: (theme: string) => `Switch theme (currently ${theme} mode)`,
  },
  zh: {
    switchTheme: '切换主题',
    currentTheme: (theme: string) => `切换主题（当前为${theme === 'dark' ? '深色' : '浅色'}主题）`,
  },
};

function PendingIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="fill-current">
      <path d="m12 21c4.971 0 9-4.029 9-9s-4.029-9-9-9-9 4.029-9 9 4.029 9 9 9zm4.95-13.95c1.313 1.313 2.05 3.093 2.05 4.95s-0.738 3.637-2.05 4.95c-1.313 1.313-3.093 2.05-4.95 2.05v-14c1.857 0 3.637 0.737 4.95 2.05z" />
    </svg>
  );
}

export function ModeToggle() {
  const { setTheme, resolvedTheme } = useTheme();
  const strings = STRINGS[useLocale()];
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const buttonClasses = cn(HEADER_ACTION_STYLE, 'size-11');

  const current = mounted ? resolvedTheme : undefined;
  const ActiveIcon = current === 'dark' ? Moon : Sun;

  const toggleTheme = () => {
    const next = nextTheme(resolvedTheme);
    setTheme(next);
    track('theme_toggled', { theme: next });
  };

  return (
    <button
      type="button"
      data-testid="theme-toggle"
      className={buttonClasses}
      aria-label={current ? strings.currentTheme(current) : strings.switchTheme}
      onClick={toggleTheme}
    >
      {current ? <ActiveIcon size={20} aria-hidden="true" /> : <PendingIcon />}
    </button>
  );
}
