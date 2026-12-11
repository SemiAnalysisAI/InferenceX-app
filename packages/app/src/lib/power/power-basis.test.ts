import { describe, expect, it } from 'bun:test';

import type { BenchmarkRow } from '@/lib/api/api';
import { rowToAggDataEntry, transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import { DEFAULT_CHIP_BASIS, withChipBasis } from '@/lib/benchmarks/chip-basis';
import { buildDerivedChartFields, getHardwareKey } from '@/lib/charts/chart-utils';
import {
  gpusPerMegawatt,
  modeledFacilityWattsPerGpu,
  modeledItWattsPerGpu,
  POWER_BASIS_FIELDS,
  powerBasisLabel,
  powerBasisNormalization,
  writePowerBasisChartFields,
  type PowerBasisChartFields,
} from '@/lib/power/power-basis';
import { modelSystemPower } from '@/lib/power/modeled-system-power';
import { SYSTEM_POWER_CATEGORIES } from '@/lib/power/system-power-categories';
import { Scenario } from '@/lib/catalog/data-mappings';
import { buildInferenceSeries } from '@/lib/views-api/series';
import { rowToLightweightPoint } from '@/components/inference/hooks/interpolated-trend-core';
import { processOverlayChartDataWithClipping } from '@/components/inference/utils';

function row(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: 441192,
    model: 'qwen3.5',
    hardware: 'b200',
    framework: 'sglang',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    isl: 8192,
    osl: 1024,
    conc: 1,
    offload_mode: 'off',
    image: 'lmsysorg/sglang:v0.5.19-cu130',
    date: '2026-09-08',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/34175132645/attempts/1',
    active_token_weight_source: 'per_request',
    metrics: {
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 349.859,
      avg_total_gpu_power_w: 2798.868,
      total_gpu_energy_j: 120361.299,
      joules_per_output_token: 12.937902,
      joules_per_total_token: 12.937902 / 9,
      joules_per_successful_query: 12000,
      active_token_joules_per_query_p50: 6000,
      active_token_joules_per_query_p90: 21600,
      active_token_request_count: 40,
      tput_per_gpu: 270,
      output_tput_per_gpu: 30,
      pp: 1,
      pcp_size: 1,
      median_intvty: 100,
    },
    ...overrides,
  };
}

const overlayTransform = () =>
  transformBenchmarkRows(
    [row()],
    'median',
    'external',
    'total',
    DEFAULT_CHIP_BASIS,
    modelSystemPower,
  );

function derive(source: BenchmarkRow) {
  const entry = rowToAggDataEntry(source, { modelSystemPower });
  const hwKey = getHardwareKey(entry);
  return { entry, hwKey, fields: buildDerivedChartFields(entry, hwKey) };
}

