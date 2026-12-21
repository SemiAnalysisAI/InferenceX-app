// @test-environment jsdom
import { afterEach, describe, expect, it, vi } from 'bun:test';

import { stubGlobal, unstubAllGlobals, waitFor } from '@/test/helpers';

import { extractSections, parseLlmsTxt } from './extract';
import { SiteSearchEngine } from './site-search-engine';

const LLMS_TXT = `# InferenceX by SemiAnalysis

## Chip Pages

- [NVIDIA B200](https://inferencex.semianalysis.com/chips/b200): specs, pricing and benchmarks
- [AMD Instinct MI355X](https://inferencex.semianalysis.com/chips/mi355x): specs, pricing and benchmarks
- [GitHub](https://github.com/SemiAnalysisAI/InferenceX)
- [RSS Feed](https://inferencex.semianalysis.com/feed.xml)

## Whitepapers

- [AgentX](https://inferencex.semianalysis.com/whitepaper/agentx): Agentic serving (PDF: https://inferencex.semianalysis.com/whitepaper/agentx.pdf)
`;

function html(title: string, main: string): string {
  return `<!doctype html><html><head><title>${title} | InferenceX</title>
<meta name="description" content="${title} description"></head>
<body><header><nav>Home Dashboard About</nav></header>
<main>${main}</main><footer>Footer links</footer>
<script>self.__next_f.push(["secret payload"])</script></body></html>`;
}

describe('parseLlmsTxt', () => {
  it('keeps same-site pages and drops feeds, PDFs and external links', () => {
    const seeds = parseLlmsTxt(LLMS_TXT, ['https://inferencex.semianalysis.com']);
    expect(seeds.map((s) => s.path)).toEqual([
      '/chips/b200',
      '/chips/mi355x',
      '/whitepaper/agentx',
    ]);
    expect(seeds[2]).toMatchObject({ group: 'Whitepapers', description: 'Agentic serving' });
  });
});

describe('extractSections', () => {
  it('splits main content by heading and ignores chrome, scripts and charts', () => {
    const doc = new DOMParser().parseFromString(
      html(
        'MI355X',
        `<h1>MI355X</h1><p>Intro text.</p>
         <h2 id="memory">Memory</h2><p>288 GB HBM3E.</p><svg><text>0 100 200</text></svg>
         <button>Export CSV</button>
         <section id="cost"><h3>Cost</h3><p>Per hour pricing.</p></section>`,
      ),
      'text/html',
    );
    const sections = extractSections(doc, '/chips/mi355x');
    expect(sections.map((s) => [s.url, s.section, s.text])).toEqual([
      ['/chips/mi355x', undefined, 'MI355X description Intro text.'],
      ['/chips/mi355x#memory', 'Memory', '288 GB HBM3E.'],
      ['/chips/mi355x#cost', 'Cost', 'Per hour pricing.'],
    ]);
    const all = sections.map((s) => s.text).join(' ');
    expect(all).not.toMatch(/Footer|Dashboard|secret|Export|100/u);
    expect(sections[0].pageTitle).toBe('MI355X');
  });
});

function response(body: string, type = 'text/html'): Response {
  return new Response(body, { status: 200, headers: { 'content-type': type } });
}

async function settle(engine: SiteSearchEngine): Promise<void> {
  for (let i = 0; i < 200 && engine.status().crawling; i++) {
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
  }
}

const INDEX_URL = '/site-search/en.json';

afterEach(() => {
  unstubAllGlobals();
});

