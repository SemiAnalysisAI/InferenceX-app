import type { LocalizedText } from './axis-metric-explanations';

export type XAxisKind = 'interactivity' | 'e2eLatency' | 'ttft' | 'e2eNormalizedInteractivity';

export interface XAxisExplanation {
  name: {
    en: (pctl: string | null) => string;
    zh: (pctl: string | null) => string;
  };
  description: LocalizedText;
}

const zhPctl = (pctl: string | null): string =>
  pctl === null ? '' : pctl === 'Median' ? '中位' : pctl === 'Mean' ? '平均' : `${pctl} `;

const enPctl = (pctl: string | null): string => (pctl === null ? '' : `${pctl} `);

export const X_AXIS_EXPLANATIONS: Record<XAxisKind, XAxisExplanation> = {
  interactivity: {
    name: {
      en: (pctl) => `${enPctl(pctl)}Interactivity (tok/s/user)`,
      zh: (pctl) => `${zhPctl(pctl)}交互性（tok/s/user）`,
    },
    description: {
      en:
        'Interactivity is the rate at which a single user receives generated tokens while the ' +
        'model streams its answer — how quickly new words appear on screen. Higher values feel ' +
        'snappier; operators trade it against batch throughput. For fixed-sequence Mean, the rate ' +
        'is 1 divided by mean TPOT in seconds, not the arithmetic mean of per-request rates.',
      zh:
        '交互性（interactivity）指模型流式输出回答时，单个用户接收生成 token 的速率——' +
        '即新内容出现在屏幕上的快慢。数值越高体验越流畅；运营方需要在交互性与批量吞吐量之间权衡。',
    },
  },
  e2eLatency: {
    name: {
      en: (pctl) => `${enPctl(pctl)}End-to-end Latency (s)`,
      zh: (pctl) => `${zhPctl(pctl)}端到端延迟（s）`,
    },
    description: {
      en:
        'End-to-end latency is the total wall-clock time from submitting a request until the ' +
        'complete response finishes — the wait before the first token plus the entire ' +
        'generation. Lower is better.',
      zh:
        '端到端延迟指从提交请求到完整响应结束的总耗时——包括收到首个 token 之前的等待和之后的全部生成过程。' +
        '数值越低越好。',
    },
  },
  ttft: {
    name: {
      en: (pctl) => `${enPctl(pctl)}Time To First Token (s)`,
      zh: (pctl) => `${zhPctl(pctl)}首 token 延迟（TTFT，s）`,
    },
    description: {
      en:
        'Time to first token (TTFT) is the delay from submitting a request until the first ' +
        'generated token arrives — the “thinking…” pause before the answer starts. Percentile ' +
        'prefixes (Median, P90, P99) report that delay across all requests in the run.',
      zh:
        '首 token 延迟（TTFT，Time To First Token）指从提交请求到收到第一个生成 token 的等待时间——' +
        '也就是回答开始前的“思考”停顿。百分位前缀（Median、P90、P99）表示该延迟在整个运行的所有请求上的分布。',
    },
  },
  e2eNormalizedInteractivity: {
    name: {
      en: (pctl) => `${enPctl(pctl)}E2E Normalized Interactivity (tok/s/user)`,
      zh: (pctl) => `${zhPctl(pctl)}端到端归一化交互性（tok/s/user）`,
    },
    description: {
      en:
        'E2E normalized interactivity is the effective per-user token rate over a complete ' +
        'request: output tokens divided by end-to-end latency. Unlike plain interactivity it ' +
        'also counts the wait before the first token, so slow prefill lowers the score.',
      zh:
        '端到端归一化交互性是完整请求内的等效单用户 token 速率：输出 token 数除以端到端延迟。' +
        '与普通交互性不同，它把首个 token 之前的等待也计算在内，prefill 越慢得分越低。',
    },
  },
};
