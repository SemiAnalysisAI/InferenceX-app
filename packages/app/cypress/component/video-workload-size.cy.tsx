import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { workloadSize } from '@/components/video-benchmark/workload-size';
import { WorkloadSizeInfo } from '@/components/video-benchmark/WorkloadSizeInfo';

// The published H3 and Wan2.2 plans; the fixtures History holds only H3, so the comparison is
// exercised here.
const h3 = workloadSize({
  model_id: 'MiniMaxAI/MiniMax-H3',
  generation: { width: 1344, height: 768, frame_count: 124, fps: 24, num_inference_steps: 49 },
})!;
const wan = workloadSize({
  model_id: 'Wan-AI/Wan2.2-T2V-A14B-Diffusers',
  generation: {
    width: 832,
    height: 480,
    frame_count: 81,
    fps: 16,
    num_inference_steps: 40,
    guidance_scale: 4,
  },
})!;
const WAN = 'Wan-AI/Wan2.2-T2V-A14B-Diffusers';

function mountInfo(pathname: string) {
  cy.viewport(900, 600);
  cy.mount(
    <PathnameContext.Provider value={pathname}>
      <p className="p-4 text-xs font-medium text-muted-foreground">
        MiniMaxAI/MiniMax-H3 · 1344×768 · 5 s · 24 fps · 49 steps
        <WorkloadSizeInfo size={h3} others={[{ label: WAN, size: wan }]} testId="size" />
      </p>
    </PathnameContext.Provider>,
  );
  cy.get('[data-testid="size"]').click();
}

/** The value beside a row's label in the open card. */
const row = (label: string) => cy.contains('[data-testid="size-content"] dt', label).next('dd');

describe('WorkloadSizeInfo', () => {
  it('states the selected workload’s DiT work and how it compares with another workload', () => {
    mountInfo('/vgx');
    cy.get('[data-testid="size-content"]')
      .should('contain', 'DiT work per clip')
      .and('contain', '37,710')
      .and('contain', '≈171 PFLOP');
    row('Wan2.2-T2V-A14B-Diffusers (≈133 PFLOP)').should('have.text', '1.29×');
  });

  it('reads in Chinese on a /zh page', () => {
    mountInfo('/zh/vgx');
    cy.get('[data-testid="size-content"]')
      .should('contain', '每条视频的 DiT 计算量')
      .and('contain', '约 171 PFLOP');
    row('Wan2.2-T2V-A14B-Diffusers (≈133 PFLOP)').should('have.text', '1.29 倍');
  });
});
