'use client';

import { useState } from 'react';

import { logoSize } from './logo-metrics';
import { SupporterLogoImage } from './supporter-logo-image';

export function CompanyLogo({ org, logo }: { org: string; logo?: string }) {
  const [failed, setFailed] = useState(false);

  if (!logo || failed) {
    return (
      <div
        role="img"
        aria-label={org}
        className="flex size-10 shrink-0 items-center justify-center"
      >
        <span aria-hidden className="text-sm font-medium text-muted-foreground">
          {org
            .split(' ')
            .map((w) => w[0])
            .join('')}
        </span>
      </div>
    );
  }

  const { width, height } = logoSize(logo, 36);
  return (
    <SupporterLogoImage
      logo={logo}
      alt={org}
      width={width}
      height={height}
      className="max-h-10 max-w-20 shrink-0 object-contain object-left"
      darkClassName="dark:opacity-70 dark:grayscale dark:invert"
      onError={() => setFailed(true)}
    />
  );
}
