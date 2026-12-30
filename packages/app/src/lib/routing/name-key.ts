/**
 * The letters and digits of a name. Old links and guessed URLs write versions with dots or extra
 * dashes (`deepseek-v4.1-flash`, `kimi-k3-1-pro`), so these alone identify a model or chip.
 */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/gu, '');
}
