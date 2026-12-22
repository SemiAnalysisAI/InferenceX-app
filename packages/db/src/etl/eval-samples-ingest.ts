import type postgres from 'postgres';
import type { EvalSampleParams } from './eval-samples-mapper';

type Sql = ReturnType<typeof postgres>;

const CHUNK_SIZE = 500;

export async function bulkIngestEvalSamples(
  sql: Sql,
  evalResultId: number,
  samples: EvalSampleParams[],
): Promise<{ newCount: number }> {
  if (samples.length === 0) return { newCount: 0 };

  const seen = new Map<number, EvalSampleParams>();
  for (const s of samples) seen.set(s.docId, s);
  const deduped = [...seen.values()].toSorted((a, b) => a.docId - b.docId);

  let newCount = 0;
  await sql.begin(async (tx) => {
    for (let i = 0; i < deduped.length; i += CHUNK_SIZE) {
      const chunk = deduped.slice(i, i + CHUNK_SIZE);

      const docIds = chunk.map((s) => s.docId);
      const prompts = chunk.map((s) => s.prompt);
      const targets = chunk.map((s) => s.target);
      const responses = chunk.map((s) => s.response);
      const passes = chunk.map((s) => s.passed);
      const scores = chunk.map((s) => s.score);
      const metricsJsons = chunk.map((s) => JSON.stringify(s.metrics));
      const dataJsons = chunk.map((s) => JSON.stringify(s.data));

      const result = await tx<{ inserted: boolean }[]>`
      insert into eval_samples (
        eval_result_id, doc_id, prompt, target, response, passed, score, metrics, data
      )
      select
        ${evalResultId},
        unnest(${docIds}::int[]),
        unnest(${prompts}::text[]),
        unnest(${targets}::text[]),
        unnest(${responses}::text[]),
        unnest(${passes}::bool[]),
        unnest(${scores}::numeric[]),
        unnest(${metricsJsons}::text[])::jsonb,
        unnest(${dataJsons}::text[])::jsonb
      on conflict (eval_result_id, doc_id) do nothing
      returning (xmax = 0) as inserted
    `;
      newCount += result.filter((r) => r.inserted).length;
    }
  });

  return { newCount };
}
