import { NewsDetail, newsMetadata, type NewsPageProps } from '@/components/news/news-detail';

export async function generateMetadata({ params }: NewsPageProps) {
  const { slug } = await params;
  return newsMetadata(slug, 'en');
}

export default async function NewsPage({ params }: NewsPageProps) {
  const { slug } = await params;
  return (
    <div className="r2-news-detail-gate">
      <NewsDetail slug={slug} locale="en" />
    </div>
  );
}
