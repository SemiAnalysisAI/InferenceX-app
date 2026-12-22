export const THUMBNAIL_WIDTHS = { tile: 640, card: 1200 } as const;

export function thumbnailSrcSet(src: string, mobile = false): string {
  const { tile, card } = THUMBNAIL_WIDTHS;
  return (mobile ? [tile, 828, 1080, card] : [tile, card])
    .map((width) => `${optimizedThumbnailSrc(src, width)} ${width}w`)
    .join(', ');
}

export function optimizedThumbnailSrc(src: string, width: number): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}
