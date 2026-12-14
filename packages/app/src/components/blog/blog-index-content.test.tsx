import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, mock } from 'bun:test';

import type * as BlogLib from '@/lib/blog/blog';
import type { BlogPostMeta } from '@/lib/blog/blog';

const mk = (slug: string, date: string, tags: string[]): BlogPostMeta => ({
  slug,
  title: `Title ${slug}`,
  subtitle: `Subtitle ${slug}`,
  date,
  tags,
  readingTime: 4,
});

const POSTS = [
  mk('newest', '2026-05-01', ['nvidia', 'b200', 'agentx', 'inference', 'gpu']),
  mk('mid', '2026-04-01', ['amd', 'mi355x', 'agentx']),
  mk('old', '2026-03-01', ['nvidia', 'agentx']),
  mk('older', '2026-02-01', ['sglang', 'vllm', 'rocm', 'cann', 'kimi', 'qwen', 'fp8']),
];

const THUMBNAILS: Record<string, BlogLib.PostThumbnail | null> = {
  newest: {
    light: '/images/newest/benchmark-light.png',
    dark: '/images/newest/benchmark-dark.png',
  },
  mid: { light: '/images/mid/context.png', dark: '/images/mid/context.png' },
};

const actual = { ...(await import('@/lib/blog/blog')) };
mock.module('@/lib/blog/blog', () => ({
  ...actual,
  getAllPosts: () => POSTS,
  getPostThumbnail: (slug: string) => THUMBNAILS[slug] ?? null,
}));

mock.module('next-themes', () => ({ useTheme: () => ({ resolvedTheme: undefined }) }));

import { BlogFeaturedPost } from './blog-featured-post';
import { BlogIndexContent, blogIndexData } from './blog-index-content';
import { BlogIndexPosts } from './blog-index-posts';

const HAN = /\p{Script=Han}/u;
const withQueryClient = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
);

function renderTagged(locale: 'en' | 'zh', tag: string): string {
  return renderToStaticMarkup(
    withQueryClient(<BlogIndexPosts locale={locale} {...blogIndexData(locale)} activeTag={tag} />),
  );
}

const source = (html: string) => html.match(/<source [^>]+>/u)?.[0];
const images = (html: string) => html.match(/<img [^>]+>/gu) ?? [];

