// @test-environment jsdom
import { describe, it, expect } from 'bun:test';

import type { HardwareConfig, InferenceData } from '@/components/inference/types';
import { powerBasisPillHtml } from '@/components/inference/powerx/PowerBasisPill';
import { modelSystemPower, type SystemPowerEstimate } from '@/lib/power/modeled-system-power';
import { gb300DisaggRow } from '@/lib/power/nvl72-power.fixture';
import {
  SYSTEM_POWER_MODEL_REVISION,
  SYSTEM_POWER_MODEL_SOURCE_URL,
} from '@/lib/power/system-power-categories';
import { getInferenceHardwareConfig } from '@/lib/benchmarks/inference-labels';
import { applyUtilization } from '@/components/inference/utils/utilization';
import {
  buildPointDetails,
  generateHoverTooltipContent,
  getPointLabel,
  type TooltipConfig,
} from '@/components/inference/utils/tooltipUtils';
import {
  comparisonDetailsText,
  detailsHtml,
  detailsText,
} from '@/components/inference/utils/point-details-test-helpers';

// ---------------------------------------------------------------------------
// fixture factories
// ---------------------------------------------------------------------------
function pt(overrides: Partial<InferenceData> = {}): InferenceData {
  return {
    date: '2025-06-15',
    x: 100,
    y: 500,
    tp: 8,
    conc: 64,
    hwKey: 'h100',
    precision: 'fp8',
    tpPerGpu: { y: 1000, roof: false },
    tpPerMw: { y: 50, roof: false },
    costh: { y: 1, roof: false },
    costr: { y: 1, roof: false },
    costhi: { y: 1, roof: false },
    costri: { y: 1, roof: false },
    ...overrides,
  } as InferenceData;
}

const mockHardwareConfig: HardwareConfig = {
  h100: {
    name: 'h100',
    label: 'H100',
    suffix: '',
    gpu: 'H100',
    color: 'red',
    power: 700,
    costh: 2.8,
    costr: 0.7,
  },
  b200: {
    name: 'b200',
    label: 'B200',
    suffix: '(TRTLLM)',
    gpu: 'B200',
    color: 'blue',
    power: 1000,
    costh: 5,
    costr: 1.25,
  },
} as unknown as HardwareConfig;

function tooltipConfig(overrides: Partial<TooltipConfig> = {}): TooltipConfig {
  return {
    data: pt(),
    xLabel: 'E2E Latency (ms)',
    yLabel: 'Throughput per Chip',
    selectedYAxisMetric: 'y_tpPerGpu',
    hardwareConfig: mockHardwareConfig,
    ...overrides,
  };
}

function tableCells(config: TooltipConfig, selector: string) {
  const table = new DOMParser()
    .parseFromString(detailsHtml(config), 'text/html')
    .querySelector(selector)!;
  return [...table.querySelectorAll('tr')].map((tr) =>
    [...tr.children].map((cell) => cell.textContent),
  );
}

const latencyCells = (config: TooltipConfig) => tableCells(config, '[data-pinned-latency]');
const idleCells = (config: TooltipConfig) =>
  tableCells(config, '[data-testid="tooltip-idle-power"]');
const perGpuCells = (config: TooltipConfig) =>
  tableCells(config, '[data-testid="tooltip-power-per-gpu"]');
const workerCells = (config: TooltipConfig) =>
  tableCells(config, '[data-testid="tooltip-worker-power"] table');

const systemPower = {
  status: 'supported',
  unit: 'chassis',
  hardware: 'h100',
  modelRevision: SYSTEM_POWER_MODEL_REVISION,
  operatingState: { workload: 'agentic' as const, scaleOut: true },
  gpuCount: 16,
  chassisCount: 2,
  itWatts: 12000,
  itWattsPerGpu: 750,
  facilityWatts: 14400,
  pue: 1.2,
  measuredGpuWattsPerGpu: 500,
  modeledGpuCount: 16,
  deploymentItWatts: 12000,
  deploymentFacilityWatts: 14400,
  deploymentBreakdownWatts: {
    gpu: 8000,
    measuredCpu: 0,
    cpu: 900,
    memory: 360,
    nic: 600,
    nvswitch: 300,
    storage: 150,
    other: 90,
    fans: 500,
    psuLoss: 500,
    network: 600,
    facility: 2400,
  },
  topologyBasis: 'worker-hosts',
  chassisBasis: 'full',
  telemetryBasis: 'validated-v2',
  cpuBasis: 'modeled',
  measuredCpuSocketWatts: null,
  idle: null,
} satisfies SystemPowerEstimate;

describe('run-specific framework tooltip labels', () => {
  it.each(['en', 'zh'] as const)('uses point provenance in all tooltip paths (%s)', (locale) => {
    const hwKey = 'mi355x_mori-sglang';
    const target = pt({
      hwKey,
      framework: 'mori-sglang',
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34926284365/attempts/1',
    });
    const historical = {
      ...target,
      run_url: target.run_url!.replace('34926284365', '34926284364'),
    };
    const hardwareConfig = {
      [hwKey]: getInferenceHardwareConfig(hwKey, undefined, [target, historical]),
    };
    for (const point of [target, historical]) {
      const config = tooltipConfig({ data: point, hardwareConfig, locale });
      const outputs = [
        detailsText(config),
        comparisonDetailsText(config),
        detailsText({
          ...config,
          overlayData: { data: [target, historical], hardwareConfig, label: 'test-run' },
        }),
      ];
      for (const html of outputs) {
        expect(html).toContain(
          point === target ? 'MI355X\nMoRI UMBP SGLang · FP8\n' : 'MI355X\nMoRI SGLang · FP8\n',
        );
        expect(html).not.toContain('MoRI SGLang / MoRI UMBP SGLang');
        if (point === historical) expect(html).not.toContain('MoRI UMBP SGLang');
      }
    }
  });
});

const makeTooltipConfig = (overrides: Partial<TooltipConfig> = {}) =>
  tooltipConfig({
    data: pt({ modeledSystemPower: systemPower }),
    selectedYAxisMetric: 'y_measuredAvgPower',
    ...overrides,
  });

