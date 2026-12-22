import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ImageResponse } from 'next/og';
import sharp from 'sharp';

import type { Locale } from '@/lib/i18n/i18n';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/jpeg';

export type SocialArt =
  | 'home'
  | 'quality'
  | 'inference'
  | 'agentx'
  | 'powerx'
  | 'operatorx'
  | 'collectivex'
  | 'ubenchx'
  | 'hardware'
  | 'model'
  | 'compare'
  | 'economics'
  | 'research'
  | 'reference'
  | 'trends';

export interface SocialCard {
  art: SocialArt;
  title: string;
  caption?: string;
  intro?: string;
  locale: Locale;
}

const markTitles = new Set([
  'AcceleratorX',
  'InferenceX',
  'AgentX',
  'PowerX',
  'OperatorX',
  'uBenchX',
  'CollectiveX',
]);

const assets = new Map<string, Promise<Buffer>>();

function load(file: string) {
  let data = assets.get(file);
  if (!data) {
    data = readFile(file).catch((error) => {
      assets.delete(file);
      throw error;
    });
    assets.set(file, data);
  }
  return data;
}

async function fonts(name: string, regular: URL, bold: URL) {
  const [normal, heavy] = await Promise.all([
    load(fileURLToPath(regular)),
    load(fileURLToPath(bold)),
  ]);
  return [
    { name, data: normal, weight: 400 as const },
    { name, data: heavy, weight: 700 as const },
  ];
}

function headlineSize(title: string) {
  // Full-width glyphs take two Latin columns. Long unbroken words must also fit on one line.
  const columns = title.replaceAll(/[\u3000-\u303F\uFF00-\uFFEF]/gu, 'xx');
  const words = columns.split(/[\s\p{Script=Han}-]/u);
  const length = Math.max(
    columns.replaceAll(/\p{Script=Han}/gu, 'xx').length,
    ...words.map((word) => 2 * word.length),
  );
  if (length <= 24) return 84;
  if (length <= 38) return 72;
  if (length <= 60) return 62;
  if (length <= 88) return 52;
  return 46;
}

export async function renderSocialCard({ art, title, caption, intro, locale }: SocialCard) {
  const [background, logo, latin, cjk, mark] = await Promise.all([
    load(join(process.cwd(), 'public/brand/social', `${art}.jpg`)),
    load(join(process.cwd(), 'public/brand/logo-white.png')),
    fonts(
      'DM Sans',
      new URL('../compare-og-fonts/DMSans-Regular.ttf', import.meta.url),
      new URL('../compare-og-fonts/DMSans-Bold.ttf', import.meta.url),
    ),
    locale === 'zh' ||
    /[\p{Script=Han}\p{Script=Greek}]/u.test(title + (caption ?? '') + (intro ?? ''))
      ? fonts(
          'Noto Sans SC',
          new URL('../compare-og-fonts/NotoSansCJKsc-Social-Regular.otf', import.meta.url),
          new URL('../compare-og-fonts/NotoSansCJKsc-Social-Bold.otf', import.meta.url),
        )
      : [],
    markTitles.has(title)
      ? load(join(process.cwd(), 'public/brand/social', `${title.toLowerCase()}.svg`))
      : null,
  ]);
  const wordmark = mark !== null || title === 'VideoGenX';
  const fontSize = headlineSize(title);
  const png = new ImageResponse(
    <div
      lang={locale === 'zh' ? 'zh-CN' : 'en'}
      style={{
        display: 'flex',
        ...size,
        backgroundColor: '#101416',
        color: 'white',
        fontFamily: 'DM Sans, Noto Sans SC',
      }}
    >
      <img
        src={`data:image/jpeg;base64,${background.toString('base64')}`}
        alt=""
        style={{ position: 'absolute', ...size }}
      />
      <img
        src={`data:image/png;base64,${logo.toString('base64')}`}
        alt="SemiAnalysis"
        style={{ position: 'absolute', left: 64, top: 50, width: 194, height: 59 }}
      />
      <div
        style={{
          display: 'flex',
          position: 'absolute',
          left: 60,
          top: 134,
          width: 645,
          height: 419,
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 20,
        }}
      >
        {wordmark ? (
          <div
            style={{
              display: 'flex',
              fontSize: title === 'AcceleratorX' ? 102 : 116,
              fontWeight: 700,
              lineHeight: 1.04,
              letterSpacing: -6,
              alignItems: 'center',
            }}
          >
            <span>{title.slice(0, -1)}</span>
            {mark ? (
              <img
                src={`data:image/svg+xml;base64,${mark.toString('base64')}`}
                alt="X"
                style={{
                  width: title === 'AcceleratorX' ? 70 : 80,
                  height: title === 'AcceleratorX' ? 74 : 84,
                  marginLeft: 3,
                  flexShrink: 0,
                }}
              />
            ) : (
              <span style={{ color: '#F7B041' }}>X</span>
            )}
          </div>
        ) : (
          <div
            style={{
              display: 'block',
              fontSize,
              fontWeight: 700,
              lineHeight: 1.14,
              letterSpacing: locale === 'zh' ? -1 : -fontSize * 0.035,
              textWrap: 'balance',
              lineClamp: Math.round((intro ? 295 : caption ? 351 : 406) / (fontSize * 1.14)),
            }}
          >
            {title}
          </div>
        )}
        {caption && (
          <div
            style={{
              display: 'block',
              color: intro ? '#FFFFFF' : '#E2E8EA',
              fontSize: intro ? Math.min(48, headlineSize(caption) * 0.75) : wordmark ? 39 : 34,
              fontWeight: intro ? 700 : 400,
              letterSpacing: intro ? -1 : 0,
              lineHeight: 1.22,
              textWrap: 'balance',
              lineClamp: intro ? 2 : 3,
            }}
          >
            {caption}
          </div>
        )}
        {intro && (
          <div
            style={{
              display: 'block',
              color: '#D8E3EC',
              fontSize: 34,
              lineHeight: 1.3,
              whiteSpace: 'pre-line',
              lineClamp: 3,
            }}
          >
            {intro}
          </div>
        )}
      </div>
    </div>,
    { ...size, fonts: [...latin, ...cjk] },
  );
  // Keep photographic covers below WhatsApp's 600 KB preview limit without
  // downsampling the colored letters or fine strokes in Chinese captions.
  const jpeg = await sharp(await png.arrayBuffer())
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
    .toBuffer();
  png.headers.set('Content-Type', contentType);
  return new Response(jpeg, { headers: png.headers });
}
