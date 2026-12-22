import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

let logoSrcPromise: Promise<string | null> | undefined;
export function getLogoSrc(): Promise<string | null> {
  if (!logoSrcPromise) {
    logoSrcPromise = readFile(join(process.cwd(), 'public/brand/logo-color.png'))
      .then((buf) => `data:image/png;base64,${buf.toString('base64')}`)
      .catch(() => {
        logoSrcPromise = undefined;
        return null;
      });
  }
  return logoSrcPromise;
}

export interface OgFontAsset {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 800;
  style: 'normal';
}

let cjkFontsPromise: Promise<OgFontAsset[]> | undefined;
export function getCjkFonts(): Promise<OgFontAsset[]> {
  if (!cjkFontsPromise) {
    cjkFontsPromise = Promise.all([
      readFile(new URL('../compare-og-fonts/NotoSansCJKsc-Compare-Regular.otf', import.meta.url)),
      readFile(new URL('../compare-og-fonts/NotoSansCJKsc-Compare-Bold.otf', import.meta.url)),
    ])
      .then(([regular, bold]): OgFontAsset[] => [
        {
          name: 'Noto Sans SC',
          data: regular.buffer.slice(
            regular.byteOffset,
            regular.byteOffset + regular.byteLength,
          ) as ArrayBuffer,
          weight: 400,
          style: 'normal',
        },
        {
          name: 'Noto Sans SC',
          data: bold.buffer.slice(
            bold.byteOffset,
            bold.byteOffset + bold.byteLength,
          ) as ArrayBuffer,
          weight: 800,
          style: 'normal',
        },
      ])
      .catch((error: unknown) => {
        cjkFontsPromise = undefined;
        throw error;
      });
  }
  return cjkFontsPromise;
}
