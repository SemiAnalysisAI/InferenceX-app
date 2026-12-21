import { describe, expect, it } from 'bun:test';

import {
  COLLECTIVEX_KNOWN_FOOTNOTES,
  COLLECTIVEX_KNOWN_LIBRARIES,
  COLLECTIVEX_KNOWN_SKUS,
  COLLECTIVEX_KNOWN_SUPPORT,
  collectiveXKnownFootnoteOrder,
  collectiveXKnownSkuOf,
  collectiveXKnownSupport,
  collectiveXKnownVersions,
  collectiveXShortLibraryVersion,
} from './known-support';

const MODES = ['normal', 'low-latency'] as const;

describe('COLLECTIVEX_KNOWN_SUPPORT', () => {
  it.each(['en', 'zh'] as const)(
    'attributes historical timings and bandwidth to their measured workload (%s)',
    (locale) => {
      for (const [key, figure] of [
        ['uccl-pollara-degraded', '6 GB/s'],
        ['uccl-h200-rdma-recv-ring', '25 GB/s'],
        ['h100-efa-deepep-decode-only', '2.2 ms'],
        ['h100-efa-nccl-ll-decode-only', '1.2 ms'],
        ['b300-efa-deepep-aws-fork', '0.86 ms'],
        ['h100-efa-uccl-ll', '3.4 ms'],
      ]) {
        const note = COLLECTIVEX_KNOWN_FOOTNOTES[key][locale];
        expect(note, key).toContain(figure);
        expect(note, key).toContain('DeepSeek V4 Pro');
      }
    },
  );

  it('uses canonical backend and phase names and explains the right degree in both locales', () => {
    const notes = COLLECTIVEX_KNOWN_FOOTNOTES;
    for (const locale of ['en', 'zh'] as const) {
      expect(notes['h100-efa-deepep-decode-only'][locale]).toContain('NCCL EP');
      expect(notes['uccl-pollara-degraded'][locale]).toContain('UCCL-EP');
      expect(notes['flashinfer-one-nvlink-domain'][locale]).toContain('FlashInfer EP');
      expect(notes['ll-ep8-not-enabled'][locale]).toContain('EP8');
      expect(notes['ll-ep16-not-enabled'][locale]).toContain('EP16');
      expect(notes['nccl-v02-gin'][locale]).toContain(locale === 'zh' ? '常规模式' : 'Normal mode');
      expect(notes['nccl-v02-ll'][locale]).toContain(locale === 'zh' ? '解码' : 'Decode');
      expect(notes['nccl-v02-ll'][locale]).toContain('FP8');
    }
    expect(notes['uccl-amd-ll-kernel'].zh).toContain('CU 数量');
    for (const text of Object.values(notes['uccl-amd-ll-kernel']))
      expect(text).toContain('kNumMaxTopK+1');
    expect(notes['uccl-not-brought-up'].zh).toContain('计算能力版本');
    expect(notes['uccl-h200-rdma-recv-ring'].zh).toContain('预填充阶段的分发操作');
    expect(notes['efa-no-ibgda'].zh).toContain('触发段错误');
  });

  it('covers the full SKU × library cross product in both modes', () => {
    for (const mode of MODES) {
      for (const sku of COLLECTIVEX_KNOWN_SKUS) {
        for (const library of COLLECTIVEX_KNOWN_LIBRARIES) {
          expect(COLLECTIVEX_KNOWN_SUPPORT[mode][sku][library]).toBeDefined();
        }
      }
    }
  });

  it('offers DeepEP V2.6 only for normal Kimi EP8 and EP16 on four pools', () => {
    const kimi = collectiveXKnownSupport('kimi-k3.1-pro')!;
    const deepseek = collectiveXKnownSupport('deepseek-v4-pro')!;
    expect(COLLECTIVEX_KNOWN_LIBRARIES).toContain('deepep-v26');
    // The matrix groups by SKU. Only the published footnote names the qualified pools.
    const pools = ['h200-dgxc', 'b200-nscale', 'gb200', 'gb300'];
    for (const note of Object.values(COLLECTIVEX_KNOWN_FOOTNOTES['deepep-v26-pools'])) {
      for (const name of ['h200-dgxc', 'b200-nscale', 'GB200', 'GB300'])
        expect(note).toContain(name);
      expect(note).toContain('NCCL 2.32.3');
      expect(note).toContain('NCCL 2.30.7');
      expect(note).toMatch(/dispatch handle-copy|分发阶段的句柄复制/u);
    }
    const supportedSkus = pools.map(collectiveXKnownSkuOf);
    for (const sku of COLLECTIVEX_KNOWN_SKUS) {
      const offered = supportedSkus.includes(sku);
      for (const degree of ['ep8', 'ep16'] as const) {
        expect(kimi.normal[sku]['deepep-v26'][degree].status).toBe(offered ? 'works' : 'na');
        expect(deepseek.normal[sku]['deepep-v26'][degree]).toEqual({
          status: 'na',
          note: 'deepep-v26-kimi',
        });
        expect(kimi['low-latency'][sku]['deepep-v26'][degree]).toEqual({
          status: 'na',
          note: 'deepep-v26-dispatch',
        });
      }
    }
    expect(collectiveXKnownFootnoteOrder('normal', deepseek)).toContain('deepep-v26-kimi');
    expect(collectiveXKnownFootnoteOrder('normal', kimi)).not.toContain('deepep-v26-kimi');
  });

  it('excludes low-latency UCCL-EP on MI300X and MI325X only for Kimi', () => {
    const kimi = collectiveXKnownSupport('kimi-k3.1-pro')!;
    const deepseek = collectiveXKnownSupport('deepseek-v4-pro')!;
    for (const sku of ['mi300x', 'mi325x'] as const) {
      for (const degree of ['ep8', 'ep16'] as const) {
        expect(kimi['low-latency'][sku]['uccl-ep'][degree]).toEqual({
          status: 'na',
          note: 'uccl-amd-ll-kimi',
        });
        expect(kimi.normal[sku]['uccl-ep'][degree].status).toBe('works');
      }
      expect(deepseek['low-latency'][sku]['uccl-ep']).toEqual({
        ep8: { status: 'na', note: 'll-ep8-not-enabled' },
        ep16: { status: 'works', note: 'uccl-amd-ll-fp8' },
      });
    }
    expect(collectiveXKnownFootnoteOrder('low-latency', kimi)).not.toContain('uccl-amd-ll-fp8');
    expect(collectiveXKnownFootnoteOrder('low-latency', deepseek)).not.toContain(
      'uccl-amd-ll-kimi',
    );
  });

  it('never leaves a broken or not-applicable degree without a why', () => {
    for (const mode of MODES) {
      for (const sku of COLLECTIVEX_KNOWN_SKUS) {
        for (const library of COLLECTIVEX_KNOWN_LIBRARIES) {
          const kase = COLLECTIVEX_KNOWN_SUPPORT[mode][sku][library];
          for (const ep of [kase.ep8, kase.ep16]) {
            if (ep.status !== 'works') expect(ep.note, `${mode} ${sku} ${library}`).toBeTruthy();
            if (ep.note) {
              expect(
                COLLECTIVEX_KNOWN_FOOTNOTES[ep.note],
                `dangling footnote ${ep.note}`,
              ).toBeDefined();
            }
          }
        }
      }
    }
  });

  it('localizes every footnote in both locales', () => {
    for (const [id, footnote] of Object.entries(COLLECTIVEX_KNOWN_FOOTNOTES)) {
      expect(footnote.en, id).toBeTruthy();
      expect(footnote.zh, id).toBeTruthy();
    }
  });

  it('orders footnotes by first use and only lists referenced ones', () => {
    for (const workload of ['kimi-k3.1-pro', 'deepseek-v4-pro']) {
      const support = collectiveXKnownSupport(workload)!;
      for (const mode of MODES) {
        const notes = COLLECTIVEX_KNOWN_SKUS.flatMap((sku) =>
          COLLECTIVEX_KNOWN_LIBRARIES.flatMap((library) => {
            const cell = support[mode][sku][library];
            return [cell.ep8.note, cell.ep16.note].filter(Boolean);
          }),
        );
        const order = collectiveXKnownFootnoteOrder(mode, support);
        expect(order).toEqual([...new Set(notes)]);
        for (const note of order) expect(COLLECTIVEX_KNOWN_FOOTNOTES[note]).toBeDefined();
      }
    }
  });

  it.each(MODES)('scopes MI355X MoRI EP16 decode support by workload in %s', (mode) => {
    const order = collectiveXKnownFootnoteOrder('normal');
    expect(order.length).toBeGreaterThan(0);
    expect(collectiveXKnownSupport('kimi-k3.1-pro')![mode].mi355x.mori.ep16).toEqual({
      status: 'works',
      note: 'mi355x-mori-decode',
    });
    const cell = collectiveXKnownSupport('deepseek-v4-pro')![mode].mi355x.mori;
    expect(cell.ep16).toEqual({ status: 'broken', note: 'mi355x-ainic-a77' });
  });

  it('shows no working DeepEP V2 low-latency degree on B300, which registers none', () => {
    // InferenceX collectivex/configs/platform_config.json: b300 `ll_backends` is {"nccl-ep": [8]}.
    const lowLatency = COLLECTIVEX_KNOWN_SUPPORT['low-latency'].b300;
    expect(lowLatency['deepep-v2'].ep8).toEqual({ status: 'broken', note: 'b300-efa-nvshmem' });
    expect(lowLatency['deepep-v2'].ep16).toEqual({ status: 'broken', note: 'b300-efa-nvshmem' });
    expect(COLLECTIVEX_KNOWN_FOOTNOTES['b300-efa-nvshmem'].en).toContain('EFA');
    // The pool's one registered low-latency library and its throughput DeepEP V2 are untouched.
    expect(lowLatency['nccl-ep'].ep8.status).toBe('works');
    expect(lowLatency['nccl-ep'].ep16.status).toBe('na');
    expect(COLLECTIVEX_KNOWN_SUPPORT.normal.b300['deepep-v2'].ep8.status).toBe('works');
    expect(COLLECTIVEX_KNOWN_SUPPORT.normal.b300['deepep-v2'].ep16.status).toBe('works');
    // The notes that described the retired B300 pool's rails are no longer served.
    expect(Object.keys(COLLECTIVEX_KNOWN_FOOTNOTES)).not.toContain('b300-ll-single-node-pin');
    expect(Object.keys(COLLECTIVEX_KNOWN_FOOTNOTES)).not.toContain('b300-ll-create-ah');
  });
});

