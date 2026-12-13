import type { NextRequest } from 'next/server';

import { PUBLIC_API_ERRORS, publicApiError } from '@/lib/api/public-api-errors';
import { cachedJson } from '@/lib/cache/api-cache';
import { isModelVisible } from '@/lib/catalog/data-mappings';
import {
  canonicalRunPageSlug,
  getRunPageEntry,
  runPagePath,
  type RunPageEntry,
} from '@/lib/live-seo/run-pages';
import {
  getAvailableRunEntries,
  getRunPageData,
  type RunPageData,
} from '@/lib/live-seo/run-rankings-data.server';

export const dynamic = 'force-dynamic';

function publicEntry(entry: RunPageEntry, data: RunPageData | null) {
  return {
    slug: entry.slug,
    path: runPagePath(entry),
    model: entry.model.model,
    modelSlug: entry.model.slug,
    modelLabel: entry.model.seoName,
    chip: entry.chip.slug,
    hardware: entry.chip.hwKey,
    hardwareLabel: entry.chip.label,
    data,
  };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const slug = params.get('slug');
  if (params.size > 0 && (params.size !== 1 || !slug?.trim())) {
    return publicApiError('Expected only one non-empty slug or no parameters', 400);
  }

  try {
    if (slug === null) {
      const available = await getAvailableRunEntries();
      const entries = available
        .filter((entry) => isModelVisible(entry.model.model))
        .map((entry) => publicEntry(entry, null));
      return cachedJson(request, { params: { slug: null }, entries });
    }

    const entry = getRunPageEntry(canonicalRunPageSlug(slug) ?? slug);
    if (!entry || !isModelVisible(entry.model.model)) {
      return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    }

    // The public page still exists when this pairing has no published measurements.
    const data = await getRunPageData(entry.slug);
    if (!data) return publicApiError(PUBLIC_API_ERRORS.notFound, 404);
    return cachedJson(request, {
      params: { slug: entry.slug },
      entries: [publicEntry(entry, data)],
    });
  } catch (error) {
    console.error('Error fetching run pages:', error);
    return publicApiError(PUBLIC_API_ERRORS.internal, 500);
  }
}
