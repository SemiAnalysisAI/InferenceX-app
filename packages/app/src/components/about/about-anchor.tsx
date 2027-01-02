'use client';

import type { ReactNode } from 'react';

import { track } from '@/lib/analytics/analytics';

export function AboutAnchor({
  target,
  className,
  children,
}: {
  target: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <a
      href={`#${target}`}
      className={className}
      onClick={() => track('about_section_clicked', { id: target })}
    >
      {children}
    </a>
  );
}
