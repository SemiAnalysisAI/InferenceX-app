import type { ImgHTMLAttributes } from 'react';

export function SupporterLogoImage({
  logo,
  className = '',
  darkClassName = '',
  ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  logo: string;
  darkClassName?: string;
}) {
  // Morph's requested green-on-dark asset needs a dark backing in either theme.
  const treatment =
    logo === 'morph.svg'
      ? 'rounded-sm bg-[#0a0a0a] px-1'
      : logo === 'fireworks-purple.svg'
        ? ''
        : darkClassName;
  const image = <img {...props} src={`/logos/${logo}`} className={`${className} ${treatment}`} />;
  if (logo !== 'periodic-labs.png' && logo !== 'doubleword.png') return image;

  // Both placements share one lossless asset at the original aspect ratio, even at 4×.
  return (
    <picture className="contents">
      <source
        className="hidden"
        media="(max-width: 767px)"
        type="image/webp"
        srcSet={`/logos/${logo.replace('.png', '-mobile.webp')}`}
      />
      {image}
    </picture>
  );
}