const series = (
  sku: string,
  backend: string,
  library_version: string | null,
  mode: 'normal' | 'low-latency' = 'normal',
) => ({ mode, backend, library_version, system: { sku } });

describe('collectiveXKnownVersions', () => {
  it('groups the recorded versions by mode, matrix SKU and library', () => {
    const versions = collectiveXKnownVersions([
      series(' nvidia:b200-nscale ', 'deepep-v2', 'other'),
      series('b200-nscale', 'deepep-v2', '2.1.0+local@01dc3aaac82068020353dce2c302e38153c0bfaa'),
      series('b200-nscale', 'deepep-v2', '2.1.0+local@01dc3aaac82068020353dce2c302e38153c0bfaa'),
      series('h100-dgxc', 'nccl-ep', '0.2.0.dev20261021', 'low-latency'),
      series('gb300', 'nccl-ep', '0.2.0.dev20261021'),
      series('gb300', 'nccl-ep', '0.2.0.dev20261013'),
      series('h200-dgxc', 'uccl-ep', null),
      series('unknown-pool', 'mori', '1.0'),
    ]);
    expect(Object.fromEntries(versions)).toEqual({
      'normal/b200/deepep-v2': ['2.1.0+local@01dc3aaac82068020353dce2c302e38153c0bfaa', 'other'],
      'low-latency/h100/nccl-ep': ['0.2.0.dev20261021'],
      'normal/gb300/nccl-ep': ['0.2.0.dev20261013', '0.2.0.dev20261021'],
    });
  });

  it('shortens commit hashes and drops build flags', () => {
    expect(
      collectiveXShortLibraryVersion('2.1.0+local@01dc3aaac82068020353dce2c302e38153c0bfaa'),
    ).toBe('2.1.0+local@01dc3aa');
    expect(
      collectiveXShortLibraryVersion(
        'uccl@df000fd3001d deep_ep==0.1.0 USE_DMABUF=1 PER_EXPERT_BATCHING=1',
      ),
    ).toBe('uccl@df000fd');
    expect(collectiveXShortLibraryVersion('0.2.0.dev20261021')).toBe('0.2.0.dev20261021');
  });
});

it('attributes MI325X FP8 measurements to historical DeepSeek runs', () => {
  const note = COLLECTIVEX_KNOWN_FOOTNOTES['uccl-amd-ll-fp8'];
  expect(note.en).toContain('historical DeepSeek V4 Pro');
  expect(note.zh).toContain('DeepSeek V4 Pro 历史测试');
});
