import { cn } from '@/lib/shared/utils';

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      className={cn('bg-accent animate-pulse rounded-md', className)}
      {...props}
    />
  );
}

/** A chart card that is still loading: its title, its subtitle and its plot (600 px unless `plotHeight` is given). */
function ChartCardSkeleton({ plotHeight }: { plotHeight?: number }) {
  return (
    <>
      <Skeleton className="h-7 w-2/4 mb-1" />
      <Skeleton className="h-5 w-3/4 mb-2" />
      <Skeleton className="h-[600px] w-full" style={{ height: plotHeight }} />
    </>
  );
}

function ChartViewSkeleton() {
  return <Skeleton className="h-[600px] w-full" />;
}

export { ChartCardSkeleton, ChartViewSkeleton, Skeleton };
