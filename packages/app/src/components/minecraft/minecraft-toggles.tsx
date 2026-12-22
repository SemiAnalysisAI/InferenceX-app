'use client';

import { useState, useEffect } from 'react';
import { Music, Volume2, VolumeOff } from 'lucide-react';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';

const toggleClasses = cn(
  'inline-flex items-center justify-center rounded-md size-11',
  'text-muted-foreground hover:text-foreground hover:bg-accent',
  'transition-colors duration-200',
  'focus-visible:outline-none',
);

const STRINGS = {
  en: {
    // The game's own options wording: "<Category>: ON/OFF".
    musicOff: 'Music: ON',
    musicOn: 'Music: OFF',
    soundOff: 'Sounds: ON',
    soundOn: 'Sounds: OFF',
    music: 'Music',
    sound: 'Sounds',
  },
  zh: {
    musicOff: '音乐：开',
    musicOn: '音乐：关',
    soundOff: '声音：开',
    soundOn: '声音：关',
    music: '音乐',
    sound: '声音',
  },
};

export function MinecraftToggles() {
  const t = STRINGS[useLocale()];
  const [isMinecraft, setIsMinecraft] = useState(false);
  const [musicOn, setMusicOn] = useState(true);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    function checkTheme() {
      setIsMinecraft(document.documentElement.classList.contains('minecraft'));
    }
    function checkMusic() {
      setMusicOn(localStorage.getItem('minecraft-music') !== 'false');
    }
    function checkSound() {
      setSoundOn(localStorage.getItem('minecraft-sound') !== 'false');
    }
    checkTheme();
    checkMusic();
    checkSound();

    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    window.addEventListener('minecraft-music-toggle', checkMusic);
    window.addEventListener('minecraft-sound-toggle', checkSound);
    return () => {
      observer.disconnect();
      window.removeEventListener('minecraft-music-toggle', checkMusic);
      window.removeEventListener('minecraft-sound-toggle', checkSound);
    };
  }, []);

  function toggleMusic() {
    const next = !musicOn;
    setMusicOn(next);
    localStorage.setItem('minecraft-music', String(next));
    window.dispatchEvent(new CustomEvent('minecraft-music-toggle'));
    track('minecraft_music_toggled', { enabled: next });
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem('minecraft-sound', String(next));
    window.dispatchEvent(new CustomEvent('minecraft-sound-toggle'));
    track('minecraft_sound_toggled', { enabled: next });
  }

  if (!isMinecraft) return null;

  return (
    <span data-mc-header-audio="">
      <button
        type="button"
        className={toggleClasses}
        onClick={toggleMusic}
        title={musicOn ? t.musicOff : t.musicOn}
        aria-label={t.music}
        aria-pressed={musicOn}
      >
        <span className="relative">
          <Music className="w-[20px] h-[20px]" />
          {!musicOn && (
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="block w-[22px] h-[2px] bg-current rotate-45" />
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        className={toggleClasses}
        onClick={toggleSound}
        title={soundOn ? t.soundOff : t.soundOn}
        aria-label={t.sound}
        aria-pressed={soundOn}
      >
        {soundOn ? (
          <Volume2 className="w-[20px] h-[20px]" />
        ) : (
          <VolumeOff className="w-[20px] h-[20px]" />
        )}
      </button>
    </span>
  );
}
