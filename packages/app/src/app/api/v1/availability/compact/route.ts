import { withholdsLayout } from '@/lib/benchmarks/partner-preview';
import type { AvailabilityRow } from '@/lib/api/api';
import { cachedReadRoute } from '@/lib/api/cached-read-route';
import { compactAvailability } from '@/lib/benchmarks/compact-availability';
import { getCachedAvailability } from '@/lib/compare/compare-availability';
import { loadFixture } from '@/lib/testing/test-fixtures';

export const dynamic = 'force-dynamic';

export const GET = cachedReadRoute({
  cacheKey: 'availability-compact',
  fetch: async () => {
    const compact = compactAvailability(await getCachedAvailability());
    return {
      ...compact,
      lines: compact.lines.map((line) =>
        withholdsLayout(compact.models[line[0]]!)
          ? line.map((field, i) => (i === 7 ? null : field))
          : line,
      ),
    };
  },
  fixture: () => compactAvailability(loadFixture<AvailabilityRow[]>('availability')),
  logLabel: 'compact availability',
});
