/**
 * Configurations whose serving image is not shown: GPT-Ada runs on a fork built from a vLLM base
 * image, so the base image reference reads as a plain vLLM run. Matches a framework key
 * (`gpt-ada`, `dynamo-gpt-ada`) or a hardware + engine key (`gb300_dynamo-gpt-ada`).
 */
export function hidesServingImage(frameworkOrKey: string | null | undefined): boolean {
  return Boolean(frameworkOrKey) && /(?:^|[_-])gpt-ada$/u.test(frameworkOrKey ?? '');
}

/**
 * Configurations whose parallelism layout is not shown: GPT-Ada preview results carry the chip
 * count but not a verified TP/EP/DCP layout or prefill/decode split, so only the chip count shows.
 */
export const hidesParallelism = hidesServingImage;