describe('BlogIndexContent', () => {
  it('shares mobile candidates between the featured post and its filtered tile', () => {
    const thumbnail = { light: '/images/example/photo 1.png', dark: '/images/example/photo 1.png' };
    const data = blogIndexData('en');
    const cards = data.cards.map((card) => ({ ...card, thumbnail, tags: ['agentx'] }));
    const render = (activeTag?: string) =>
      renderToStaticMarkup(
        withQueryClient(
          <BlogIndexPosts locale="en" {...data} cards={cards} activeTag={activeTag} />,
        ),
      );
    const index = render();
    const filtered = render('agentx');
    expect(source(index)).toContain('media="(width &lt; 640px)"');
    expect(index.match(/rel="preload" as="image"/gu)).toHaveLength(2);
    expect(filtered).not.toContain('rel="preload" as="image"');
    expect(source(index)).toContain('sizes="calc(100vw - 4rem)"');
    expect(source(index)).toContain('%2Fimages%2Fexample%2Fphoto%201.png&amp;w=828&amp;q=75 828w');
    expect(source(index)).toContain('&amp;w=1080&amp;q=75 1080w');
    expect(source(filtered)).toBe(source(index));
    expect(images(index)[0]).toMatch(/fetchpriority="high"/iu);
    expect(images(index).filter((img) => img.includes('loading="eager"'))).toHaveLength(1);
    expect(images(index).filter((img) => img.includes('loading="lazy"'))).toHaveLength(3);
    expect(images(filtered).filter((img) => img.includes('loading="eager"'))).toHaveLength(3);
    expect(images(filtered).at(-1)).toContain('loading="lazy"');
    for (const img of images(index)) {
      expect(img).toContain('640w');
      expect(img).not.toContain('828w');
      expect(img).toContain('1200w');
    }
  });

  it('features the newest post once and lists the rest in the grid', () => {
    const html = renderToStaticMarkup(withQueryClient(<BlogIndexContent locale="en" />));

    expect(html).toContain('data-testid="blog-featured-post"');
    expect(html).toContain('href="/blog/newest"');
    expect(html.match(/data-testid="blog-post-card"/gu)).toHaveLength(POSTS.length - 1);
    expect(html).toContain('href="/glossary"');
    expect(html.match(/<a [^>]*href="\/glossary"[^>]*>/u)?.[0]).toContain(
      'text-brand-fill underline',
    );
    expect(html).not.toContain('opengraph-image');
    expect(html).toContain('4 min read');
  });

  it('uses post figures as thumbnails and a text-free tile when a post has none', () => {
    const html = renderToStaticMarkup(withQueryClient(<BlogIndexContent locale="en" />));

    expect(html).toContain(
      'data-src-light="/_next/image?url=%2Fimages%2Fnewest%2Fbenchmark-light.png&amp;w=1200&amp;q=75"',
    );
    expect(html).toContain(
      'data-src-dark="/_next/image?url=%2Fimages%2Fnewest%2Fbenchmark-dark.png&amp;w=1200&amp;q=75"',
    );
    expect(html).toContain(
      'src="/_next/image?url=%2Fimages%2Fmid%2Fcontext.png&amp;w=640&amp;q=75"',
    );
    expect(html).toContain('sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"');
    expect(html.match(/data-testid="blog-thumbnail-tile"/gu)).toHaveLength(2);
    expect(html.match(/data-testid="blog-thumbnail-figure"/gu)).toHaveLength(2);
    const tile = html.slice(html.indexOf('data-testid="blog-thumbnail-tile"'));
    const tileInner = tile.slice(0, tile.indexOf('<div class="flex flex-1'));
    expect(tileInner).not.toContain('Title old');
    expect(tileInner).toContain('>NVIDIA<');
    expect(tileInner).toContain('4 min read');
    expect(html).toContain('data-layout="figure"');
  });

  it('lays the featured card out as a single text column when the post has no figure', () => {
    const html = renderToStaticMarkup(
      withQueryClient(
        <BlogFeaturedPost
          slug="newest"
          title="Title newest"
          subtitle="Subtitle newest"
          dateLabel="May 1, 2026"
          date="2026-05-01"
          readingLabel="4 min read"
          tags={['nvidia']}
          thumbnail={null}
          labels={{ eyebrow: 'Latest', read: 'Read article', tags: 'Tags' }}
        />,
      ),
    );
    expect(html).toContain('data-layout="text"');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('blog-thumbnail');
    expect(html).toContain('Title newest');
    expect(html).toContain('Read article');
  });

  it('keeps the ?tag= filter contract and drops the featured card when filtering', () => {
    const html = renderTagged('en', 'nvidia');

    expect(html).not.toContain('data-testid="blog-featured-post"');
    expect(html.match(/data-testid="blog-post-card"/gu)).toHaveLength(2);
    expect(html).toContain('href="/blog?tag=agentx"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('Tagged “NVIDIA”');
    expect(html).toContain('>AgentX<');
    expect(html).not.toContain('>agentx<');
  });

  it('accepts any casing in the tag query', () => {
    const html = renderTagged('en', 'NVIDIA');
    expect(html.match(/data-testid="blog-post-card"/gu)).toHaveLength(2);
  });

  it('puts the long tail of tags behind a disclosure and keeps the active tail tag visible', () => {
    const html = renderTagged('en', 'qwen');

    expect(html).toContain('<details');
    expect(html).toContain('More tags');
    expect(html).toContain('href="/blog?tag=qwen"');
    expect(html).toContain('href="/blog?tag=fp8"');
  });

  it('shows an empty state with a reset link for unknown tags', () => {
    const html = renderTagged('en', 'tpu');

    expect(html).not.toContain('data-testid="blog-post-card"');
    expect(html).toContain('No articles tagged');
    expect(html).toContain('href="/blog"');
  });

  it('renders Chinese chrome and zh routes for the zh locale', () => {
    const html =
      renderToStaticMarkup(withQueryClient(<BlogIndexContent locale="zh" />)) +
      renderTagged('zh', 'agentx');

    expect(html).toContain('href="/zh/blog?tag=nvidia"');
    expect(html).toContain('href="/zh/blog/newest"');
    expect(html).toContain('href="/zh/glossary"');
    expect(html.match(/<a [^>]*href="\/zh\/glossary"[^>]*>/u)?.[0]).toContain(
      'text-brand-fill underline',
    );
    expect(html).toContain('href="/zh/blog/newest"');
    expect(html).toContain('文章');
    expect(html).not.toContain('min read');
    expect(html).not.toContain('More tags');
    const text = html.replaceAll(/<[^>]+>/gu, ' ');
    expect(HAN.test(text)).toBe(true);
  });
});
