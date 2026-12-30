/** Publish and count only complete, readable measurements. Never forward a raw job. */
export function publicFrameScan(raw: unknown, expectedRevision: string) {
  if (!raw || typeof raw !== 'object') return null;
  const scan = raw as Record<string, unknown>;
  const { status, revision, checkedAt, frameCount } = scan;
  if (
    status !== 'complete' ||
    revision !== expectedRevision ||
    (scan.model !== null && scan.model !== undefined) ||
    typeof checkedAt !== 'string' ||
    !Number.isFinite(Date.parse(checkedAt)) ||
    new Date(checkedAt).toISOString() !== checkedAt ||
    typeof frameCount !== 'number' ||
    !Number.isInteger(frameCount) ||
    frameCount < 11 ||
    frameCount > 1024
  )
    return null;

  // Null records an observed absence. Missing or impossible observations invalidate the scan.
  const measured = (value: unknown) => {
    if (value === null) return null;
    if (!value || typeof value !== 'object') return undefined;
    const { count, first } = value as Record<string, unknown>;
    if (
      typeof count !== 'number' ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > frameCount ||
      typeof first !== 'number' ||
      !Number.isFinite(first) ||
      first < 0 ||
      first > 15
    )
      return undefined;
    return { count, first };
  };
  const darkFrames = measured(scan.darkFrames);
  const stillSpans = measured(scan.stillSpans);
  const brightnessAlternation = measured(scan.brightnessAlternation);
  if (darkFrames === undefined || stillSpans === undefined || brightnessAlternation === undefined)
    return null;
  return {
    status: 'complete' as const,
    revision,
    checkedAt,
    frameCount,
    darkFrames,
    stillSpans,
    brightnessAlternation,
  };
}