describe('power boundaries through the derived-field builder', () => {
  it('leaves every TDP-based metric off a chip whose registry TDP is unverified', () => {
    const { fields } = derive(row({ hardware: 'trn3', framework: 'vllm' }));
    expect(fields.gpuProvisionedJPerOutputToken).toBeUndefined();
    expect(fields.gpuProvisionedJPerTotalToken).toBeUndefined();
    expect(fields.measuredPowerPercentTdp).toBeUndefined();
    // The all-in boundary rests on the published 1.2 kW per chip, not on TDP.
    expect(fields.utilityProvisionedJPerOutputToken?.y).toBeCloseTo(1200 / 30, 9);
    expect(fields.measuredAvgPower?.y).toBe(349.859);
  });

  it.each([
    ['b200', 8, 2, 1, 16, 759.752, 12156.029],
    ['h200', 16, 1, 2, 32, 167.357, 5355.413],
  ] as const)(
    'retains AgentX %s multinode estimates across chart and public view',
    (hardware, tp, pp, replicas, gpus, watts, totalWatts) => {
      const source = row({
        hardware,
        model: 'kimik3',
        precision: 'fp4',
        framework: hardware === 'b200' ? 'dynamo-vllm' : 'vllm',
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        is_multinode: true,
        prefill_tp: tp,
        decode_tp: tp,
        prefill_ep: hardware === 'h200' ? 32 : 1,
        decode_ep: hardware === 'h200' ? 32 : 1,
        prefill_dp_attention: hardware === 'h200',
        decode_dp_attention: hardware === 'h200',
        prefill_num_workers: replicas,
        decode_num_workers: replicas,
        num_prefill_gpu: gpus,
        num_decode_gpu: gpus,
        metrics: {
          ...row().metrics,
          avg_power_w: watts,
          avg_total_gpu_power_w: totalWatts,
          prefill_pp: pp,
          decode_pp: pp,
          p90_itl: 0.05,
        },
      });
      const { entry, fields } = derive(source);
      expect(entry.modeledSystemPower).toMatchObject({ status: 'supported', gpuCount: gpus });
      expect(fields.utilityModeledWatts?.y).toBeGreaterThan(watts);
      expect(fields.utilityModeledJPerOutputToken?.y).toBeGreaterThan(
        source.metrics.joules_per_output_token,
      );
      const historical = rowToLightweightPoint({ ...source, date: '2026-08-01' }, [
        'utilityModeledWatts',
        'utilityModeledJPerOutputToken',
      ]);
      expect(historical?.utilityModeledWatts).toEqual(fields.utilityModeledWatts);
      expect(historical?.utilityModeledJPerOutputToken).toEqual(
        fields.utilityModeledJPerOutputToken,
      );
      const { chartData } = transformBenchmarkRows(
        [source],
        'p90',
        'external',
        'total',
        DEFAULT_CHIP_BASIS,
        modelSystemPower,
      );
      expect(chartData[0][0].utilityModeledWatts).toEqual(fields.utilityModeledWatts);
      const result = buildInferenceSeries([source], {
        sequence: Scenario.AgenticTraces,
        percentile: 'p90',
        precisions: ['fp4'],
        metricConfigKey: 'y_utilityModeledWatts',
        xmode: 'interactivity',
        xmetric: 'p90_ttft',
        gpus: [],
        quickFilters: { vendors: [], frameworks: [], deployment: [], spec: [], power: [] },
        optimal: false,
        best: false,
      });
      expect(result.count).toBe(1);
      expect(result.series[0].points[0].y).toBe(fields.utilityModeledWatts?.y);
    },
  );

  it('derives the IT (no PUE) boundary as the facility figure minus the PUE overhead', () => {
    const { entry, fields } = derive(row());
    expect(entry.modeledSystemPower?.status).toBe('supported');
    if (entry.modeledSystemPower?.status !== 'supported') return;
    const model = entry.modeledSystemPower;
    const itWatts = fields.itModeledWatts?.y;
    const facility = fields.utilityModeledWatts?.y;
    expect(itWatts).toBeGreaterThan(row().metrics.avg_power_w);
    expect(itWatts).toBeLessThan(facility!);
    // IT = deployment IT watts over the measured GPU count = the stacked parts minus facility.
    expect(itWatts).toBeCloseTo(model.deploymentItWatts / model.gpuCount, 9);
    const parts = model.deploymentBreakdownWatts;
    const stackedIt =
      SYSTEM_POWER_CATEGORIES.filter((key) => key !== 'facility').reduce(
        (sum, key) => sum + parts[key],
        0,
      ) / model.gpuCount;
    expect(itWatts).toBeCloseTo(stackedIt, 6);
    expect(facility).toBeCloseTo(itWatts! + parts.facility / model.gpuCount, 6);
    // Both modeled energies scale measured J/token by their watt ratio.
    expect(fields.itModeledJPerOutputToken?.y).toBeCloseTo(
      (row().metrics.joules_per_output_token * itWatts!) / row().metrics.avg_power_w,
      9,
    );
    expect(fields.itModeledJPerOutputToken?.y).toBeLessThan(
      fields.utilityModeledJPerOutputToken!.y,
    );
    expect(fields.itModeledJPerTotalToken?.y).toBeCloseTo(
      (row().metrics.joules_per_total_token * itWatts!) / row().metrics.avg_power_w,
      9,
    );
    // Per-query Wh: the stored mean, median and P90 scale by the same IT and facility ratios.
    const gpuWatts = row().metrics.avg_power_w;
    for (const [field, joules] of [
      ['itModeledWhPerSuccessfulQuery', 12000],
      ['itModeledMedianWhPerSuccessfulQuery', 6000],
      ['itModeledP90WhPerSuccessfulQuery', 21600],
    ] as const)
      expect(fields[field]?.y, field).toBeCloseTo((joules * itWatts!) / gpuWatts / 3600, 9);
    expect(fields.utilityModeledP90WhPerSuccessfulQuery?.y).toBeCloseTo(
      (21600 * facility!) / gpuWatts / 3600,
      9,
    );
    expect(fields.measuredMedianWhPerSuccessfulQuery?.y).toBe(6000 / 3600);
    expect(fields.measuredP90JPerSuccessfulQuery?.y).toBe(21600);
    expect(POWER_BASIS_FIELDS['it-modeled']).toEqual({
      watts: 'itModeledWatts',
      joulesPerOutputToken: 'itModeledJPerOutputToken',
      joulesPerTotalToken: 'itModeledJPerTotalToken',
      whPerQuery: 'itModeledWhPerSuccessfulQuery',
      medianWhPerQuery: 'itModeledMedianWhPerSuccessfulQuery',
      p90WhPerQuery: 'itModeledP90WhPerSuccessfulQuery',
    });
  });

  it.each(['single_turn', 'agentic_traces'] as const)(
    'keeps %s GPU boundaries when an NVL72 row is not whole compute trays',
    (benchmark_type) => {
      const { entry, fields } = derive(row({ hardware: 'gb200', benchmark_type }));
      expect(entry.modeledSystemPower).toMatchObject({ status: 'unsupported', reason: 'topology' });
      expect(fields.measuredAvgPower).toBeDefined();
      expect(fields.gpuProvisionedJPerOutputToken).toBeDefined();
      expect(fields.utilityProvisionedJPerOutputToken).toBeDefined();
      expect(fields.utilityModeledWatts).toBeUndefined();
      expect(fields.utilityModeledJPerOutputToken).toBeUndefined();
      expect(fields.itModeledWatts).toBeUndefined();
      expect(fields.itModeledJPerOutputToken).toBeUndefined();
    },
  );

  it.each(['single_turn', 'agentic_traces'] as const)(
    'derives %s All in Measured for an NVL72 tray with GPU-only telemetry',
    (benchmark_type) => {
      const tray = row({
        hardware: 'gb200',
        benchmark_type,
        prefill_tp: 4,
        decode_tp: 4,
        num_prefill_gpu: 4,
        num_decode_gpu: 4,
        metrics: { ...row().metrics, avg_total_gpu_power_w: 1399.436 },
      });
      const { entry, fields } = derive(tray);
      expect(entry.modeledSystemPower).toMatchObject({
        status: 'supported',
        unit: 'nvl72-tray',
        cpuBasis: 'modeled',
      });
      expect(fields.utilityModeledWatts?.y).toBeGreaterThan(tray.metrics.avg_power_w);
      expect(fields.utilityModeledJPerOutputToken?.y).toBeGreaterThan(
        tray.metrics.joules_per_output_token,
      );
    },
  );

  it.each(['power_valid', 'avg_power_w', 'avg_total_gpu_power_w'])(
    'omits AgentX All in Measured when GPU telemetry lacks %s',
    (missingMetric) => {
      const metrics = { ...row().metrics };
      delete metrics[missingMetric];
      const { entry, fields } = derive(row({ benchmark_type: 'agentic_traces', metrics }));
      expect(entry.modeledSystemPower?.status).toBe('unsupported');
      expect(fields.utilityModeledWatts).toBeUndefined();
      expect(fields.utilityModeledJPerOutputToken).toBeUndefined();
    },
  );

  it('serves the same fields to ?unofficialrun= overlays through transformBenchmarkRows', () => {
    const { chartData } = overlayTransform();
    const point = chartData[0][0];
    const official = derive(row()).fields;
    for (const fields of Object.values(POWER_BASIS_FIELDS)) {
      for (const field of Object.values(fields)) {
        expect(point[field], field).toEqual(official[field]);
        expect(point[field]?.roof, field).toBe(false);
      }
    }
  });
});

function disaggRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return row({
    disagg: true,
    is_multinode: true,
    prefill_num_workers: 1,
    decode_num_workers: 1,
    workers: [
      { role: 'prefill', worker_idx: 0, num_gpus: 8, hosts: ['prefill-node'], avg_power_w: 300 },
      { role: 'decode', worker_idx: 0, num_gpus: 8, hosts: ['decode-node'], avg_power_w: 700 },
    ],
    metrics: {
      ...row().metrics,
      avg_power_w: 500,
      avg_total_gpu_power_w: 8000,
      prefill_avg_power_w: 300,
      decode_avg_power_w: 700,
      joules_per_output_token: 9,
      joules_per_total_token: 1,
      tput_per_gpu: 270,
      output_tput_per_gpu: 60,
    },
    ...overrides,
  });
}

describe('J per total token at every power boundary', () => {
  it.each([
    ['aggregate', row()],
    ['disaggregated single_turn', disaggRow()],
  ] as const)('keeps the measured token mix on every %s boundary', (_, source) => {
    const { fields } = derive(source);
    const tokenMix = source.metrics.joules_per_output_token / source.metrics.joules_per_total_token;
    for (const [perOutput, perTotal] of [
      ['measuredJPerOutputToken', 'measuredJPerTotalToken'],
      ['gpuProvisionedJPerOutputToken', 'gpuProvisionedJPerTotalToken'],
      ['utilityProvisionedJPerOutputToken', 'utilityProvisionedJPerTotalToken'],
      ['utilityModeledJPerOutputToken', 'utilityModeledJPerTotalToken'],
    ] as const) {
      expect(fields[perTotal]?.y, perTotal).toBeGreaterThan(0);
      expect(fields[perOutput]!.y / fields[perTotal]!.y, perTotal).toBeCloseTo(tokenMix, 9);
    }
    expect(fields.utilityProvisionedJPerTotalToken?.y).toBeCloseTo(fields.jTotal!.y, 9);
  });

  it('normalizes agentic disaggregated rows like fixed-sequence ones now both store per-pool rates', () => {
    const agentic = derive(disaggRow({ benchmark_type: 'agentic_traces' })).fields;
    const fixed = derive(disaggRow()).fields;
    for (const key of [
      'gpuProvisionedJPerOutputToken',
      'gpuProvisionedJPerTotalToken',
      'utilityProvisionedJPerTotalToken',
    ] as const) {
      expect(agentic[key]?.y, key).toBeGreaterThan(0);
      expect(agentic[key]?.y, key).toBeCloseTo(fixed[key]!.y, 9);
    }
  });

  it('keeps every provisioned power boundary independent of the chip basis', () => {
    const pool = derive(disaggRow()).fields;
    const total = derive(withChipBasis(disaggRow(), 'total')).fields;
    expect(total.jOutput?.y).toBeCloseTo((pool.jOutput!.y * 16) / 8, 9);
    for (const key of [
      'gpuProvisionedJPerOutputToken',
      'gpuProvisionedJPerTotalToken',
      'utilityProvisionedJPerOutputToken',
      'utilityProvisionedJPerTotalToken',
    ] as const) {
      expect(total[key]?.y, key).toBeGreaterThan(0);
      expect(total[key]?.y, key).toBeCloseTo(pool[key]!.y, 9);
    }
  });

  it.each(['power_valid', 'avg_power_w'])(
    'withholds All in Measured J per total token when GPU telemetry lacks %s',
    (missingMetric) => {
      const metrics = { ...row().metrics };
      delete metrics[missingMetric];
      const { fields } = derive(row({ metrics }));
      expect(fields.utilityModeledJPerOutputToken).toBeUndefined();
      expect(fields.utilityModeledJPerTotalToken).toBeUndefined();
    },
  );

  it('draws J per total token boundary siblings for ?unofficialrun= overlay points', () => {
    const { chartData } = overlayTransform();
    const official = derive(row()).fields;
    const { data } = processOverlayChartDataWithClipping(
      chartData[0],
      'interactivity',
      'y_measuredJPerTotalToken',
      null,
      { powerCompare: 'all' },
    );
    expect(data.map((point) => [point.powerVariant?.id ?? 'base', point.y])).toEqual([
      ['base', official.measuredJPerTotalToken?.y],
      ['gpu-provisioned', official.gpuProvisionedJPerTotalToken?.y],
      ['utility-provisioned', official.utilityProvisionedJPerTotalToken?.y],
      ['it-modeled', official.itModeledJPerTotalToken?.y],
      ['utility-modeled', official.utilityModeledJPerTotalToken?.y],
    ]);
  });
});