describe('SiteSearchEngine without a prebuilt index', () => {
  it('serves seed results immediately, then replaces them with fetched page content', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path === '/llms.txt') return Promise.resolve(response(LLMS_TXT, 'text/plain'));
      if (path === '/chips/b200') {
        return Promise.resolve(
          response(html('NVIDIA B200', '<h2 id="power">Power</h2><p>1000 W TDP Blackwell.</p>')),
        );
      }
      return Promise.resolve(response(html(path, `<p>${path} body</p>`)));
    });
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);

    await engine.seed();
    expect(engine.search('b200')[0]).toMatchObject({ url: '/chips/b200', source: 'seed' });

    engine.prioritize('b200');
    engine.start();
    await settle(engine);

    expect(engine.search('watts')[0]).toMatchObject({
      url: '/chips/b200#power',
      source: 'page',
      section: 'Power',
    });
    const crawlOrder = fetchMock.mock.calls
      .map(([input]) => String(input))
      .filter((p) => p !== '/llms.txt' && p !== INDEX_URL);
    expect(crawlOrder[0]).toBe('/chips/b200');
    expect(crawlOrder).not.toContain('/feed.xml');
    expect(engine.status()).toMatchObject({ crawling: false, seeded: true });
    expect(engine.status().indexedPages).toBe(engine.status().totalPages);
  });

  it('does not crawl until started and stays usable when llms.txt fails', async () => {
    const fetchMock = vi.fn(() => Promise.reject(new TypeError('offline')));
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    expect(fetchMock).not.toHaveBeenCalled();

    document.title = 'About | InferenceX';
    document.body.innerHTML = '<main><h2 id="team">Team</h2><p>SemiAnalysis engineers.</p></main>';
    engine.indexLiveDocument('/about');
    expect(engine.search('engineer')[0].url).toBe('/about#team');

    engine.start();
    await engine.seed();
    expect(engine.status().seeded).toBe(true);
    expect(engine.search('engineer')[0].url).toBe('/about#team');
  });

  it('crawls the Chinese tree for /zh sessions', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input) === '/llms.txt'
          ? response(LLMS_TXT, 'text/plain')
          : response(html('页面', '<p>内容</p>')),
      ),
    );
    const engine = new SiteSearchEngine('zh', fetchMock as typeof fetch);
    engine.start();
    await engine.seed();
    await settle(engine);
    const paths = fetchMock.mock.calls.map(([input]) => String(input));
    expect(paths).toContain('/zh/chips/b200');
    expect(paths).toContain('/zh/infx/agentx');
  });

  it('links untranslated /zh family members to the English page instead of a 404', async () => {
    const llms = `## Articles

- [Untranslated post](https://inferencex.semianalysis.com/blog/untranslated-post): English only
- [B200](https://inferencex.semianalysis.com/chips/b200): chip page
`;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path === '/llms.txt') return Promise.resolve(response(llms, 'text/plain'));
      if (path === '/zh/blog/untranslated-post') {
        return Promise.resolve(new Response('missing', { status: 404 }));
      }
      if (path === '/blog/untranslated-post') {
        return Promise.resolve(response(html('Untranslated post', '<p>Sunflower rack scale.</p>')));
      }
      if (path === '/zh/chips/b200') {
        return Promise.resolve(response(html('B200 中文', '<p>Blackwell 中文页面</p>')));
      }
      return Promise.resolve(new Response('missing', { status: 404 }));
    });
    const engine = new SiteSearchEngine('zh', fetchMock as typeof fetch);

    await engine.seed();
    expect(engine.search('untranslated')[0].url).toBe('/blog/untranslated-post');

    engine.start();
    await settle(engine);
    expect(engine.search('sunflower')[0].url).toBe('/blog/untranslated-post');
    expect(engine.search('blackwell').map((r) => r.url)).toEqual(['/zh/chips/b200']);
    expect(engine.search('chip').every((r) => r.url !== '/chips/b200')).toBe(true);
  });

  it('indexes redirected pages under their final path so anchors survive', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path === '/ubx') {
        const res = response(
          html('Memory bandwidth', '<h2 id="sweep">Sweep</h2><p>Zebrafish bandwidth.</p>'),
        );
        Object.defineProperty(res, 'redirected', { value: true });
        Object.defineProperty(res, 'url', { value: `${window.location.origin}/ubx/mem-bw` });
        return Promise.resolve(res);
      }
      return Promise.resolve(new Response('missing', { status: 404 }));
    });
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    engine.start();
    await engine.seed();
    await settle(engine);
    expect(engine.search('zebrafish')[0].url).toBe('/ubx/mem-bw#sweep');
  });

  it('applies a query typed before the seed list loads to the seeded queue', async () => {
    const { promise: seedsLoaded, resolve: releaseSeeds } = Promise.withResolvers<Response>();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path === '/llms.txt') return seedsLoaded;
      return Promise.resolve(response(html(path, `<p>${path}</p>`)));
    });
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    engine.start();
    engine.prioritize('mi355x');
    releaseSeeds(response(LLMS_TXT, 'text/plain'));
    await engine.seed();
    await settle(engine);
    const crawlOrder = fetchMock.mock.calls
      .map(([input]) => String(input))
      .filter((p) => p !== '/llms.txt' && p !== INDEX_URL);
    expect(crawlOrder[0]).toBe('/chips/mi355x');
  });

  it('still indexes a redirect destination after a mid-crawl pause', async () => {
    let calls = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path !== '/ubx') return Promise.resolve(new Response('missing', { status: 404 }));
      calls++;
      const res = response(
        html('Memory bandwidth', '<h2 id="sweep">Sweep</h2><p>Okapi bandwidth.</p>'),
      );
      Object.defineProperty(res, 'redirected', { value: true });
      Object.defineProperty(res, 'url', { value: `${window.location.origin}/ubx/mem-bw` });
      if (calls === 1) setTimeout(() => engine.stop(), 5);
      return Promise.resolve(res);
    });
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    engine.start();
    await engine.seed();
    await settle(engine);
    engine.start();
    await settle(engine);
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(engine.search('okapi')[0].url).toBe('/ubx/mem-bw#sweep');
  });

  it('keeps the live page when its crawl was already in flight', async () => {
    const { fetchMock, release, b200Fetches } = heldB200Crawl();
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    await engine.seed();
    engine.start();
    await waitFor(() => expect(b200Fetches()).toBe(1), { interval: 5 });
    indexLiveB200(engine);
    release();
    await settle(engine);
    expect(engine.search('narwhal')[0]?.url).toBe('/chips/b200#power');
    expect(engine.search('aardvark')).toEqual([]);
  });

  it('does not fetch the live page again after a pause aborts its crawl', async () => {
    const { fetchMock, release, b200Fetches } = heldB200Crawl();
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    await engine.seed();
    engine.start();
    await waitFor(() => expect(b200Fetches()).toBe(1), { interval: 5 });
    indexLiveB200(engine);
    engine.stop();
    await settle(engine);
    release();
    engine.start();
    await settle(engine);
    expect(b200Fetches()).toBe(1);
    expect(engine.search('narwhal')[0]?.url).toBe('/chips/b200#power');
  });

  it('keeps the live page when an alias crawl that redirects to it was in flight', async () => {
    const idleCallbacks: (() => void)[] = [];
    stubGlobal('requestIdleCallback', (callback: () => void) => idleCallbacks.push(callback));
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const path = String(input);
      if (path === INDEX_URL) return Promise.resolve(new Response('', { status: 404 }));
      if (path === '/llms.txt') return Promise.resolve(response(LLMS_TXT, 'text/plain'));
      if (path === '/chips/b200') {
        const res = response(html('B200', '<h2 id="power">Power</h2><p>Fetched aardvark.</p>'));
        Object.defineProperty(res, 'redirected', { value: true });
        Object.defineProperty(res, 'url', { value: `${window.location.origin}/gpus/b200` });
        return Promise.resolve(res);
      }
      return Promise.resolve(new Response('missing', { status: 404 }));
    });
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    await engine.seed();
    engine.start();
    await waitFor(() => expect(idleCallbacks).toHaveLength(1), { interval: 5 });

    const doc = new DOMParser().parseFromString(
      html('B200', '<h2 id="power">Power</h2><p>Live narwhal.</p>'),
      'text/html',
    );
    engine.indexLiveDocument('/gpus/b200', doc);
    idleCallbacks[0]!();
    await settle(engine);

    expect(engine.search('narwhal')[0]?.url).toBe('/gpus/b200#power');
    expect(engine.search('aardvark')).toEqual([]);
  });
});