describe('modeled system-power tooltip', () => {
  it('separates measured input, normalized IT power, and whole-deployment facility power', () => {
    const html = detailsText(makeTooltipConfig());
    expect(perGpuCells(makeTooltipConfig())).toEqual([
      ['W/GPU', ''],
      ['GPU measured', '500'],
      ['IT modeled, no PUE', '750'],
      ['Facility modeled', '900'],
    ]);
    expect(html).toContain('12,000 W');
    expect(html).toContain('14,400 W');
    expect(html).toContain('PUE 1.2');
    expect(html).toContain('Modeled facility power');
    expect(html).not.toMatch(/Measured (?:deployment )?(?:IT|facility)/u);
    expect(html).toContain('2 full eight-GPU chassis · 16 GPUs');
    expect(html).toContain('Operating state: agentic · scale-out on');
    expect(html).toContain(
      'Includes GPU chassis CPUs; excludes separate CPU-only frontend/router hosts.',
    );
    expect(detailsHtml(makeTooltipConfig())).toContain(SYSTEM_POWER_MODEL_SOURCE_URL);
    expect(html).not.toContain('12,000 W/GPU');
    expect(html).not.toContain('Unmeasured chassis GPUs');
  });

  it('labels an extrapolated partial chassis and reports the measured GPUs’ share', () => {
    const data = pt({
      physicalChips: 4,
      modeledSystemPower: {
        ...systemPower,
        gpuCount: 4,
        chassisCount: 1,
        modeledGpuCount: 8,
        itWatts: 6000,
        facilityWatts: 7200,
        deploymentItWatts: 3000,
        deploymentFacilityWatts: 3600,
        topologyBasis: 'single-node',
        chassisBasis: 'extrapolated',
      },
    });
    const html = detailsText(makeTooltipConfig({ data }));
    expect(html).toContain(
      '1 eight-GPU chassis · 4 of 8 GPUs measured, extrapolated to full chassis',
    );
    expect(html).toContain('Unmeasured chassis GPUs are assumed to run the same workload');
    expect(html).toContain('3,000 W');
    expect(html).toContain('3,600 W');
    expect(html).not.toContain('6000 W');
    expect(html).not.toContain('7200 W');
    expect(html).toContain('4 chips');

    const zh = detailsText(makeTooltipConfig({ data, locale: 'zh' }));
    expect(zh).toContain('1 个八卡机箱 · 实测 4/8 张 GPU，按满机箱外推');
    expect(zh).toContain('假设机箱内未实测的 GPU 运行相同负载');
    expect(zh).toContain('3,000 W');
    expect(zh).not.toContain('6000 W');
  });

  it('names NVL72 trays, the measured Grace socket, and the rack-share basis (en/zh)', () => {
    const data = pt({ hwKey: 'gb300', modeledSystemPower: modelSystemPower(gb300DisaggRow()) });
    const html = detailsText(makeTooltipConfig({ data }));
    expect(html).toContain('2 full NVL72 compute trays · 8 GPUs');
    expect(html).toContain('Measured Grace socket power: 98 W/socket');
    expect(html).toContain('Measured: GPU boards and whole Grace sockets');
    expect(html).toContain('each tray takes 1/18 of the rack');
    expect(html).toContain('PUE 1.1');
    expect(html).not.toContain('eight-GPU chassis');
    expect(html).not.toContain('regulator');

    const zh = detailsText(makeTooltipConfig({ data, locale: 'zh' }));
    expect(zh).toContain('2 个完整 NVL72 计算 tray · 8 张 GPU');
    expect(zh).toContain('Grace socket 实测功耗');
    expect(zh).toContain('每个 tray 分摊机架的 1/18');
  });

  it('preserves the same model provenance in unofficial and date-comparison tooltips', () => {
    const cases: [InferenceData, string[]][] = [
      [pt({ modeledSystemPower: systemPower }), ['<td>500</td>', '<td>750</td>', 'PUE 1.2']],
      [
        pt({ hwKey: 'gb300', modeledSystemPower: modelSystemPower(gb300DisaggRow()) }),
        ['2 full NVL72 compute trays · 8 GPUs', '98 W/socket', 'PUE 1.1'],
      ],
      [
        pt({
          hwKey: 'mi355x',
          modeledSystemPower: {
            ...systemPower,
            hardware: 'mi355x',
            cpuBasis: 'measured',
            measuredCpuSocketWatts: 210.25,
          },
        }),
        [
          'Measured CPU package power (RAPL):</strong> 210 W/socket',
          'Measured: GPU boards and host CPU packages',
        ],
      ],
    ];
    for (const [data, expected] of cases) {
      const official = makeTooltipConfig({ data });
      const overlay = detailsHtml({
        ...official,
        overlayData: {
          label: 'PowerX comparison',
          hardwareConfig: mockHardwareConfig,
        } as TooltipConfig['overlayData'],
      });
      for (const html of [overlay, detailsHtml({ ...official, comparisonDate: true })]) {
        for (const text of expected) expect(html).toContain(text);
        const link = new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('[data-testid="tooltip-modeled-system-power"] a')!;
        expect(link.textContent).toEndWith(` · ${SYSTEM_POWER_MODEL_REVISION.slice(0, 7)}`);
        expect(link.getAttribute('title')).toBe(SYSTEM_POWER_MODEL_REVISION);
      }
    }
  });

  it('adds an Idle column to the per-GPU power table when the point has an idle window (en/zh)', () => {
    const idle = {
      itWattsPerGpu: 523.6,
      facilityWattsPerGpu: 575.9,
      measuredCpuSocketWatts: 94.8,
    };
    const data = pt({
      idle_avg_power_w: 224,
      modeledSystemPower: { ...systemPower, idle },
    });
    expect(idleCells(makeTooltipConfig({ data }))).toEqual([
      ['W/GPU', 'Serving', 'Idle'],
      ['GPU measured', '500', '224'],
      ['IT modeled, no PUE', '750', '524'],
      ['Facility modeled', '900', '576'],
    ]);
    expect(idleCells(makeTooltipConfig({ data, locale: 'zh' }))[0]).toEqual([
      'W/GPU',
      '负载',
      '空闲',
    ]);
    expect(detailsHtml(makeTooltipConfig())).not.toContain('tooltip-idle-power');
    const text = detailsText(makeTooltipConfig({ data }));
    expect(text).toContain('Idle: before the first request');
    expect(text).not.toContain('Measured GPU power:');
    expect(text).not.toContain('W/GPU GPU');

    const rapl = {
      ...systemPower,
      idle,
      cpuBasis: 'measured',
      measuredCpuSocketWatts: 210.25,
    } as const;
    const withSocket = detailsText(
      makeTooltipConfig({
        data: pt({ idle_avg_power_w: 224, modeledSystemPower: rapl }),
      }),
    );
    expect(withSocket).toMatch(
      /Facility modeled 900 576 Idle: before the first request\s*Power details\s*InferenceX Power Model \(beta\)\s*Measured CPU package power \(RAPL\): 210 W\/socket/u,
    );
  });

  it('keeps the W/GPU readings visible and folds everything else into closed Power details', () => {
    const doc = new DOMParser().parseFromString(
      detailsHtml(
        makeTooltipConfig({
          data: pt({
            modeledSystemPower: systemPower,
            power_tier: 'certified',
            avg_power_w: 500,
            p90_power_w: 520,
            joules_per_output_token: 0.5,
          }),
        }),
      ),
      'text/html',
    );
    const disclosure = doc.querySelector('[data-testid="tooltip-power-details"]')!;
    expect(disclosure.hasAttribute('open')).toBe(false);
    expect(
      doc.querySelector('[data-testid="tooltip-power-per-gpu"]')!.closest('details'),
    ).toBeNull();
    for (const id of ['tooltip-chip-power', 'tooltip-energy', 'tooltip-modeled-system-power']) {
      expect(disclosure.querySelector(`[data-testid="${id}"]`), id).not.toBeNull();
    }
  });

  it('keeps the selected token denominator and the GPU measurement window visible on PowerX', () => {
    const config = makeTooltipConfig({
      powerLabelStyle: 'count',
      selectedYAxisMetric: 'y_utilityModeledJPerTotalToken',
      data: pt({
        y: 0.09,
        modeledSystemPower: systemPower,
        measuredJPerTotalToken: { y: 0.05, roof: false },
        measuredJPerOutputToken: { y: 15, roof: false },
        utilityModeledJPerTotalToken: { y: 0.09, roof: false },
        utilityModeledJPerOutputToken: { y: 27, roof: false },
        power_audit: {
          observed_gpu_count: 16,
          expected_gpu_count: 16,
          window_start_unix: 100,
          window_end_unix: 225,
        },
      }),
    });
    const doc = new DOMParser().parseFromString(detailsHtml(config), 'text/html');
    expect(
      perGpuCells(config)
        .slice(1)
        .map((cells) => cells.at(-1)),
    ).toEqual(['0.05', '—', '0.09']);
    expect(doc.querySelector('[data-pinned-parallelism]')?.closest('details')?.open).toBe(false);
    expect(doc.body.textContent).toContain('cached input');
    expect(doc.querySelector('[data-testid="tooltip-power-details"]')?.textContent).toContain(
      '27 J/output token',
    );
    doc.querySelectorAll('details').forEach((section) => section.remove());
    expect(doc.body.textContent).toContain('16/16 GPUs · 2 min 5 s');
    expect(detailsText({ ...config, locale: 'zh' })).toContain('16/16 张 GPU · 2 分 5 秒');
    expect(doc.querySelector('tr[aria-current]')?.lastElementChild?.textContent).toBe('0.09');
  });

  it('dashes idle the model cannot reach and keeps GPU alone without a supported model', () => {
    const noModeledIdle = pt({
      idle_avg_power_w: 224,
      modeledSystemPower: systemPower,
    });
    expect(idleCells(makeTooltipConfig({ data: noModeledIdle })).slice(1)).toEqual([
      ['GPU measured', '500', '224'],
      ['IT modeled, no PUE', '750', '—'],
      ['Facility modeled', '900', '—'],
    ]);
    const unsupported = {
      status: 'unsupported',
      reason: 'hardware',
      modelRevision: systemPower.modelRevision,
    } as const;
    const gpuOnly = pt({
      idle_avg_power_w: 224,
      avg_power_w: 450,
      modeledSystemPower: unsupported,
    });
    expect(idleCells(makeTooltipConfig({ data: gpuOnly }))).toEqual([
      ['W/GPU', 'Serving', 'Idle'],
      ['GPU measured', '450', '224'],
    ]);
  });

  it('shows the selected energy at a utilization below 100% beside unscaled power and names it on the headline', () => {
    const idle = { itWattsPerGpu: 523.6, facilityWattsPerGpu: 575.9, measuredCpuSocketWatts: 94.8 };
    const point = pt({
      idle_avg_power_w: 224,
      avg_power_w: 500,
      modeledSystemPower: { ...systemPower, idle },
      joules_per_output_token: 2,
      joules_per_total_token: 1.2,
      measuredJPerOutputToken: { y: 2, roof: false },
      itModeledJPerOutputToken: { y: 3, roof: false },
      utilityModeledJPerOutputToken: { y: 3.6, roof: false },
      active_token_energy: {
        joulesPerToken: 1.5,
        joulesPerTotalToken: 1.2,
        cachedShare: 0.5,
        cachedShareSource: 'measured',
      },
    });
    const metric = 'y_measuredJPerOutputToken';
    const [scaled] = applyUtilization([point], metric, 50).points;
    const config = makeTooltipConfig({
      data: scaled,
      selectedYAxisMetric: metric,
      yLabel: 'J per output token',
    });
    expect(idleCells(config)).toEqual([
      ['W/GPU', 'Serving', 'Idle', 'Energy at 50%'],
      ['GPU measured', '500', '224', '2.9'],
      ['IT modeled, no PUE', '750', '524', '5.09'],
      ['Facility modeled', '900', '576', '6.11'],
    ]);
    const text = detailsText(config);
    expect(text).toContain('J per output token at an assumed 50% utilization');
    expect(text).toContain('Per total token 1.2');
    expect(text).toMatch(/Per active token 50\.0% of prompt cached \(measured\) 1\.5/u);
    const zh = makeTooltipConfig({ ...config, locale: 'zh', yLabel: '每输出 token 能耗' });
    expect(detailsText(zh)).toContain('每输出 token 能耗（假设服务时长占比 50%）');

    const [gpuOnly] = applyUtilization(
      [{ ...point, modeledSystemPower: undefined }],
      metric,
      25,
    ).points;
    const gpuConfig = makeTooltipConfig({ data: gpuOnly, selectedYAxisMetric: metric });
    expect(idleCells(gpuConfig).map((row) => row[3])).toEqual(['Energy at 25%', '4.69']);
  });

  it('explains unsupported hardware on the measured baseline without substituting zero', () => {
    const html = detailsHtml(
      makeTooltipConfig({
        selectedYAxisMetric: 'y_measuredAvgPower',
        data: pt({
          modeledSystemPower: {
            status: 'unsupported',
            reason: 'hardware',
            modelRevision: systemPower.modelRevision,
          },
        }),
      }),
    );
    expect(html).toContain('No matching chassis model is available');
    expect(html).not.toContain('tooltip-modeled-system-power');
    expect(html).not.toContain('0 W/GPU');
  });

  it('leaves every system-power line to the pinned panel text size', () => {
    const host = document.createElement('div');
    host.innerHTML = detailsHtml(makeTooltipConfig());
    const section = host.querySelector('[data-testid="tooltip-modeled-system-power"]')!;
    const sizes = new Set<string>();
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      let el = node.parentElement;
      while (el && el !== host && !el.style.fontSize) el = el.parentElement;
      sizes.add(el && el !== host ? el.style.fontSize : 'inherited');
    }
    expect([...sizes]).toEqual(['inherited']);
  });

  it('puts each basis pill in its row label, beside that row’s W/GPU reading', () => {
    const html = detailsHtml(makeTooltipConfig());
    const rows = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelectorAll('[data-testid="tooltip-power-per-gpu"] tbody tr');
    expect(
      [...rows].map((tr) => [
        tr.firstElementChild?.querySelector('[data-testid="power-basis-pill"]')?.outerHTML,
        tr.lastElementChild?.textContent,
      ]),
    ).toEqual([
      [powerBasisPillHtml('gpu', 'en'), '500'],
      [powerBasisPillHtml('it', 'en'), '750'],
      [powerBasisPillHtml('facility', 'en'), '900'],
    ]);
    // The pills label NVIDIA and AMD rows alike, so their tooltips name no collector.
    expect(html).not.toContain('DCGM');
  });

  it('keeps the hover card compact and leaves unrelated metrics unchanged', () => {
    const hover = generateHoverTooltipContent({ ...makeTooltipConfig(), color: 'red' });
    expect(hover).not.toContain('500 W/GPU');
    expect(hover).not.toContain('PUE 1.2');
    expect(detailsHtml(makeTooltipConfig({ selectedYAxisMetric: 'y_tpPerGpu' }))).not.toContain(
      'tooltip-modeled-system-power',
    );
  });

  it('localizes the measurement boundary and occupancy assumptions', () => {
    const html = detailsText(makeTooltipConfig({ locale: 'zh' }));
    expect(html).toContain('GPU 实测');
    expect(html).toContain('整个部署的 IT 功耗估算');
    expect(html).toContain('数据中心功耗估算');
    expect(html).not.toMatch(/实测 ?(?:IT|数据中心)/u);
    expect(html).toContain('2 个完整八卡机箱 · 16 张 GPU');
    expect(html).toContain('运行状态： 智能体 · scale-out 开启');
    expect(html).toContain('计入 GPU 机箱内的 CPU');
    expect(html).toContain('不计入独立的纯 CPU 前端或路由主机。');
  });

  it('breaks normalization and host scope into two compact lines in pinned tooltips', () => {
    for (const locale of ['en', 'zh'] as const) {
      const html = detailsHtml(makeTooltipConfig({ locale }));
      const match = /(?<normalization>[^<>]+)<br\s*\/>(?<boundary>[^<>]+)<\/div>/u.exec(html);
      expect(match?.groups?.normalization).toContain(
        locale === 'en' ? 'all modeled chassis GPUs' : '建模机箱的 GPU 总数',
      );
      expect(match?.groups?.boundary).toContain(
        locale === 'en' ? 'frontend/router hosts' : '前端或路由主机',
      );
      expect(match?.groups?.normalization.length).toBeLessThanOrEqual(80);
      expect(match?.groups?.boundary.length).toBeLessThanOrEqual(80);
    }
  });
});