// Both pool fields hold the whole deployment (8) with no workers. The hidden
// split is 1 prefill + 7 decode chips; 7200 tok/s total at ISL:OSL 8192:1024.
const legacy = () =>
  row({
    disagg: true,
    is_multinode: false,
    prefill_num_workers: 0,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    isl: 8192,
    osl: 1024,
    metrics: {
      ...row().metrics,
      tput_per_gpu: 900,
      input_tput_per_gpu: 6400,
      output_tput_per_gpu: 800 / 7,
    },
  });

describe('powerBasisNormalization — legacy unsplit disaggregated rows', () => {
  it.each(['pool', 'total'] as const)(
    'allocates the deployment once and recovers its output on the %s basis',
    (basis) => {
      const entry = rowToAggDataEntry(withChipBasis(legacy(), basis));
      expect(entry.physicalChips).toBe(8);
      const { allocatedGpus, totalOutputTokPerSec } = powerBasisNormalization(entry);
      expect(allocatedGpus).toBe(8);
      expect(totalOutputTokPerSec).toBeCloseTo(800, 9);
    },
  );

  it('withholds the normalization when the pool share is undetermined', () => {
    const entry = rowToAggDataEntry(legacy());
    expect(
      powerBasisNormalization({
        ...entry,
        input_tput_per_gpu: 600,
        output_tput_per_gpu: 600,
        isl: null,
        osl: null,
      }),
    ).toEqual({
      allocatedGpus: null,
      totalOutputTokPerSec: null,
    });
  });
});