function heldB200Crawl() {
  const held = Promise.withResolvers<void>();
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (path === INDEX_URL) return Promise.resolve(new Response('', { status: 404 }));
    if (path === '/llms.txt') return Promise.resolve(response(LLMS_TXT, 'text/plain'));
    if (path === '/chips/b200') {
      const { promise, resolve, reject } = Promise.withResolvers<Response>();
      init?.signal?.addEventListener('abort', () =>
        reject(new DOMException('Aborted', 'AbortError')),
      );
      void held.promise.then(() =>
        resolve(response(html('B200', '<h2 id="power">Power</h2><p>Fetched aardvark.</p>'))),
      );
      return promise;
    }
    return Promise.resolve(new Response('missing', { status: 404 }));
  });
  const b200Fetches = () =>
    fetchMock.mock.calls.filter(([input]) => String(input) === '/chips/b200').length;
  return { fetchMock, release: () => held.resolve(), b200Fetches };
}

function indexLiveB200(engine: SiteSearchEngine) {
  const doc = new DOMParser().parseFromString(
    html('B200', '<h2 id="power">Power</h2><p>Live narwhal.</p>'),
    'text/html',
  );
  engine.indexLiveDocument('/chips/b200', doc);
}

const prebuilt = (locale: 'en' | 'zh', version = 1) =>
  response(
    JSON.stringify({
      version,
      locale,
      paths: ['/about', '/chips/b200', '/chips/mi355x'],
      docs: [
        {
          url: '/about#team',
          pageTitle: 'About',
          section: 'Team',
          text: 'Old build-time team text.',
          source: 'page',
        },
        {
          url: '/chips/b200#power',
          pageTitle: 'NVIDIA B200',
          section: 'Power',
          text: '1000 W TDP Blackwell.',
          source: 'page',
        },
        {
          url: '/chips/mi355x',
          pageTitle: 'AMD Instinct MI355X',
          text: 'specs, pricing and benchmarks',
          source: 'seed',
        },
      ],
    }),
    'application/json',
  );

