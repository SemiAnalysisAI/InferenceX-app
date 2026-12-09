import fs from 'node:fs';

import { expect, it } from 'bun:test';

const workflow = fs.readFileSync(
  new URL('../../../../../.github/workflows/ingest-video.yml', import.meta.url),
  'utf8',
);

it('expires the video read cache after the Postgres ingest commits', () => {
  const ingest = workflow.indexOf('- name: Ingest publication');
  expect(ingest).toBeGreaterThan(-1);
  expect(workflow.indexOf('/api/v1/invalidate?scope=video', ingest)).toBeGreaterThan(ingest);
});