// ===========================================================================
// getPointLabel
// ===========================================================================
describe('getPointLabel', () => {
  it('returns tp as string when no ep field', () => {
    expect(getPointLabel(pt({ tp: 8 }))).toBe('8');
  });

  it('returns "TEP8" when tp === ep and dp_attention is false', () => {
    expect(getPointLabel(pt({ tp: 8, ep: 8, dp_attention: false }))).toBe('TEP8');
  });

  it('returns "DEP8" when tp === ep and dp_attention is true', () => {
    expect(getPointLabel(pt({ tp: 8, ep: 8, dp_attention: true }))).toBe('DEP8');
  });

  it('returns "EP4" when ep > 1 and ep !== tp', () => {
    expect(getPointLabel(pt({ tp: 2, ep: 4 }))).toBe('EP4');
  });

  it('returns "DPAEP4" when ep > 1, ep !== tp, dp_attention is true', () => {
    expect(getPointLabel(pt({ tp: 2, ep: 4, dp_attention: true }))).toBe('DPAEP4');
  });

  it('returns "TP4" when ep is 1', () => {
    expect(getPointLabel(pt({ tp: 4, ep: 1 }))).toBe('TP4');
  });

  it('includes DCP and PCP in the point label when non-default', () => {
    expect(
      getPointLabel(
        pt({
          tp: 8,
          decode_tp: 8,
          ep: 1,
          prefill_dcp_size: 8,
          decode_dcp_size: 8,
          prefill_pcp_size: 1,
          decode_pcp_size: 1,
        }),
      ),
    ).toBe('TP8/DCP8');
    expect(
      getPointLabel(pt({ tp: 8, decode_tp: 8, ep: 1, decode_dcp_size: 8, prefill_pcp_size: 4 })),
    ).toBe('TP8/DCP8/PCP4');
  });

  it('returns "DPATP4" when ep is 1 and dp_attention is true', () => {
    expect(getPointLabel(pt({ tp: 4, ep: 1, dp_attention: true }))).toBe('DPATP4');
  });

  it('returns multinode disagg format', () => {
    const result = getPointLabel(
      pt({
        tp: 8,
        ep: 4,
        is_multinode: true,
        disagg: true,
        prefill_tp: 4,
        prefill_ep: 4,
        prefill_dp_attention: false,
        decode_tp: 8,
        decode_ep: 32,
        decode_dp_attention: true,
        prefill_num_workers: 2,
        decode_num_workers: 1,
      }),
    );
    expect(result).toBe('2xTEP4+1xDPAEP32');
  });

  it('uses fallback values for multinode disagg when specific fields are undefined', () => {
    const result = getPointLabel(
      pt({
        tp: 8,
        ep: 4,
        is_multinode: true,
        disagg: true,
      }),
    );
    // falls back to d.tp=8 and d.ep=4 for both prefill and decode
    // configSegmentLabel(8, 4, undefined): ep>1 && tp!==ep → "EP4"
    expect(result).toBe('1xEP4+1xEP4');
  });

  it('returns tp string when ep is explicitly undefined', () => {
    const d = pt({ tp: 4 });
    // ensure ep and prefill_ep are not set
    delete (d as any).ep;
    delete (d as any).prefill_ep;
    expect(getPointLabel(d)).toBe('4');
  });
});