describe('SiteSearchEngine with a prebuilt index', () => {
  it('answers from one index request instead of fetching llms.txt and every page', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input) === INDEX_URL ? prebuilt('en') : response(html('page', '<p>page</p>')),
      ),
    );
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    engine.start();
    await engine.seed();
    await settle(engine);

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([INDEX_URL]);
    expect(engine.search('watts')[0]).toMatchObject({ url: '/chips/b200#power', source: 'page' });
    expect(engine.status()).toMatchObject({
      crawling: false,
      seeded: true,
      indexedPages: 3,
      totalPages: 3,
    });
  });

  it('keeps the live page over its build-time copy', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(prebuilt('en')));
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    document.title = 'About | InferenceX';
    document.body.innerHTML = '<main><h2 id="team">Team</h2><p>Live narwhal text.</p></main>';
    engine.indexLiveDocument('/about');
    await engine.seed();
    expect(engine.search('narwhal')[0].url).toBe('/about#team');
    expect(engine.search('old build')).toEqual([]);
  });

  it('falls back to fetching pages when the index is for another locale or version', async () => {
    for (const stale of [prebuilt('en'), prebuilt('zh', 2)]) {
      const fetchMock = vi.fn((input: RequestInfo | URL) => {
        const path = String(input);
        if (path === '/site-search/zh.json') return Promise.resolve(stale);
        if (path === '/llms.txt') return Promise.resolve(response(LLMS_TXT, 'text/plain'));
        return Promise.resolve(response(html('页面', '<p>内容</p>')));
      });
      const engine = new SiteSearchEngine('zh', fetchMock as typeof fetch);
      engine.start();
      await engine.seed();
      await settle(engine);
      const paths = fetchMock.mock.calls.map(([input]) => String(input));
      expect(paths).toContain('/llms.txt');
      expect(paths).toContain('/zh/chips/b200');
    }
  });

  it('retries the index after a failed prefetch instead of falling back to the crawl', async () => {
    let attempts = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input) !== INDEX_URL) return Promise.resolve(response(html('page', '<p>x</p>')));
      attempts++;
      return attempts === 1
        ? Promise.reject(new TypeError('offline'))
        : Promise.resolve(prebuilt('en'));
    });
    const engine = new SiteSearchEngine('en', fetchMock as typeof fetch);
    await engine.seed();
    expect(engine.status().seeded).toBe(false);

    engine.start();
    await engine.seed();
    await settle(engine);
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([INDEX_URL, INDEX_URL]);
    expect(engine.search('watts')[0].url).toBe('/chips/b200#power');
  });
});
