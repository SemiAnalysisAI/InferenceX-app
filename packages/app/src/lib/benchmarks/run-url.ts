const RUN_URL_PATTERN =
  /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/(?<id>\d+)(?:\/attempts\/\d+)?\/?$/;

/** GitHub Actions run ID in a benchmark row's run URL. */
export function runIdFromUrl(url: string | null | undefined): number | undefined {
  const id = url?.match(RUN_URL_PATTERN)?.groups?.id;
  return id === undefined ? undefined : Number(id);
}
