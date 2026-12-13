export function newsSelection(
  params: URLSearchParams,
  facet: 'engine' | 'vendor',
  options: readonly { value: string }[],
) {
  return (params.get(facet) ?? '')
    .split(',')
    .filter((value) => options.some((option) => option.value === value));
}