// ===========================================================================
// buildPointDetails
// ===========================================================================
describe('buildPointDetails', () => {
  it('renders View charts as a same-tab anchor so browsers offer open-in-new-tab', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({ id: 1, benchmark_type: 'agentic_traces' }),
        hasTrace: true,
      }),
    );
    expect(html).toContain('data-action="view-charts"');
    expect(html).toContain('href="/infx/inference/agentic/1"');
    expect(html).not.toContain('data-action="view-charts" target=');
  });

  it('renders View logs only for points with a stored server log', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({ id: 7, benchmark_type: 'agentic_traces' }),
        hasLog: true,
      }),
    );
    expect(html).toContain('data-action="view-logs"');
    expect(html).toContain('href="/infx/inference/agentic/7?view=logs"');
    expect(
      detailsText(
        tooltipConfig({
          data: pt({ id: 7, benchmark_type: 'agentic_traces' }),
          hasLog: false,
        }),
      ),
    ).not.toContain('data-action="view-logs"');
  });

  it.each([
    [{ spec_decoding: 'draft_model' }, 'Draft Model', null],
    [
      {
        spec_decoding: 'draft_model',
        spec_algorithm: 'dflash',
        spec_draft_model: 'RadixArk/Muse-Spark-Open-DFlash2',
      },
      'DFlash',
      'RadixArk/Muse-Spark-Open-DFlash2',
    ],
    [
      { spec_decoding: 'mtp', spec_algorithm: 'dspark', spec_draft_model: 'native' },
      'DSpark',
      'native',
    ],
    [{ spec_decoding: 'none', spec_algorithm: 'dspark', spec_draft_model: 'native' }, 'Off', null],
  ])('labels speculative decoding by what the server ran: %j', (fields, label, draft) => {
    const text = detailsText(
      tooltipConfig({ data: pt({ id: 3, benchmark_type: 'agentic_traces', ...fields }) }),
    );
    expect(text).toContain(`Speculative Decoding: ${label}`);
    if (draft) expect(text).toContain(`Draft Model: ${draft}`);
    else expect(text).not.toContain('Draft Model:');
  });

  it('gives the draft model its own full-width line that wraps only after a slash', () => {
    const html = detailsHtml(
      tooltipConfig({
        data: pt({
          id: 3,
          benchmark_type: 'agentic_traces',
          spec_decoding: 'mtp',
          spec_algorithm: 'dspark',
          spec_draft_model: 'Inferact/Kimi-K3.1-Pro-DSpark',
        }),
      }),
    );
    expect(html).toContain(
      '<div class="tooltip-line pinned-line-wide"><strong>Draft Model:</strong> Inferact/<wbr>Kimi-K3.1-Pro-DSpark</div>',
    );
  });

  it('routes fixed-sequence log actions to the fixed benchmark log viewer', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({ id: 96255, benchmark_type: 'single_turn' }),
        hasLog: true,
      }),
    );
    expect(html).toContain('data-action="view-logs"');
    expect(html).toContain('href="/infx/inference/logs/96255"');
    expect(html).not.toContain('/infx/inference/agentic/96255');
  });

  it('localizes point-detail actions and their /zh routes', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({ id: 7, benchmark_type: 'agentic_traces' }),
        hasTrace: true,
        hasLog: true,
        locale: 'zh',
      }),
    );
    expect(html).toContain('查看图表');
    expect(html).toContain('href="/zh/infx/inference/agentic/7"');
    expect(html).toContain('查看日志');
    expect(html).toContain('href="/zh/infx/inference/agentic/7?view=logs"');
  });

  it('localizes agentic request counters and workflow link chrome for Chinese tooltips', () => {
    const html = detailsText(
      tooltipConfig({
        locale: 'zh',
        runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
        data: pt({
          benchmark_type: 'agentic_traces',
          num_requests_successful: 9,
          num_requests_total: 10,
          client_prompt_tokens: 12_345,
          client_generation_tokens: 678,
        }),
      }),
    );

    expect(html).toContain('请求： 9 / 10 (90%)');
    expect(html).toContain('Token 数');
    expect(html).toContain('提示 token 12,345');
    expect(html).toContain('生成 token 678');
    expect(html).toContain('GitHub Actions 运行记录');
    expect(html).not.toContain('Requests:');
    expect(html).not.toContain('GitHub Actions Run');
  });

  it('localizes dates, DPA flags, and worker labels for Chinese disaggregated tooltips', () => {
    const html = detailsText(
      tooltipConfig({
        locale: 'zh',
        data: pt({
          date: '2026-01-02',
          actualDate: '2026-01-02',
          ep: 2,
          disagg: true,
          is_multinode: true,
          prefill_tp: 2,
          prefill_ep: 2,
          prefill_dp_attention: true,
          prefill_num_workers: 2,
          decode_tp: 4,
          decode_ep: 4,
          decode_dp_attention: false,
          decode_num_workers: 1,
          num_prefill_gpu: 4,
          num_decode_gpu: 4,
        }),
      }),
    );

    expect(html).toContain('\n2026年1月2日\n');
    expect(html).toContain('个芯片 配置 worker 数');
    expect(html).toContain('预填充 4 DEP2 2');
    expect(html).toContain('解码 4 TEP4 1');
    expect(html).not.toContain('True');
    expect(html).not.toContain('Workers');
  });

  it('omits View charts when the point id is non-persisted (0 / NaN), even if pinned + hasTrace', () => {
    // Overlay agentic points arrive with id 0 / NaN — the button would otherwise
    // link to /infx/inference/agentic/0, a doomed lookup.
    for (const badId of [0, Number.NaN]) {
      const html = detailsText(
        tooltipConfig({
          data: pt({ id: badId, benchmark_type: 'agentic_traces' }),
          hasTrace: true,
        }),
      );
      expect(html).not.toContain('data-action="view-charts"');
      expect(html).not.toContain('data-action="view-logs"');
    }
  });

  it('includes hardware display label from config', () => {
    const html = detailsText(tooltipConfig());
    expect(html).toContain('H100');
  });

  it('lists every point-detail action for a measured agentic point', () => {
    const details = buildPointDetails(
      tooltipConfig({
        hasTrace: true,
        hasLog: true,
        showPowerTelemetry: true,
        selectedYAxisMetric: 'y_measuredAvgPower',
        runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
        data: pt({
          id: 42,
          benchmark_type: 'agentic_traces',
          power_audit: { source: 'power_validation_h100_conc8.json' },
          run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
        }),
      }),
    );
    expect(details.links.map((link) => link.action)).toEqual([
      'run',
      'view-charts',
      'view-logs',
      'view-power-telemetry',
      'view-power-trace',
      'reproduce',
    ]);
  });

  it('offers Reproduce on unofficial overlay points that lack stored-result actions', () => {
    const details = buildPointDetails(
      tooltipConfig({
        hasTrace: true,
        hasLog: true,
        showPowerTelemetry: true,
        data: pt({ id: undefined, benchmark_type: 'agentic_traces' }),
      }),
    );
    expect(details.links.map((link) => link.action)).toEqual(['reproduce']);
  });

  it('offers no Reproduce for accelerators other than NVIDIA and AMD GPUs', () => {
    const details = buildPointDetails(tooltipConfig({ data: pt({ id: undefined, hw: 'tpuv7' }) }));
    expect(details.links.map((link) => link.action)).not.toContain('reproduce');
  });

  it('includes date, xLabel, and yLabel', () => {
    const html = detailsText(tooltipConfig());
    expect(html).toContain('2025-06-15');
    expect(html).toContain('E2E Latency (ms)');
    expect(html).toContain('Throughput per Chip');
  });

  it('includes image field when present', () => {
    expect(detailsHtml(tooltipConfig({ data: pt({ image: 'vllm-v0.6.0' }) }))).toContain(
      '<p>vllm-v0.6.0</p>',
    );
  });

  it('keeps the complete image and SHA', () => {
    const html = detailsHtml(tooltipConfig({ data: pt({ image: 'vllm-v0.6.0 abc123' }) }));
    expect(html).toContain('<p>vllm-v0.6.0 abc123</p>');
  });

  it('omits image section when no image', () => {
    expect(detailsHtml(tooltipConfig())).not.toContain('pinned-Image');
  });

  it('includes output throughput when metric is y_tpPerGpu and field exists', () => {
    const html = detailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_tpPerGpu',
        data: pt({ outputTputPerGpu: { y: 500, roof: false } }),
      }),
    );
    expect(html).toContain('Output Token Throughput per Chip');
  });

  it('omits output throughput when metric is not y_tpPerGpu', () => {
    const html = detailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_costh',
        data: pt({ outputTputPerGpu: { y: 500, roof: false } }),
      }),
    );
    expect(html).not.toContain('Output Token Throughput per Chip');
  });

  it('includes input throughput when metric is y_tpPerGpu and field exists', () => {
    const html = detailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_tpPerGpu',
        data: pt({ inputTputPerGpu: { y: 200, roof: false } }),
      }),
    );
    expect(html).toContain('Input Token Throughput per Chip');
  });

  it('includes precision in uppercase', () => {
    const html = detailsText(tooltipConfig({ data: pt({ precision: 'fp8' }) }));
    expect(html).toContain('FP8');
  });

  it('shows offload type, backend, and version instead of the binary offload mode', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({
          benchmark_type: 'agentic_traces',
          offload_mode: 'on',
          kv_offloading: 'dram',
          kv_offload_backend: 'mooncake',
          kv_offload_backend_version: '0.3.11.post1',
        }),
      }),
    );
    expect(html).toContain('Offload Type: DRAM');
    expect(html).toContain('KV Offload Engine: Mooncake 0.3.11.post1');
    expect(html).not.toContain('Offload Mode');
  });

  it('keeps a clearly marked binary fallback for legacy agentic rows', () => {
    const enabled = detailsText(
      tooltipConfig({
        data: pt({
          benchmark_type: 'agentic_traces',
          offload_mode: 'on',
          kv_offloading: undefined,
        }),
      }),
    );
    const disabledZh = detailsText(
      tooltipConfig({
        locale: 'zh',
        data: pt({
          benchmark_type: 'agentic_traces',
          offload_mode: 'off',
          kv_offloading: undefined,
        }),
      }),
    );

    expect(enabled).toContain('Offload Type: Enabled (legacy data)');
    expect(disabledZh).toContain('offload 类型： 已禁用（旧版数据）');
  });

  it('does not treat the fixed-sequence offload default as legacy metadata', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({
          benchmark_type: 'single_turn',
          offload_mode: 'off',
          kv_offloading: undefined,
        }),
      }),
    );

    expect(html).not.toContain('Offload Type');
    expect(html).not.toContain('legacy data');
  });

  it('shows multinode KV transfer and cache-hit metadata for fixed-sequence points', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({
          benchmark_type: 'single_turn',
          is_multinode: true,
          kv_p2p_transfer: 'nixl',
          server_gpu_cache_hit_rate: 0.875,
        }),
      }),
    );
    expect(html).toContain('KV Transfer Engine: NIXL');
    expect(html).toContain('Chip 87.5%');
  });

  it('hides stale CPU cache hits when offload is disabled', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({
          kv_offloading: 'none',
          offload_mode: 'on',
          server_gpu_cache_hit_rate: 0.8,
          server_cpu_cache_hit_rate: 0.42,
          theoretical_cache_hit_rate: 0.9,
        }),
      }),
    );

    expect(html).not.toContain('CPU');
    expect(html).toContain('Chip 80.0%');
    expect(html).toContain('theoretical 90.0%');
  });

  it('uses legacy offload mode to gate CPU cache hits when no descriptor exists', () => {
    const disabled = detailsText(
      tooltipConfig({
        data: pt({
          kv_offloading: undefined,
          offload_mode: 'off',
          server_cpu_cache_hit_rate: 0.42,
        }),
      }),
    );
    const enabled = detailsText(
      tooltipConfig({
        data: pt({
          kv_offloading: undefined,
          offload_mode: 'on',
          server_cpu_cache_hit_rate: 0.42,
        }),
      }),
    );

    expect(disabled).not.toContain('CPU Cache Hit Rate');
    expect(enabled).toContain('CPU Cache Hit Rate: 42.0%');
  });

  it('labels TRTLLM offload cache hits as a combined chip and CPU rate', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({
          framework: 'dynamo-trt',
          kv_offloading: 'dram',
          server_gpu_cache_hit_rate: 0.978,
          server_cpu_cache_hit_rate: undefined,
        }),
      }),
    );

    expect(html).toContain('Chip + CPU 97.8%');
    expect(html).not.toContain('CPU Cache Hit Rate');
  });

  it('uses Chinese labels for new cache metadata on /zh surfaces', () => {
    const html = detailsText(
      tooltipConfig({
        locale: 'zh',
        data: pt({
          kv_offloading: 'dram',
          kv_offload_backend: 'lmcache',
          router_name: 'vllm-router',
          router_version: '0.1.14',
        }),
      }),
    );
    expect(html).toContain('offload 类型： DRAM');
    expect(html).toContain('KV offload 引擎： LMCache');
    expect(html).toContain('路由器： vLLM Router 0.1.14');
  });

  it('omits the offload type row when the canonical tier is none', () => {
    const en = detailsText(tooltipConfig({ data: pt({ kv_offloading: 'none' }) }));
    const zh = detailsText(tooltipConfig({ locale: 'zh', data: pt({ kv_offloading: 'none' }) }));

    expect(en).not.toContain('Offload Type');
    expect(zh).not.toContain('offload 类型');
  });

  it('falls back to hwKey when hardware config entry is missing', () => {
    const html = detailsText(tooltipConfig({ data: pt({ hwKey: 'unknown_gpu' }) }));
    expect(html).toContain('unknown_gpu');
  });

  it('renders a compact, non-selectable hover card without links or a dismiss hint', () => {
    const config = tooltipConfig({
      data: pt({ id: 7, benchmark_type: 'agentic_traces', tp: 16, ep: 32, dp_attention: true }),
      hasLog: true,
      runUrl: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
    });
    const html = generateHoverTooltipContent({ ...config, color: 'red' });
    expect(html).toContain('user-select: none');
    expect(html).toContain('500');
    expect(html).toContain('>ms<');
    expect(html).toContain('16 chips · DPAEP32');
    expect(html).toContain('conc 64');
    expect(html).not.toContain('data-action');
    expect(html).not.toContain('dismiss');
  });

  it('does not include the removed Track Over Time action', () => {
    const html = detailsText(tooltipConfig());
    expect(html).not.toContain('data-action="track-over-time"');
    expect(html).not.toContain('Track Over Time');
    expect(html).not.toContain('Untrack Over Time');
  });

  it('tabulates median and P90 latency without P99 in axis units with dashes for missing fields', () => {
    const data = pt({
      mean_ttft: 9,
      median_ttft: 0.31603,
      p75_ttft: 9,
      p90_ttft: 1.27063,
      p95_ttft: 9,
      p99_ttft: 0,
      median_e2el: 2.25182,
      p90_e2el: 20.53009,
      median_intvty: 220.264,
      p90_intvty: 178.571,
      p99_intvty: 150.4,
      p90_e2e_norm_intvty: 87.82,
      client_prompt_tokens: 1000,
      client_generation_tokens: 100,
    });
    expect(latencyCells(tooltipConfig({ data }))).toEqual([
      ['', 'Med', 'P90'],
      ['TTFT s', '0.32', '1.27'],
      ['E2EL s', '2.25', '20.5'],
      ['Interactivity tok/s/user', '220', '179'],
      ['Norm. interactivity tok/s/user', '—', '87.8'],
    ]);
    const zh = latencyCells(tooltipConfig({ data, locale: 'zh' }));
    expect(zh[0]).toEqual(['', '中位', 'P90']);
    expect(zh.map((cells) => cells[0])).toEqual([
      '',
      'TTFT s',
      '端到端延迟 s',
      '交互性 tok/s/user',
      '归一化交互性 tok/s/user',
    ]);
    const overlay = tooltipConfig({
      data,
      overlayData: { label: 'branch', hardwareConfig: mockHardwareConfig, data: [] },
    });
    expect(latencyCells(overlay)).toEqual(latencyCells(tooltipConfig({ data })));
    const html = detailsHtml(tooltipConfig({ data }));
    expect(html.indexOf('data-pinned-config')).toBeLessThan(html.indexOf('data-pinned-latency'));
    expect(html.indexOf('data-pinned-latency')).toBeLessThan(html.indexOf('data-pinned-tokens'));
    expect(detailsHtml(tooltipConfig())).not.toContain('data-pinned-latency');
  });
});

