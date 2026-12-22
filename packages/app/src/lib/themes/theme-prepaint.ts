import { EMBED_PATH_PREFIX } from '../embed/embed-route';
import { APP_THEMES } from './themes';

const OPTIONAL_THEMES = APP_THEMES.filter((theme) => theme !== 'light' && theme !== 'dark');

export function themePrepaintHref(theme: string, version = ''): string {
  return `/decorative/${theme}/prepaint.css${version ? `?v=${version}` : ''}`;
}

/**
 * Inline script run before the header is parsed. For a visitor on an optional theme it writes a
 * parser-inserted stylesheet link, which holds rendering until the theme's first-paint layout
 * rules arrive, so the page does not shift when the lazy theme chunk mounts. Light and dark
 * visitors and embeds load nothing.
 */
export function themePrepaintScript(version: string): string {
  const embed = JSON.stringify(EMBED_PATH_PREFIX);
  return [
    `(function(){try{var t=localStorage.getItem('theme'),p=location.pathname;`,
    `if(${JSON.stringify(OPTIONAL_THEMES)}.indexOf(t)<0||p.indexOf(${embed})===0||p.indexOf('/zh'+${embed})===0)return;`,
    `document.write('<link rel="stylesheet" href="'+${JSON.stringify(themePrepaintHref('THEME', version))}.replace('THEME',t)+'">')`,
    `}catch(e){}})()`,
  ].join('');
}
