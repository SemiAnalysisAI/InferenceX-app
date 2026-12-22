import { lookupDatasetPage } from '@/lib/agentx/dataset-pages.server';
import { cardVersion } from '@/lib/seo/catalog-cards';
import { renderSocialCard } from '@/lib/seo/og-image-render';
import { socialCardForPath } from '@/lib/seo/social-pages';

interface Props {
  params: Promise<{ path: string[] }>;
}

export async function GET(request: Request, { params }: Props): Promise<Response> {
  const {
    path: [locale, ...segments],
  } = await params;
  const { search } = new URL(request.url);
  if ((locale !== 'en' && locale !== 'zh') || (search && !/^\?v=[a-f0-9]{12}$/u.test(search))) {
    return new Response(null, { status: 404 });
  }
  const path = `/${segments.join('/')}`;
  let card = socialCardForPath(path, locale);
  if (search) {
    if (!card?.intro) return new Response(null, { status: 404 });
    const current = `?v=${cardVersion(card)}`;
    // Let old posts resolve without rendering arbitrary cache keys.
    if (search !== current)
      return new Response(null, { status: 307, headers: { Location: current } });
  }
  if (!card && segments.length === 3 && segments[0] === 'infx' && segments[1] === 'agentx') {
    const dataset = await lookupDatasetPage(segments[2]);
    if (dataset.kind === 'found') {
      const label = locale === 'zh' ? '数据集' : 'Dataset';
      card = {
        art: 'agentx',
        title: 'AgentX',
        caption: `${label} · ${dataset.record.label}`,
        locale,
      };
    } else if (dataset.kind === 'unchecked') {
      card = socialCardForPath('/infx/agentx', locale);
    }
  }
  if (!card) return new Response(null, { status: 404 });
  const image = await renderSocialCard(card);
  image.headers.set(
    'Cache-Control',
    'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
  );
  return image;
}
