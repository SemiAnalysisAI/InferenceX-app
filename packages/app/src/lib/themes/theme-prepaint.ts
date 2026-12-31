import { EMBED_PATH_PREFIX } from '../embed/embed-route';
import { RETIRED_THEME_COLORS } from './themes';

// Run before next-themes reads storage. EmbedFrame owns the preference on embed routes.
export function themePrepaintScript(): string {
  const embed = JSON.stringify(EMBED_PATH_PREFIX);
  return [
    `(function(){try{var p=location.pathname;`,
    `if(p.startsWith(${embed})||p.startsWith('/zh'+${embed}))return;`,
    `var t=localStorage.getItem('theme'),colors=${JSON.stringify(RETIRED_THEME_COLORS)};`,
    `if(Object.hasOwn(colors,t))localStorage.setItem('theme',colors[t]);`,
    `}catch(e){}})()`,
  ].join('');
}
