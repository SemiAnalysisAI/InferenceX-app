/** Shape denotes the accelerator's position in the pair. Color follows the active plot,
 * so the two accelerators stay distinguishable even within one unofficial run. */
export function BenchmarkReadoutMark({ color, baseline }: { color: string; baseline: boolean }) {
  return (
    <i
      aria-hidden
      style={{ backgroundColor: color }}
      className={
        baseline
          ? 'mr-1.5 inline-block size-2 rotate-45 rounded-[1px] align-middle forced-colors:border'
          : 'mr-1.5 inline-block size-2.25 rounded-full align-middle forced-colors:border'
      }
    />
  );
}
