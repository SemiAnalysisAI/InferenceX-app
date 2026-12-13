import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export function ChartLoadingCard({ label }: { label: string }) {
  return (
    <Card className="relative">
      <Skeleton aria-busy="true" className="h-64 w-full motion-reduce:animate-none" />
      {/* Keep the live message outside the busy plot so it can be announced immediately. */}
      <div
        role="status"
        aria-live="polite"
        className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-sm font-medium"
      >
        <span
          aria-hidden="true"
          className="size-7 rounded-full border-[3px] border-current border-r-transparent motion-safe:animate-spin"
        />
        {label}
      </div>
    </Card>
  );
}
