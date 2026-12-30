import { SITE_URL } from '@semianalysisai/inferencex-constants';

import type { Locale } from '@/lib/i18n/i18n';

import { pageTier } from './page-tiers';
import { extractSections, parseLlmsTxt, type SeedPage } from './extract';
import {
  canonicalPath,
  corpusPaths,
  isPrebuiltIndex,
  MAX_HTML_BYTES,
  MAX_INDEXED_PAGES,
  prebuiltIndexUrl,
  seedDoc,
  zhCandidate,
} from './prebuilt-index';
import { pagePath, type SearchResult, SiteSearchIndex } from './search-index';
import { tokenize } from './tokenize';

export interface SiteSearchStatus {
  indexedPages: number;
  totalPages: number;
  crawling: boolean;
  seeded: boolean;
  version: number;
}

type Listener = (status: SiteSearchStatus) => void;

const CONCURRENCY = 2;

function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => resolve(), { timeout: 500 });
    } else {
      setTimeout(resolve, 16);
    }
  });
}

function saveDataEnabled(): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData === true;
}

export class SiteSearchEngine {
  readonly index = new SiteSearchIndex(pageTier);
  private readonly locale: Locale;
  private readonly fetchImpl: typeof fetch;
  private queue: string[] = [];
  private queued = new Set<string>();
  private crawled = new Set<string>();
  private seeds = new Map<string, SeedPage>();
  private listeners = new Set<Listener>();
  private active = 0;
  private running = false;
  private seeded = false;
  private seeding: Promise<void> | null = null;
  private controllers = new Set<AbortController>();
  private version = 0;
  private lastQuery = '';

  constructor(locale: Locale, fetchImpl: typeof fetch = (...args) => fetch(...args)) {
    this.locale = locale;
    this.fetchImpl = fetchImpl;
  }

  status(): SiteSearchStatus {
    const known = new Set([...this.crawled, ...this.queued, ...this.seeds.keys()]);
    return {
      indexedPages: this.crawled.size,
      totalPages: Math.max(known.size, this.crawled.size),
      crawling: this.running && (this.active > 0 || this.queue.length > 0),
      seeded: this.seeded,
      version: this.version,
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.status());
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.version++;
    const status = this.status();
    for (const listener of this.listeners) listener(status);
  }

  search(query: string, limit?: number): SearchResult[] {
    return this.index.search(query, limit);
  }

  indexLiveDocument(path: string, doc: Document = document): void {
    const docs = extractSections(doc, path);
    if (docs.length === 0) return;
    const canonical = canonicalPath(path);
    if (canonical !== path) this.index.removePage(canonical);
    this.index.replacePages(docs);
    this.crawled.add(canonical);
    this.dequeue(canonical);
    this.emit();
  }

  private enqueue(path: string): void {
    if (this.crawled.has(path) || this.queued.has(path)) return;
    if (this.crawled.size + this.queued.size >= MAX_INDEXED_PAGES) return;
    this.queued.add(path);
    this.queue.push(path);
  }

  private dequeue(path: string): void {
    if (!this.queued.delete(path)) return;
    this.queue = this.queue.filter((p) => p !== path);
  }

  /**
   * Loads the index built with the site. Only when that file is missing (for example in
   * `next dev`) does search fall back to seeding from llms.txt and fetching pages one by one.
   * A failed request made before search opens (a hover prefetch) is retried on the next call
   * instead of committing the tab to the fallback.
   */
  seed(): Promise<void> {
    this.seeding ??= (async () => {
      const prebuilt = await this.loadPrebuilt();
      if (prebuilt === 'failed' && !this.running) {
        this.seeding = null;
        return;
      }
      if (prebuilt !== 'loaded') await this.seedFromLlmsTxt();
      this.seeded = true;
      this.emit();
    })();
    return this.seeding;
  }

  private async loadPrebuilt(): Promise<'loaded' | 'missing' | 'failed'> {
    let data: unknown;
    try {
      const res = await this.fetchImpl(prebuiltIndexUrl(this.locale), {
        headers: { Accept: 'application/json' },
      });
      if (res.status === 404) return 'missing';
      if (!res.ok) return 'failed';
      data = await res.json();
    } catch (error) {
      return error instanceof SyntaxError ? 'missing' : 'failed';
    }
    if (!isPrebuiltIndex(data, this.locale)) return 'missing';
    // Pages already indexed from the live DOM are fresher than the build snapshot.
    const live = new Set(this.crawled);
    const docs = data.docs.filter((doc) => !live.has(canonicalPath(pagePath(doc.url))));
    this.index.replacePages(docs);
    for (const path of data.paths) {
      this.crawled.add(path);
      this.dequeue(path);
    }
    return 'loaded';
  }

