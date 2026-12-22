import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { workloadSize } from '@/components/video-benchmark/workload-size';
import { WorkloadSizeInfo } from '@/components/video-benchmark/WorkloadSizeInfo';

// The published H3 plan and Wan2.2's v1 (480p) and v2 (720p) plans; the fixtures History holds only
// H3, so the comparison is exercised here.
const h3 = workloadSize({
  model_id: 'MiniMaxAI/MiniMax-H3',
  generation: { width: 1344, height: 768, frame_count: 124, fps: 24, num_inference_steps: 49 },
})!;
const wan = (width: number, height: number) =>
  workloadSize({
    model_id: 'Wan-AI/Wan2.2-T2V-A14B-Diffusers',
    generation: {
      width,
      height,
      frame_count: 81,
      fps: 16,
      num_inference_steps: 40,
      guidance_scale: 4,
    },
  })!;
// Named as the dashboard names a model's workloads when it has more than one.
const others = [
  { label: 'Wan2.2 T2V A14B · 832×480', size: wan(832, 480) },
  { label: 'Wan2.2 T2V A14B · 1280×720', size: wan(1280, 720) },
];

function mountInfo(pathname: string) {
  cy.viewport(900, 600);
  cy.mount(
    <PathnameContext.Provider value={pathname}>
      <p className="p-4 text-xs font-medium text-muted-foreground">
        MiniMaxAI/MiniMax-H3 · 1344×768 · 5 s · 24 fps · 49 steps
        <WorkloadSizeInfo size={h3} others={others} testId="size" />
      </p>
    </PathnameContext.Provider>,
  );
  cy.get('[data-testid="size"]').click();
}

describe('WorkloadSizeInfo', () => {
  it('states the selected workload’s DiT work and how it compares with another workload', () => {
    mountInfo('/vgx');
    cy.get('[data-testid="size-content"]')
      .should('contain', 'DiT work per clip')
      .and('contain', '37,710')
      .and('contain', '≈171 PFLOP')
      .and('contain', '37,710 latent tokens × 49 forwards')
      .and('contain', '1.29× Wan2.2 T2V A14B · 832×480 (≈133\u00A0PFLOP)')
      .and('contain', '0.33× Wan2.2 T2V A14B · 1280×720 (≈519\u00A0PFLOP)');
  });

  it('reads in Chinese on a /zh page', () => {
    mountInfo('/zh/vgx');
    cy.get('[data-testid="size-content"]')
      .should('contain', '每条视频的 DiT 计算量')
      .and('contain', '约 171 PFLOP')
      .and('contain', 'Wan2.2 T2V A14B · 832×480（约\u00A0133\u00A0PFLOP）的 1.29 倍')
      .and('contain', 'Wan2.2 T2V A14B · 1280×720（约\u00A0519\u00A0PFLOP）的 0.33 倍');
  });
});
