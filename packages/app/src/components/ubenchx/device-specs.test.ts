import { expect, it } from 'bun:test';

import { deviceSpecs, runtimeLabel, TRAINIUM3_DEVICE } from './device-specs';
import { TRAINIUM3_CHIP_KEY, TRAINIUM3_CORE_KEY } from './trainium3-keys';
import { UBENCHX_GPU_KEYS, UBENCHX_RUNS } from './ubenchx-data';

const result = (gpu: string) => ({ gpu, metadata: UBENCHX_RUNS[gpu].metadata });

it('lists each device once in the device table: the two Trainium3 series share one row', () => {
  const rows = deviceSpecs(UBENCHX_GPU_KEYS.map(result));
  expect(rows.map((row) => row.device)).toEqual([
    'B300 SXM',
    'GB200 NVL72',
    'B200 SXM',
    'H200 SXM',
    'H100 SXM',
    'MI355X',
    'MI325X',
    'MI300X',
    'Huawei 950PR',
    'Trainium3',
  ]);
  expect(rows[4]).toEqual({
    device: 'H100 SXM',
    hardware: 'NVIDIA H100 80GB HBM3 (SXM)',
    driver: '580.159.03',
    runtime: 'Triton 3.1.0',
  });
  expect(rows[8].runtime).toBe('CANN 9.1.0 · torch_npu 2.10.0.post4');
  const chip = UBENCHX_RUNS[TRAINIUM3_CHIP_KEY].metadata;
  expect(rows[9]).toEqual({
    device: TRAINIUM3_DEVICE,
    hardware: chip.gpu,
    driver: chip.driver,
    runtime: 'NKI 0.7.0 · aws-neuronx-runtime-lib 2.35.30.0',
  });
});

it('gives the two Trainium3 series the same hardware, driver and runtime, so one row is true of both', () => {
  const chip = UBENCHX_RUNS[TRAINIUM3_CHIP_KEY].metadata;
  const core = UBENCHX_RUNS[TRAINIUM3_CORE_KEY].metadata;
  expect([core.gpu, core.driver, runtimeLabel(core)]).toEqual([
    chip.gpu,
    chip.driver,
    runtimeLabel(chip),
  ]);
});

it('names a lone Trainium3 series for the device, and splits the row when the stacks differ', () => {
  const chip = result(TRAINIUM3_CHIP_KEY);
  const core = result(TRAINIUM3_CORE_KEY);
  expect(deviceSpecs([core]).map((row) => row.device)).toEqual([TRAINIUM3_DEVICE]);
  const otherDriver = { ...core, metadata: { ...core.metadata, driver: 'aws-neuronx-dkms 0.0.0' } };
  expect(deviceSpecs([chip, otherDriver])).toEqual([
    {
      device: TRAINIUM3_CHIP_KEY,
      hardware: chip.metadata.gpu,
      driver: chip.metadata.driver,
      runtime: 'NKI 0.7.0 · aws-neuronx-runtime-lib 2.35.30.0',
    },
    {
      device: TRAINIUM3_CORE_KEY,
      hardware: core.metadata.gpu,
      driver: 'aws-neuronx-dkms 0.0.0',
      runtime: 'NKI 0.7.0 · aws-neuronx-runtime-lib 2.35.30.0',
    },
  ]);
});