function overlayConfig(overrides: Partial<TooltipConfig> = {}): TooltipConfig {
  return {
    ...tooltipConfig(),
    overlayData: {
      label: 'feature-branch',
      hardwareConfig: mockHardwareConfig,
      data: [],
      runUrl: 'https://example.com',
    } as any,
    ...overrides,
  };
}

const noBranch = (runUrl?: string) =>
  buildPointDetails(
    overlayConfig({
      overlayData: { label: '', hardwareConfig: mockHardwareConfig, data: [], runUrl },
    }),
  ).unofficial;

// ===========================================================================
// buildPointDetails for unofficial overlays
// ===========================================================================
describe('buildPointDetails for unofficial overlays', () => {
  it('builds the overlay hover card and details from the official builders plus the notice', () => {
    const official = generateHoverTooltipContent({ ...tooltipConfig(), color: 'red' });
    const overlay = generateHoverTooltipContent({ ...overlayConfig(), color: 'red' });
    const notice = /<div data-hover-notice[^>]*>(?<text>[^<]*)<\/div>/u.exec(overlay);
    expect(notice?.groups?.text).toBe('✕ feature-branch');
    expect(official).not.toContain('data-hover-notice');
    expect(overlay.replace(notice![0], '')).toBe(official);

    const {
      html: officialHtml,
      unofficial: officialNotice,
      ...officialFields
    } = buildPointDetails(tooltipConfig());
    const { html: overlayHtml, unofficial, ...overlayFields } = buildPointDetails(overlayConfig());
    expect(officialNotice).toBeUndefined();
    expect(unofficial).toBe('✕ feature-branch');
    expect(overlayFields).toEqual(officialFields);
    expect(overlayHtml).toBe(officialHtml);
    expect(overlayHtml).not.toContain('Branch');
  });

  it('falls back to the run id, then the unofficial label, without a branch', () => {
    expect(noBranch('https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123')).toBe(
      '✕ #123',
    );
    expect(noBranch()).toBe('✕ Unofficial run');
  });

  it('shows the branch notice', () => {
    const html = detailsText(overlayConfig());
    expect(html).toContain('✕ feature-branch');
  });

  it('includes branch label from overlayData', () => {
    const html = detailsText(overlayConfig());
    expect(html).toContain('feature-branch');
  });

  it('uses overlayData.hardwareConfig for display label', () => {
    const html = detailsText(overlayConfig({ data: pt({ hwKey: 'b200' }) }));
    expect(html).toContain('B200');
  });

  it('includes concurrency info', () => {
    const html = detailsText(overlayConfig());
    expect(html).toContain('conc 64');
  });

  it('shows cache metadata for unofficial agentic overlays', () => {
    const html = detailsText(
      overlayConfig({
        data: pt({
          benchmark_type: 'agentic_traces',
          kv_offloading: 'dram',
          kv_offload_backend: 'hicache',
          kv_p2p_transfer: 'nixl',
          router_name: 'sglang-router',
          router_version: '0.3.2',
          server_cpu_cache_hit_rate: 0.42,
        }),
      }),
    );
    expect(html).toContain('Offload Type: DRAM');
    expect(html).toContain('KV Offload Engine: HiCache');
    expect(html).toContain('KV Transfer Engine: NIXL');
    expect(html).toContain('Router: SGLang Router 0.3.2');
    expect(html).toContain('CPU Cache Hit Rate: 42.0%');
  });

  it('shows DCP and PCP for unofficial-run points', () => {
    const html = detailsText(
      overlayConfig({
        data: pt({ ep: 1, dp_attention: false, decode_dcp_size: 8, prefill_pcp_size: 4 }),
      }),
    );

    expect(html).toContain('TP8/DCP8/PCP4');
  });

  it('shows point-level speculative decoding for mixed agentic overlays', () => {
    const mtp = detailsText(
      overlayConfig({
        data: pt({ benchmark_type: 'agentic_traces', spec_decoding: 'mtp' }),
      }),
    );
    const standardZh = detailsText(
      overlayConfig({
        data: pt({ benchmark_type: 'agentic_traces', spec_decoding: 'none' }),
        locale: 'zh',
      }),
    );

    expect(mtp).toContain('Speculative Decoding: MTP');
    expect(standardZh).toContain('投机解码： 关闭');
  });

  it('labels Kimi-K3 speculative decoding "DSpark" rather than the generic MTP', () => {
    const html = detailsText(
      overlayConfig({
        data: pt({
          benchmark_type: 'agentic_traces',
          model: 'Kimi-K3',
          spec_decoding: 'mtp',
        }),
      }),
    );

    expect(html).toContain('Speculative Decoding: DSpark');
    expect(html).not.toContain('Speculative Decoding: MTP');
  });

  it('shows the golden AL under speculative decoding only when it is recorded', () => {
    const base = {
      benchmark_type: 'agentic_traces',
      model: 'Kimi-K3.1-Pro',
      spec_decoding: 'mtp',
      spec_algorithm: 'dspark',
      spec_draft_model: 'Inferact/Kimi-K3.1-Pro-DSpark',
    } as const;
    const recorded = detailsText(
      overlayConfig({ data: pt({ ...base, spec_acceptance_length: 3.671 }) }),
    );
    const recordedZh = detailsText(
      overlayConfig({ data: pt({ ...base, spec_acceptance_length: 3.957 }), locale: 'zh' }),
    );
    const missing = detailsText(overlayConfig({ data: pt(base) }));
    const off = detailsText(
      overlayConfig({
        data: pt({
          benchmark_type: 'agentic_traces',
          spec_decoding: 'none',
          spec_acceptance_length: 3.5,
        }),
      }),
    );

    expect(recorded).toContain('Golden AL: 3.671');
    expect(recordedZh).toContain('黄金 AL： 3.957');
    expect(missing).not.toContain('Golden AL');
    expect(off).not.toContain('Golden AL');
  });

  it('hides stale CPU cache hits for unofficial overlays without offload', () => {
    const html = detailsText(
      overlayConfig({
        data: pt({
          benchmark_type: 'agentic_traces',
          kv_offloading: 'none',
          offload_mode: 'off',
          server_cpu_cache_hit_rate: 0.42,
        }),
      }),
    );

    expect(html).not.toContain('Offload Type');
    expect(html).not.toContain('CPU Cache Hit Rate');
  });
});

