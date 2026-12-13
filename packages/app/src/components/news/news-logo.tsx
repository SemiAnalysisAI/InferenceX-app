import { cn } from '@/lib/shared/utils';

/**
 * Marks sit on an always-white tile, so the global dark-theme logo inversion stays off. `badge`
 * adds a second mark in the corner, such as the engine beside a chip vendor.
 */
export function NewsLogo({
  src,
  badge,
  className,
}: {
  src: string;
  badge?: string | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'relative flex size-9 shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-border/40',
        className,
      )}
    >
      {badge && (
        <span className="absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full bg-white ring-1 ring-border/40">
          <img
            src={badge}
            alt=""
            aria-hidden="true"
            width={14}
            height={14}
            loading="lazy"
            className="size-3.5 object-contain filter-none!"
          />
        </span>
      )}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={24}
        height={24}
        loading="lazy"
        className="size-6 object-contain filter-none!"
      />
    </span>
  );
}
