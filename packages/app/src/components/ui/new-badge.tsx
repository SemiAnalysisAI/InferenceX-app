import type { ComponentPropsWithoutRef } from 'react';

import { cn } from '@/lib/shared/utils';

export function NewBadge({
  children,
  className,
  glimmer = false,
  ...props
}: ComponentPropsWithoutRef<'span'> & {
  glimmer?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-4 min-w-8 shrink-0 items-center justify-center rounded-full bg-brand px-0.5 text-3xs font-bold leading-none uppercase tracking-normal text-primary-foreground shadow-sm',
        glimmer && 'new-badge-glimmer bg-brand-fill',
        className,
      )}
      {...props}
    >
      <span data-new-badge-label className="flex h-full items-center justify-center text-center">
        {children}
      </span>
    </span>
  );
}
