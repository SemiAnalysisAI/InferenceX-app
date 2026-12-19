import { getAllNews } from '@/lib/news/news';
import { renderNewsThumbnail } from '@/lib/news/news-thumbnail';

interface Props {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, { params }: Props): Promise<Response> {
  const { slug } = await params;
  const entry = getAllNews().find((item) => item.id === slug);
  if (!entry) return new Response(null, { status: 404 });
  const image = await renderNewsThumbnail(entry);
  image.headers.set('Content-Type', 'image/png');
  image.headers.set(
    'Cache-Control',
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
  );
  return image;
}
