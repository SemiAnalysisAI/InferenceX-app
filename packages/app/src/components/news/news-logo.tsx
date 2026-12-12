import { cn } from '@/lib/shared/utils';

/** Marks sit on an always-white tile, so the global dark-theme logo inversion stays off. */
export function NewsLogo({ src, className }: { src: string; className?: string }) {
  return (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-md bg-white ring-1 ring-border/40',
        className,
      )}
    >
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