const supported = () => {
  const entry = rowToAggDataEntry(row(), { modelSystemPower });
  const model = entry.modeledSystemPower;
  if (model?.status !== 'supported') throw new Error('expected a supported power model');
  return { entry, model };
};

describe('writePowerBasisChartFields', () => {
  const specs = { tdp: 1000, power: 1.5 };

  it('writes the IT and facility modeled boundaries independently', () => {
    const { entry, model } = supported();
    const itOnly: PowerBasisChartFields = {};
    writePowerBasisChartFields(
      itOnly,
      { ...entry, modeledSystemPower: { ...model, deploymentFacilityWatts: 0 } },
      specs,
      undefined,
    );
    expect(itOnly.itModeledWatts?.y).toBeGreaterThan(0);
    expect(itOnly.itModeledJPerOutputToken?.y).toBeGreaterThan(0);
    expect(itOnly.utilityModeledWatts).toBeUndefined();

    const facilityOnly: PowerBasisChartFields = {};
    writePowerBasisChartFields(
      facilityOnly,
      { ...entry, modeledSystemPower: { ...model, deploymentItWatts: 0 } },
      specs,
      undefined,
    );
    expect(facilityOnly.utilityModeledWatts?.y).toBeGreaterThan(0);
    expect(facilityOnly.utilityModeledJPerTotalToken?.y).toBeGreaterThan(0);
    expect(facilityOnly.itModeledWatts).toBeUndefined();
  });

  it('leaves the utility boundaries off for hardware without a utility power figure', () => {
    const fields: PowerBasisChartFields = {};
    writePowerBasisChartFields(fields, supported().entry, { tdp: 1000 }, undefined);
    expect(fields.gpuProvisionedJPerOutputToken?.y).toBeGreaterThan(0);
    expect(fields.utilityProvisionedJPerOutputToken).toBeUndefined();
    expect(fields.utilityProvisionedJPerTotalToken).toBeUndefined();
  });

  it('writes only the requested boundaries', () => {
    const fields: PowerBasisChartFields = {};
    writePowerBasisChartFields(fields, supported().entry, specs, {
      utilityModeledJPerTotalToken: true,
    });
    expect(Object.keys(fields)).toEqual(['utilityModeledJPerTotalToken']);
  });
});

describe('power basis helpers', () => {
  it('counts the GPUs one megawatt of IT power supports', () => {
    expect(gpusPerMegawatt(1250)).toBe(800);
    for (const watts of [0, -5, Number.NaN, null, undefined]) {
      expect(gpusPerMegawatt(watts)).toBeNull();
    }
  });

  it('names a boundary in the registry or the PowerX Count vocabulary', () => {
    expect(powerBasisLabel('gpu-measured', 'en')).toBe('GPU Level Measured');
    expect(powerBasisLabel('gpu-measured', 'en', 'count')).toBe('GPU only');
    expect(powerBasisLabel('utility-modeled', 'zh', 'count')).toBe('数据中心（含 PUE）');
    expect(powerBasisLabel('gpu-provisioned', 'en', 'count')).toBe('GPU Level Provisioned (TDP)');
  });

  it('divides modeled deployment watts by a whole positive GPU count only', () => {
    const perGpu = [8, 2.5, 0, -8].map((gpuCount) => {
      const entry = {
        modeledSystemPower: {
          status: 'supported',
          gpuCount,
          deploymentItWatts: 4000,
          deploymentFacilityWatts: 5000,
        },
      } as unknown as Parameters<typeof modeledFacilityWattsPerGpu>[0];
      return [modeledItWattsPerGpu(entry), modeledFacilityWattsPerGpu(entry)];
    });
    expect(perGpu).toEqual([
      [500, 625],
      [null, null],
      [null, null],
      [null, null],
    ]);
  });
});