// ===========================================================================
// buildPointDetails for comparison dates
// ===========================================================================
describe('buildPointDetails for comparison dates', () => {
  it('dates points by comparison date and notes the data date', () => {
    const html = comparisonDetailsText(
      tooltipConfig({ data: pt({ date: '2025-06-15', actualDate: '2025-06-10' }) }),
    );
    expect(html).toContain('2025-06-15 (data from 2025-06-10)');
  });

  it('includes date and axis values', () => {
    const html = comparisonDetailsText(tooltipConfig());
    expect(html).toContain('2025-06-15');
    expect(html).toContain('E2E Latency (ms)');
    expect(html).toContain('Throughput per Chip');
  });

  it('shows input/output throughput when metric is y_tpPerGpu', () => {
    const html = comparisonDetailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_tpPerGpu',
        data: pt({
          inputTputPerGpu: { y: 200, roof: false },
          outputTputPerGpu: { y: 500, roof: false },
        }),
      }),
    );
    expect(html).toContain('Input Token Throughput per Chip');
    expect(html).toContain('Output Token Throughput per Chip');
  });

  it('omits throughput fields when metric is not y_tpPerGpu', () => {
    const html = comparisonDetailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_costh',
        data: pt({
          inputTputPerGpu: { y: 200, roof: false },
          outputTputPerGpu: { y: 500, roof: false },
        }),
      }),
    );
    expect(html).not.toContain('Input Token Throughput per Chip');
    expect(html).not.toContain('Output Token Throughput per Chip');
  });

  it('includes precision in uppercase', () => {
    const html = comparisonDetailsText(tooltipConfig({ data: pt({ precision: 'bf16' }) }));
    expect(html).toContain('BF16');
  });

  it('shows DCP and PCP in comparison point tooltips', () => {
    const html = comparisonDetailsText(
      tooltipConfig({
        data: pt({ ep: 1, dp_attention: false, decode_dcp_size: 8, prefill_pcp_size: 4 }),
      }),
    );

    expect(html).toContain('TP8/DCP8/PCP4');
  });

  it('keeps the complete image and SHA', () => {
    const html = comparisonDetailsText(
      tooltipConfig({ data: pt({ image: 'vllm-v0.6.0 abc123' }) }),
    );
    expect(html).toContain('vllm-v0.6.0 abc123');
  });

  it('shows View charts only for points with stored trace data', () => {
    const html = comparisonDetailsText(
      tooltipConfig({
        data: pt({ id: 1, benchmark_type: 'agentic_traces' }),
        hasTrace: true,
      }),
    );
    expect(html).toContain('data-action="view-charts"');
    expect(html).toContain('href="/infx/inference/agentic/1"');
    expect(
      comparisonDetailsText(
        tooltipConfig({
          data: pt({ id: 1, benchmark_type: 'agentic_traces' }),
          hasTrace: false,
        }),
      ),
    ).not.toContain('data-action="view-charts"');
  });
});

