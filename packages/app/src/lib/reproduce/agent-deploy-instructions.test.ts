import { describe, expect, it } from 'bun:test';

import type { InferenceData } from '@/components/inference/types';

import { buildAgentDeployInstructions } from './agent-deploy-instructions';
import type { LaunchCommand } from './launch-command';
import type { ReproducePayload } from './reproduce-payload';

const point = {
  id: 42,
  hwKey: 'b200_sglang',
  framework: 'sglang',
  model: 'dsr1',
  precision: 'fp4',
  conc: 64,
  image: 'lmsysorg/sglang:v0.5.0',
  run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/9',
} as unknown as InferenceData;

const payload = { run: { run_url: null, head_sha: 'abc123' } } as unknown as ReproducePayload;

const build = (command: LaunchCommand | null, p: InferenceData = point) =>
  buildAgentDeployInstructions({
    point: p,
    payload: p.id === -1 ? null : payload,
    command,
    origin: 'https://inferencex.semianalysis.com/',
  });

describe('buildAgentDeployInstructions', () => {
  it('replaces a runner-local container path with the pullable image', () => {
    const script = '# Container: /data/home/sa-shared/gharunners/sglang.sqsh\npython3 -m x';
    const output = build({ kind: 'recorded', file: 'sweep.log', script });
    expect(output).toContain('# Container: lmsysorg/sglang:v0.5.0\npython3 -m x');
    expect(output).not.toContain('gharunners');
    const local = build(
      { kind: 'recorded', file: 'sweep.log', script },
      { ...point, image: '/data/x.sqsh' },
    );
    expect(local).toContain('runner-local image');
    expect(local).not.toContain('gharunners');
  });

  it('inlines a recorded launch with sources and the stored configuration', () => {
    const output = build({ kind: 'recorded', file: 'sweep.log', script: 'python3 -m x --tp 8' });
    expect(output).toContain('dsr1, b200_sglang, sglang, FP4, concurrency 64');
    expect(output).toContain('https://inferencex.semianalysis.com/api/v1/reproduce?id=42');
    expect(output).toContain('https://github.com/SemiAnalysisAI/InferenceX/tree/abc123');
    expect(output).toContain(
      '## Recorded Launch Command (from `sweep.log`)\n\n```bash\npython3 -m x --tp 8\n```',
    );
    expect(output).toContain('"image": "lmsysorg/sglang:v0.5.0"');
    expect(output).toContain('for fair benchmarking');
    expect(output).toContain('change it to `standard` and keep any other method as recorded');
  });

  it('points to the reproduce record for a large launch and says when none was recorded', () => {
    const large = build({ kind: 'recorded', file: 'sweep.log', script: 'x'.repeat(20_000) });
    expect(large).toContain(
      'Too long to inline; read it from `https://inferencex.semianalysis.com/api/v1/reproduce?id=42`',
    );
    expect(large).not.toContain('x'.repeat(20_000));
    expect(build({ kind: 'unavailable', reason: 'not-recorded' })).toContain(
      'No launch command was recorded',
    );
  });

  it('copies unofficial overlays from the point alone', () => {
    const output = build(null, { ...point, id: -1 } as InferenceData);
    expect(output).toContain('unofficial run overlay');
    expect(output).not.toContain('/api/v1/reproduce');
    expect(output).toContain(
      '- Workflow run: https://github.com/SemiAnalysisAI/InferenceX/actions/runs/9',
    );
  });
});
