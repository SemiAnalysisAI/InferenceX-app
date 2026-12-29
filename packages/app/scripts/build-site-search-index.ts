// Writes public/site-search/<locale>.json from the HTML `next build` prerendered, so opening site
// search downloads one file instead of fetching and parsing every page in the browser.
// Runs after `next build`; pages that were not prerendered keep their llms.txt summary. When most
// pages have no prerendered HTML, no file is written, so search keeps fetching pages in the browser
// rather than serving an index of summaries.
// Parsing the pages keeps one core busy for seconds per locale, so a child process, started with the
// argument `zh`, writes the Chinese index while this one writes the English.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { JSDOM } from 'jsdom';

import { GET as llmsTxt } from '../src/app/llms.txt/route';
import type { Locale } from '../src/lib/i18n/i18n';
import { parseLlmsTxt } from '../src/lib/site-search/extract';
import {
  buildPrebuiltIndex,
  prebuiltIndexUrl,
  type RenderedPage,
} from '../src/lib/site-search/prebuilt-index';

const root = path.join(import.meta.dirname, '..');
// Vercel's Next adapter moves prerendered HTML out of .next/server/app.
const adapterDir = path.join(root, '.next/output/functions');
const onAdapter = existsSync(adapterDir);
const appDir = onAdapter ? adapterDir : path.join(root, '.next/server/app');
const htmlSuffix = onAdapter ? '.prerender-fallback.html' : '.html';
const outDir = path.join(root, 'public');
// Below this share of pages indexed from HTML, the browser crawl gives better results.
const MIN_HTML_COVERAGE = 0.5;

interface Redirect {
  source: string;
  destination: string;
  regex: string;
}

const manifest = JSON.parse(
  readFileSync(path.join(root, '.next/routes-manifest.json'), 'utf8'),
) as {
  redirects: Redirect[];
};
// Only fixed-path redirects: parameterized ones never apply to paths listed in the corpus.
const redirects = manifest.redirects.filter(
  (r) => !r.source.includes(':') && !r.source.includes('(') && r.destination.startsWith('/'),
);

function htmlFile(route: string): string | null {
  const name = route === '/' ? 'index' : route.slice(1);
  const file = path.join(appDir, `${name}${htmlSuffix}`);
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

const redirectFor = (route: string) => redirects.find((r) => new RegExp(r.regex, 'u').test(route));
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

function render(route: string): RenderedPage | null {
  let current = route;
  for (let hops = 0; hops < 5; hops++) {
    const redirect = redirectFor(current);
    if (!redirect) break;
    current = redirect.destination;
  }
  const file = htmlFile(current);
  return file ? { html: readFileSync(file, 'utf8'), path: current } : null;
}

const window = new JSDOM('').window;
Object.assign(globalThis, { Node: window.Node, NodeFilter: window.NodeFilter });
const parse = (html: string) => new JSDOM(html).window.document;

async function writeIndex(locale: Locale): Promise<void> {
  const llms = await llmsTxt();
  const seeds = parseLlmsTxt(await llms.text(), [SITE_URL]);
  const index = await buildPrebuiltIndex({ locale, seeds, render, parse });
  const body = JSON.stringify(index);
  const pages = new Set(
    index.docs.filter((d) => d.source === 'page').map((d) => d.url.split('#')[0]),
  );
  if (pages.size < index.paths.length * MIN_HTML_COVERAGE) {
    const found = existsSync(appDir) ? readdirSync(appDir).slice(0, 20).join(', ') : 'missing';
    console.warn(
      `site search ${locale}: only ${pages.size} of ${index.paths.length} pages had prerendered HTML in ${appDir} (${found}); not writing an index, search will fetch pages in the browser`,
    );
    return;
  }
  writeFileSync(path.join(outDir, prebuiltIndexUrl(locale)), body);
  console.log(
    `site search ${locale}: ${pages.size} of ${index.paths.length} pages from HTML, ${index.docs.length} sections, ${kb(body.length)} (${kb(gzipSync(body).length)} gzip)`,
  );
}

if (process.argv[2] === 'zh') {
  await writeIndex('zh');
} else {
  rmSync(path.join(outDir, 'site-search'), { recursive: true, force: true });
  mkdirSync(path.join(outDir, 'site-search'), { recursive: true });
  const zh = spawn(process.execPath, [import.meta.filename, 'zh'], { stdio: 'inherit' });
  const zhExit = once(zh, 'exit');
  await writeIndex('en');
  const [code] = await zhExit;
  if (code !== 0) throw new Error(`site search zh: the index process exited with ${code}`);
}
