import { describe, expect, it } from 'bun:test';

import { pastDefaultsRedirectUrl } from './past-defaults-redirect';

const ORIGIN = 'https://inferencex.semianalysis.com';

const redirect = (path: string) => {
  const target = pastDefaultsRedirectUrl(new URL(path, ORIGIN));
  return target && { path: target.pathname, params: Object.fromEntries(target.searchParams) };
};

describe('pastDefaultsRedirectUrl', () => {
  it('opens the 8K/1K throughput chart an article link from May was copied from', () => {
    expect(
      redirect(
        '/infx/inference?g_rundate=2026-05-22&g_runid=26306422380&i_active=gb200_dynamo-vllm%2Cgb300_dynamo-vllm&g_model=DeepSeek-V4-Pro&i_linelabel=1',
      ),
    ).toEqual({
      path: '/infx/inference',
      params: {
        g_rundate: '2026-05-22',
        g_runid: '26306422380',
        i_active: 'gb200_dynamo-vllm,gb300_dynamo-vllm',
        g_model: 'DeepSeek-V4-Pro',
        i_linelabel: '1',
        i_prec: 'fp4',
        i_seq: '8k/1k',
        i_metric: 'y_tpPerGpu',
        i_xmode: 'interactivity',
      },
    });
  });

  it.each([
    ['2025-12-31', 'DeepSeek-R1-0528'],
    ['2026-06-07', 'DeepSeek-R1-0528'],
    ['2026-06-08', 'DeepSeek-V4-Pro'],
    ['2026-10-29', 'DeepSeek-V4-Pro'],
  ])('names the default model of %s', (runDate, model) => {
    for (const path of ['/infx/inference', '/zh/infx/inference', '/infx/calculator']) {
      const target = redirect(`${path}?g_rundate=${runDate}&i_seq=agentic-traces`);
      expect(target?.path).toBe(path);
      expect(target?.params.g_model).toBe(model);
    }
  });

  it('keeps every option the link names and adds only defaults that changed after its date', () => {
    expect(
      redirect(
        '/infx/inference?g_rundate=2026-08-21&i_seq=agentic-traces&i_xmode=ttft&i_active=b200_vllm',
      )?.params,
    ).toEqual({
      g_rundate: '2026-08-21',
      i_seq: 'agentic-traces',
      i_xmode: 'ttft',
      i_active: 'b200_vllm',
      g_model: 'DeepSeek-V4-Pro',
    });
    expect(
      redirect(
        '/infx/inference?g_model=GLM-5&g_rundate=2026-05-20&i_prec=fp8&i_metric=y_costh&i_xmode=e2e',
      )?.params,
    ).toEqual({
      g_model: 'GLM-5',
      g_rundate: '2026-05-20',
      i_prec: 'fp8',
      i_metric: 'y_costh',
      i_xmode: 'e2e',
      i_seq: '8k/1k',
    });
  });

  it('settles after one redirect', () => {
    for (const query of [
      'g_rundate=2025-12-31&i_gpus=b200_sglang',
      'g_rundate=2026-08-10&g_model=DeepSeek-V4-Pro',
      'g_rundate=2026-10-20&g_model=Qwen-3.5-397B-A17B',
    ]) {
      const target = pastDefaultsRedirectUrl(new URL(`/infx/inference?${query}`, ORIGIN));
      expect(target === null ? null : pastDefaultsRedirectUrl(target)).toBeNull();
    }
  });

  it.each([
    // A model route, as the Share button writes it.
    '/infx/inference/deepseek-v4?g_rundate=2026-05-22&i_seq=8k%2F1k',
    '/infx/inference/deepseek-r1?g_rundate=2026-05-22',
    // "vs prev" on the Submissions page.
    '/infx/inference?g_model=DeepSeek-R1-0528&g_rundate=2026-05-22&i_seq=8k%2F1k&i_gpus=b200_sglang&i_dstart=2026-05-10&i_dend=2026-05-22&i_prec=fp4',
    '/infx/inference?g_rundate=2026-10-30',
    '/infx/inference?g_model=DeepSeek-V4-Pro',
    '/infx/inference?g_rundate=2026-05-22&unofficialrun=26306422380',
    '/infx/historical?g_rundate=2026-05-22',
  ])('leaves %s alone', (path) => {
    expect(redirect(path)).toBeNull();
  });
});
