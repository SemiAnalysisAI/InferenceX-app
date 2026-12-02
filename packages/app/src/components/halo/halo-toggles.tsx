'use client';

import { Music2, Volume2, VolumeX } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import { HALO_EFFECTS_PREF, HALO_MIX_PREF, HALO_MUSIC_KEY, HALO_MUSIC_PREF } from './halo-music';
import { haloWrite, useHaloValue } from './halo-state';

const toggleClasses = cn(
  'inline-flex items-center justify-center rounded-md size-11',
  'text-muted-foreground hover:text-foreground hover:bg-accent',
  'transition-colors duration-200',
  'focus-visible:outline-none',
);

const MUTE_LABEL = { en: 'Mute Halo audio', zh: '静音光环音频' } as const;

export function HaloToggles({ mixer = false }: { mixer?: boolean }) {
  const locale = useLocale();
  const musicOn = useHaloValue(HALO_MUSIC_KEY, 'true') !== 'false';
  const titleOn = useHaloValue(HALO_MUSIC_PREF, 'true') !== 'false';
  const effectsOn = useHaloValue(HALO_EFFECTS_PREF, 'true') !== 'false';
  const relayMix = useHaloValue(HALO_MIX_PREF, 'true') === 'true';

  function toggleMusic() {
    const next = !musicOn;
    haloWrite(HALO_MUSIC_KEY, String(next));
    track('halo_music_toggled', { enabled: next });
  }

  const label = MUTE_LABEL[locale];
  return (
    <span className="halo-audio-switches">
      <button
        type="button"
        data-testid="halo-music-toggle"
        className={toggleClasses}
        onClick={toggleMusic}
        title={label}
        aria-label={label}
        aria-pressed={!musicOn}
      >
        {musicOn ? (
          <Volume2 size={18} aria-hidden="true" />
        ) : (
          <VolumeX size={18} aria-hidden="true" />
        )}
      </button>
      {mixer && (
        <span className="halo-mixer">
          <button
            type="button"
            aria-pressed={titleOn}
            onClick={() => haloWrite(HALO_MUSIC_PREF, String(!titleOn))}
          >
            <Music2 size={13} aria-hidden="true" /> {locale === 'zh' ? '音乐' : 'Music'}
          </button>
          <button
            type="button"
            aria-pressed={effectsOn}
            onClick={() => haloWrite(HALO_EFFECTS_PREF, String(!effectsOn))}
          >
            {locale === 'zh' ? '界面音效' : 'Effects'}
          </button>
          <button
            type="button"
            aria-pressed={relayMix}
            onClick={() => haloWrite(HALO_MIX_PREF, String(!relayMix))}
          >
            {locale === 'zh' ? '中继混音' : 'Relay mix'}
          </button>
        </span>
      )}
    </span>
  );
}