  private async seedFromLlmsTxt(): Promise<void> {
    let pages: SeedPage[] = [];
    try {
      const res = await this.fetchImpl('/llms.txt');
      if (res.ok) pages = parseLlmsTxt(await res.text(), [SITE_URL, window.location.origin]);
    } catch {}
    for (const page of pages) {
      this.seeds.set(page.path, page);
      if (!this.crawled.has(page.path) && !this.index.hasPage(page.path)) {
        this.index.add(seedDoc(page));
      }
    }
    for (const path of corpusPaths(pages)) this.enqueue(path);
  }

  prioritize(query: string): void {
    this.lastQuery = query;
    const terms = new Set(tokenize(query));
    if (terms.size === 0 || this.queue.length === 0) return;
    const score = (path: string) => {
      const seed = this.seeds.get(path);
      const haystack = tokenize(
        `${path.replaceAll(/[/-]/gu, ' ')} ${seed?.title ?? ''} ${seed?.description ?? ''}`,
      );
      let hits = 0;
      for (const term of haystack) {
        for (const q of terms) if (term === q || term.startsWith(q)) hits++;
      }
      return hits;
    };
    const scored = this.queue.map((path, order) => ({ path, order, hits: score(path) }));
    scored.sort((a, b) => b.hits - a.hits || a.order - b.order);
    this.queue = scored.map((entry) => entry.path);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.seed().then(() => {
      this.prioritize(this.lastQuery);
      this.pump();
    });
    this.emit();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    for (const controller of this.controllers) controller.abort();
    this.controllers.clear();
    this.emit();
  }

  private pump(): void {
    if (!this.running || saveDataEnabled()) return;
    while (this.active < CONCURRENCY && this.queue.length > 0) {
      const path = this.queue.shift()!;
      this.queued.delete(path);
      this.active++;
      void this.crawl(path).finally(() => {
        this.active--;
        this.emit();
        this.pump();
      });
    }
  }

  private async fetchHtml(
    url: string,
    signal: AbortSignal,
  ): Promise<{ html: string; path: string } | null> {
    const res = await this.fetchImpl(url, {
      signal,
      credentials: 'same-origin',
      headers: { Accept: 'text/html' },
    });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.includes('text/html')) return null;
    let path = url;
    if (res.redirected && res.url) {
      const final = new URL(res.url, window.location.href);
      if (final.origin !== window.location.origin) return null;
      path = final.pathname.replace(/(?<=.)\/$/u, '');
    }
    const html = await res.text();
    return html.length > MAX_HTML_BYTES ? null : { html, path };
  }

  private async crawl(path: string): Promise<void> {
    const controller = new AbortController();
    this.controllers.add(controller);
    try {
      const zh = zhCandidate(path, this.locale);
      let page: { html: string; path: string } | null = null;
      if (zh) {
        page = await this.fetchHtml(zh, controller.signal);
        if (page && page.path !== zh && !page.path.startsWith(`${zh}/`)) page = null;
      }
      page ??= await this.fetchHtml(path, controller.signal);
      if (page === null) {
        this.crawled.add(path);
        return;
      }
      const { html, path: url } = page;
      const finalCanonical = canonicalPath(url);
      if (finalCanonical !== path && this.crawled.has(finalCanonical)) {
        this.crawled.add(path);
        return;
      }
      await idle();
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      // The live page was indexed while this fetch ran.
      if (this.crawled.has(path) || this.crawled.has(finalCanonical)) {
        this.crawled.add(path);
        return;
      }
      const parsed = new DOMParser().parseFromString(html, 'text/html');
      const docs = extractSections(parsed, url);
      const seed = this.seeds.get(path);
      if (docs.length > 0) {
        if (seed) for (const doc of docs) if (doc.pageTitle === url) doc.pageTitle = seed.title;
        if (url !== path) this.index.removePage(path);
        this.index.replacePages(docs);
      }
      this.crawled.add(path);
      if (finalCanonical !== path) {
        this.crawled.add(finalCanonical);
        this.dequeue(finalCanonical);
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError' && !this.crawled.has(path)) {
        this.queued.add(path);
        this.queue.unshift(path);
      } else {
        this.crawled.add(path);
      }
    } finally {
      this.controllers.delete(controller);
    }
  }
}

const engines = new Map<Locale, SiteSearchEngine>();

export function getSiteSearchEngine(locale: Locale): SiteSearchEngine {
  let engine = engines.get(locale);
  if (!engine) {
    engine = new SiteSearchEngine(locale);
    engines.set(locale, engine);
  }
  return engine;
}