describe('measured-power withheld tooltip line', () => {
  const reasons = ['sampling_gap_exceeded', 'expected_gpu_count_mismatch'];

  it('renders the withheld line in Chinese on /zh surfaces', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({ power_valid: 0, power_invalid_reasons: reasons }),
        locale: 'zh',
      }),
    );
    expect(html).toContain('实测功耗未采信');
    expect(html).toContain('sampling gap exceeded');
  });

  it('filters malformed codes before HTML interpolation (defense in depth)', () => {
    const html = detailsText(
      tooltipConfig({
        data: pt({
          power_valid: 0,
          power_invalid_reasons: ['<img src=x>', 'sampling_gap_exceeded', 'UPPER'],
        }),
      }),
    );
    expect(html).not.toContain('<img src=x>');
    expect(html).not.toContain('UPPER');
    expect(html).toContain('sampling gap exceeded');
  });

  it('omits the line entirely when every code is malformed', () => {
    const html = detailsText(
      tooltipConfig({ data: pt({ power_valid: 0, power_invalid_reasons: ['<img src=x>'] }) }),
    );
    expect(html).not.toContain('Measured power withheld');
  });

  it.each([['absent reasons', pt({ power_valid: 0 })]])('omits the line for %s', (_name, data) => {
    const html = detailsText(tooltipConfig({ data }));
    expect(html).not.toContain('Measured power withheld');
  });

  it('gives unofficial overlay tooltips the same line', () => {
    const html = detailsText({
      ...tooltipConfig({ data: pt({ power_valid: 0, power_invalid_reasons: reasons }) }),
      overlayData: {
        label: 'feature-branch',
        hardwareConfig: mockHardwareConfig,
        data: [],
        runUrl: 'https://example.com',
      } as any,
    } as TooltipConfig);
    expect(html).toContain('Measured power withheld');
    expect(html).toContain('sampling gap exceeded');
  });

  it('gives GPU comparison tooltips the same line', () => {
    const html = comparisonDetailsText(
      tooltipConfig({ data: pt({ power_valid: 0, power_invalid_reasons: reasons }) }),
    );
    expect(html).toContain('Measured power withheld');
    expect(html).toContain('sampling gap exceeded');
  });
});

describe('worker power drilldown', () => {
  const workers = [
    { role: 'frontend', worker_idx: 0, hosts: ['fe0'], num_gpus: 0, avg_power_w: 120 },
    {
      role: 'prefill',
      worker_idx: 0,
      hosts: ['pn0'],
      num_gpus: 8,
      avg_power_w: 612.3,
      avg_temp_c: 68.4,
      peak_temp_c: 79.2,
      avg_util_pct: 88.5,
      avg_mem_used_mb: 71234.5,
    },
    { role: 'decode', worker_idx: 0, hosts: ['dn0'], num_gpus: 8, avg_power_w: 701.5 },
  ];

  const overlayData = {
    label: 'feature-branch',
    hardwareConfig: mockHardwareConfig,
    data: [],
    runUrl: 'https://example.com',
  } as any;

  it('renders the worker table in official, overlay and comparison details', () => {
    const config = tooltipConfig({ data: pt({ workers }) });
    const outputs = [
      detailsHtml(config),
      detailsHtml({ ...config, overlayData }),
      detailsHtml({ ...config, comparisonDate: true }),
    ];
    for (const html of outputs) {
      expect(html).toContain('data-testid="tooltip-worker-power"');
      expect(html).toContain('Measured worker power');
    }
    expect(workerCells(config)).toEqual([
      ['Worker', 'Chips', 'W/GPU', '°C avg/peak', 'Util', 'GiB', 'Host'],
      ['frontend 0', '0', '—', '—', '—', '—', 'fe0'],
      ['prefill 0', '8', '612', '68.4/79.2', '88.5%', '69.565', 'pn0'],
      ['decode 0', '8', '702', '—', '—', '—', 'dn0'],
    ]);
  });

  it('adds telemetry columns only when some worker carries them', () => {
    const plain = workers.map(({ role, worker_idx, hosts, num_gpus, avg_power_w }) => ({
      role,
      worker_idx,
      hosts,
      num_gpus,
      avg_power_w,
    }));
    expect(workerCells(tooltipConfig({ data: pt({ workers: plain }) }))[0]).toEqual([
      'Worker',
      'Chips',
      'W/GPU',
      'Host',
    ]);
  });

  it('leaves the worker table out of the hover card', () => {
    const html = generateHoverTooltipContent({
      ...tooltipConfig({ data: pt({ workers }) }),
      color: 'red',
    });
    expect(html).not.toContain('tooltip-worker-power');
  });

  it('lists every worker without a cap', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      role: 'decode',
      worker_idx: i,
      num_gpus: 8,
      avg_power_w: 700 + i,
    }));
    const rows = workerCells(tooltipConfig({ data: pt({ workers: many }) })).slice(1);
    expect(rows.map((cells) => cells[0])).toEqual(many.map((w) => `decode ${w.worker_idx}`));
    expect(detailsHtml(tooltipConfig({ data: pt({ workers: many }) }))).not.toContain(
      'more workers',
    );
  });

  it('renders the ZH strings under the zh locale', () => {
    const html = detailsText(tooltipConfig({ data: pt({ workers }), locale: 'zh' }));
    expect(html).toContain('各 Worker 实测功耗');
    expect(html).toContain('Worker 芯片 W/GPU °C 平均/峰值 利用率 GiB 主机');
    const many = Array.from({ length: 9 }, (_, i) => ({
      role: 'decode',
      worker_idx: i,
      num_gpus: 8,
      avg_power_w: 700,
    }));
    const all = detailsText(tooltipConfig({ data: pt({ workers: many }), locale: 'zh' }));
    expect(all).toContain('decode 8');
    expect(all).not.toContain('另有');
  });

  it('HTML-escapes role and hosts strings from the JSONB boundary', () => {
    const hostile = [
      {
        role: '<img src=x onerror=alert(1)>',
        worker_idx: 0,
        hosts: ['<script>evil</script>'],
        num_gpus: 8,
        avg_power_w: 700,
      },
    ];
    const html = detailsText(tooltipConfig({ data: pt({ workers: hostile }) }));
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;script&gt;evil&lt;/script&gt;');
  });
});

