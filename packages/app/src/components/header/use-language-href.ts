import { useClientSearch } from '@/hooks/useClientSearch';
import { switchLocalePath } from '@/lib/i18n/i18n';

export function useLanguageHref(pathname: string) {
  const target = switchLocalePath(pathname);
  return target + useClientSearch(target === '/news' || target === '/zh/news');
}
