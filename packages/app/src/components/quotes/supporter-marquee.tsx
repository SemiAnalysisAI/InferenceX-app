import type { ReactNode } from 'react';

import { logoSize } from '@/components/quotes/logo-metrics';
import { CAROUSEL_SUPPORTERS } from '@/components/quotes/quotes-data';
import { SUPPORTER_GROUPS } from '@/components/quotes/supporter-groups';
import { SupporterLogoImage } from '@/components/quotes/supporter-logo-image';

import styles from './supporter-marquee.module.css';

const logos = SUPPORTER_GROUPS.flatMap((group) => group.logos);
const supporters = CAROUSEL_SUPPORTERS.map(({ org, label }) => ({
  org,
  label,
  logo: logos.find(({ quoteOrg }) => quoteOrg === org)?.logo,
}));

interface MarqueeProps {
  renderLink?: (org: string, label: string, logo: ReactNode, copy: boolean) => ReactNode;
}

function LogoRow({ copy = false, renderLink }: MarqueeProps & { copy?: boolean }) {
  return (
    <ul className={styles.row} aria-hidden={copy || undefined}>
      {supporters.map(({ org, logo, label }) => {
        let artwork: ReactNode = label;
        if (logo) {
          const { width, height, invertInDark } = logoSize(logo, 20);
          artwork = (
            <SupporterLogoImage
              logo={logo}
              alt={copy ? '' : label}
              width={width}
              height={height}
              loading={copy ? 'lazy' : 'eager'}
              fetchPriority="low"
              darkClassName={invertInDark ? 'dark:invert dark:hue-rotate-180' : undefined}
            />
          );
        }
        return <li key={org}>{renderLink ? renderLink(org, label, artwork, copy) : artwork}</li>;
      })}
    </ul>
  );
}

export function SupporterMarquee({ renderLink }: MarqueeProps) {
  return (
    <div className={styles.viewport} data-testid="supporter-marquee">
      <div className={styles.track}>
        <LogoRow renderLink={renderLink} />
        <LogoRow renderLink={renderLink} copy />
      </div>
    </div>
  );
}