describe('power tier tooltip line', () => {
  it('states the certified tier on a measured axis', () => {
    const html = detailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_measuredAvgPower',
        data: pt({ power_tier: 'certified' }),
      }),
    );
    expect(html).toContain('Power Validated');
  });

  it('omits the tier line when the point carries no tier', () => {
    const html = detailsHtml(
      tooltipConfig({ selectedYAxisMetric: 'y_measuredAvgPower', data: pt() }),
    );
    expect(html).not.toContain('tooltip-power-tier');
  });

  it('renders the ZH strings under the zh locale', () => {
    const legacy = detailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_measuredJPerOutputToken',
        data: pt({ power_tier: 'legacy' }),
        locale: 'zh',
      }),
    );
    const certified = detailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_measuredJPerOutputToken',
        data: pt({ power_tier: 'certified' }),
        locale: 'zh',
      }),
    );
    expect(legacy).toContain('功耗 历史测量，未验证');
    expect(certified).toContain('功耗 已验证');
  });

  it('reaches overlay and GPU-graph tooltips on every axis', () => {
    const overlay = detailsText({
      ...tooltipConfig({
        selectedYAxisMetric: 'y_measuredAvgPower',
        data: pt({ power_tier: 'legacy' }),
      }),
      overlayData: {
        label: 'feature-branch',
        hardwareConfig: mockHardwareConfig,
        data: [],
        runUrl: 'https://example.com',
      } as any,
    });
    const gpuGraph = comparisonDetailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_measuredAvgPower',
        data: pt({ power_tier: 'legacy' }),
      }),
    );
    const gpuGraphOffAxis = comparisonDetailsText(
      tooltipConfig({
        selectedYAxisMetric: 'y_costh',
        data: pt({ power_tier: 'legacy' }),
      }),
    );

    expect(overlay).toContain('Power Historical, not validated');
    expect(gpuGraph).toContain('Power Historical, not validated');
    expect(gpuGraphOffAxis).toContain('Power Historical, not validated');
  });
});

it.each(['en', 'zh'] as const)('keeps only the existing TPU log/chart actions in %s', (locale) => {
  const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX-Private-TPU/actions/runs/1';
  for (const available of [true, false]) {
    const html = detailsText(
      tooltipConfig({
        locale,
        runUrl,
        hasTrace: available,
        hasLog: available,
        data: pt({ id: 123, hwKey: 'tpuv7_vllm', benchmark_type: 'agentic_traces' }),
      }),
    );
    expect(html).not.toContain(runUrl);
    expect(html.match(/data-action="view-logs"/g) ?? []).toHaveLength(available ? 1 : 0);
    expect(html.match(/data-action="view-charts"/g) ?? []).toHaveLength(available ? 1 : 0);
    expect(html.match(/View [Ll]ogs|查看日志/g) ?? []).toHaveLength(available ? 1 : 0);
  }
});

const host = (role: string, worker_idx: number, name: string, avg_power_w: number) => ({
  role,
  worker_idx,
  hosts: [name],
  num_gpus: 4,
  avg_power_w,
});
const energyCells = (config: TooltipConfig) =>
  tableCells(config, '[data-testid="tooltip-energy"]').map(([label, value]) => [
    label!.replaceAll(/\s+/gu, ' ').trim(),
    value,
  ]);

const disagg = (overrides: Partial<InferenceData> = {}) =>
  pt({
    disagg: true,
    power_valid: 1,
    power_metric_schema_version: 2,
    num_prefill_gpu: 8,
    num_decode_gpu: 16,
    avg_power_w: 619.114,
    p75_power_w: 649.011,
    p90_power_w: 705.389,
    prefill_avg_power_w: 438.312,
    decode_avg_power_w: 709.515,
    joules_per_output_token: 3.542095,
    joules_per_total_token: 0.027433,
    joules_per_input_token: 0.027648,
    joules_per_successful_query: 3673.810661,
    prefill_joules_per_input_token: 0.006525,
    decode_joules_per_output_token: 2.7062,
    active_token_energy: {
      joulesPerToken: 0.7331,
      joulesPerTotalToken: 0.027433,
      cachedShare: 0.97007,
      cachedShareSource: 'assumed',
    },
    workers: [
      host('decode', 0, 'cn09', 701.782),
      host('decode', 0, 'cn10', 714.96),
      host('decode', 1, 'cn11', 712.134),
      host('decode', 1, 'cn12', 709.185),
      host('prefill', 0, 'cn02', 440.343),
      host('prefill', 0, 'cn06', 436.281),
    ],
    ...overrides,
  });

describe('pinned power tables on a disaggregated AgentX point', () => {
  it('gives every energy figure three significant digits and marks an assumed share as a bound', () => {
    const rows = energyCells(tooltipConfig({ data: disagg() }));
    expect(rows.map(([, value]) => value)).toEqual([
      'J',
      '3.54',
      '0.0274',
      '≤ 0.733',
      '0.0276',
      '3,674',
      '0.00653',
      '2.71',
    ]);
    expect(rows[3]![0]).toContain('Why an upper bound');
    const measured = disagg({
      active_token_energy: {
        joulesPerToken: 0.7331,
        joulesPerTotalToken: 0.027433,
        cachedShare: 0.9,
        cachedShareSource: 'measured',
      },
    });
    const [, value] = energyCells(tooltipConfig({ data: measured }))[3]!;
    expect(value).toBe('0.733');
    expect(detailsText(tooltipConfig({ data: measured }))).not.toContain('Why an upper bound');
    const hover = generateHoverTooltipContent({
      ...tooltipConfig({ data: disagg(), selectedYAxisMetric: 'y_measuredJPerActiveToken' }),
      color: 'red',
    });
    expect(hover).toContain('97.0% of prompt cached (assumed) · upper bound');
  });

  it('keeps P75 and P90 to chip power and splits GPU energy by role', () => {
    const config = tooltipConfig({ data: disagg() });
    expect(tableCells(config, '[data-testid="tooltip-chip-power"]')).toEqual([
      ['Measured power', 'Avg', 'P75', 'P90'],
      ['Chip power W/GPU', '619', '649', '705'],
    ]);
    expect(tableCells(config, '[data-testid="tooltip-role-power"]')).toEqual([
      ['By role', 'Chips', 'W/GPU', 'Energy'],
      ['Prefill', '8', '438', '23.6%'],
      ['Decode', '16', '710', '76.4%'],
    ]);
  });

  it('folds a worker that spans hosts into one row and lists its hosts under Per host', () => {
    const config = tooltipConfig({ data: disagg() });
    expect(workerCells(config)).toEqual([
      ['Worker', 'Chips', 'W/GPU', 'Host'],
      ['decode 0', '8', '708', '2 hosts'],
      ['decode 1', '8', '711', '2 hosts'],
      ['prefill 0', '8', '438', '2 hosts'],
    ]);
    const perHost = tableCells(config, '[data-testid="tooltip-worker-hosts"] table');
    expect(perHost[0]).toEqual(['Worker', 'Chips', 'W/GPU', 'Host']);
    expect(perHost.slice(1).map((cells) => cells.join(' '))).toEqual([
      'decode 0 4 702 cn09',
      'decode 0 4 715 cn10',
      'decode 1 4 712 cn11',
      'decode 1 4 709 cn12',
      'prefill 0 4 440 cn02',
      'prefill 0 4 436 cn06',
    ]);
    expect(detailsText(tooltipConfig({ data: disagg(), locale: 'zh' }))).toContain('2 台主机');
  });

  it('keeps one host per worker as a plain table with no Per host list', () => {
    const config = tooltipConfig({
      data: disagg({ workers: [host('prefill', 0, 'cn02', 440), host('decode', 0, 'cn09', 700)] }),
    });
    expect(workerCells(config).slice(1)).toEqual([
      ['prefill 0', '4', '440', 'cn02'],
      ['decode 0', '4', '700', 'cn09'],
    ]);
    expect(detailsHtml(config)).not.toContain('tooltip-worker-hosts');
  });
});
