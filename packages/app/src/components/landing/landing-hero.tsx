import { ArrowRight, ChevronRight } from 'lucide-react';

import { VENDOR_MARKS } from '@/components/compare/agentx-compare-hero';
import { CompareIndexTrackedLink } from '@/components/compare/compare-index-tracked-link';
import { NewBadge } from '@/components/ui/new-badge';
import type { Locale } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { LandingAccelerators } from './landing-accelerators';
import styles from './landing.module.css';

// The results list uses the square Amazon mark. The compare page uses the wordmark.
// From https://cdn.jsdelivr.net/npm/simple-icons/icons/amazon.svg (Simple Icons).
const AMAZON_RESULT_MARK = {
  name: 'Amazon',
  viewBox: '0 0 24 24',
  width: 24,
  height: 24,
  paths: [
    {
      d: 'M6.61 11.802c0-1.005.247-1.863.743-2.577.495-.71 1.17-1.25 2.04-1.615.796-.335 1.756-.575 2.912-.72.39-.046 1.033-.103 1.92-.174v-.37c0-.93-.105-1.558-.3-1.875-.302-.43-.78-.65-1.44-.65h-.182c-.48.046-.896.196-1.246.46-.35.27-.575.63-.675 1.096-.06.3-.206.465-.435.51l-2.52-.315c-.248-.06-.372-.18-.372-.39 0-.046.007-.09.022-.15.247-1.29.855-2.25 1.82-2.88.976-.616 2.1-.975 3.39-1.05h.54c1.65 0 2.957.434 3.888 1.29.135.15.27.3.405.48.12.165.224.314.283.45.075.134.15.33.195.57.06.254.105.42.135.51.03.104.062.3.076.615.01.313.02.493.02.553v5.28c0 .376.06.72.165 1.036.105.313.21.54.315.674l.51.674c.09.136.136.256.136.36 0 .12-.06.226-.18.314-1.2 1.05-1.86 1.62-1.963 1.71-.165.135-.375.15-.63.045a6.062 6.062 0 01-.526-.496l-.31-.347a9.391 9.391 0 01-.317-.42l-.3-.435c-.81.886-1.603 1.44-2.4 1.665-.494.15-1.093.227-1.83.227-1.11 0-2.04-.343-2.76-1.034-.72-.69-1.08-1.665-1.08-2.94l-.05-.076zM10.363 11.364c0 .566.14 1.02.425 1.364.285.34.675.512 1.155.512.045 0 .106-.007.195-.02.09-.016.134-.023.166-.023.614-.16 1.08-.553 1.424-1.178.165-.28.285-.58.36-.91.09-.32.12-.59.135-.8.015-.195.015-.54.015-1.005v-.54c-.84 0-1.484.06-1.92.18-1.275.36-1.92 1.17-1.92 2.43l-.035-.02z',
      fill: 'currentColor',
    },
    {
      d: 'M0.045 18.02c.072-.116.187-.124.348-.022 3.636 2.11 7.594 3.166 11.87 3.166 2.852 0 5.668-.533 8.447-1.595l.315-.14c.138-.06.234-.1.293-.13.226-.088.39-.046.525.13.12.174.09.336-.12.48-.256.19-.6.41-1.006.654-1.244.743-2.64 1.316-4.185 1.726a17.617 17.617 0 01-10.951-.577 17.88 17.88 0 01-5.43-3.35c-.1-.074-.151-.15-.151-.22 0-.047.021-.09.051-.13zM19.525 18.391c.03-.06.075-.11.132-.17.362-.243.714-.41 1.05-.5a8.094 8.094 0 011.612-.24c.14-.012.28 0 .41.03.65.06 1.05.168 1.172.33.063.09.099.228.099.39v.15c0 .51-.149 1.11-.424 1.8-.278.69-.664 1.248-1.156 1.68-.073.06-.14.09-.197.09-.03 0-.06 0-.09-.012-.09-.044-.107-.12-.064-.24.54-1.26.806-2.143.806-2.64 0-.15-.03-.27-.087-.344-.145-.166-.55-.257-1.224-.257-.243 0-.533.016-.87.046-.363.045-.7.09-1 .135-.09 0-.148-.014-.18-.044-.03-.03-.036-.047-.02-.077 0-.017.006-.03.02-.063v-.06z',
      fill: '#FF9900',
    },
  ],
} as const;

const LANDING_HARDWARE_RESULTS = [
  {
    id: 'jalapeno',
    vendor: 'OpenAI',
    title: 'OpenAI Jalapeño',
    titleZh: 'OpenAI Jalapeño',
    subtitle: 'Muse Spark Open · 816B Parameters · AgentX',
    subtitleZh: 'Muse Spark Open · 8160 亿参数 · AgentX',
    href: `${getDashboardRoute('inference').path}/muse-spark-open?i_seq=agentic-traces&i_prec=fp4&i_xmode=e2e`,
    model: 'muse-spark-open',
    analyticsEvent: 'landing_jalapeno_results_clicked',
    isNew: true,
  },
  {
    id: 'huawei',
    vendor: 'Huawei',
    title: 'Huawei Ascend 950PR',
    titleZh: '华为 Ascend 950PR',
    subtitle: 'Core and Memory Profiles · uBenchX',
    subtitleZh: '核心与内存性能剖析 · uBenchX',
    href: '/ubx/huawei/core-memory-profile',
    model: 'ascend950pr',
    analyticsEvent: 'landing_huawei_results_clicked',
    isNew: true,
  },
  {
    id: 'trainium-glm-5-2',
    vendor: 'Amazon',
    title: 'Amazon Trainium3',
    titleZh: 'Amazon Trainium3',
    subtitle: 'GLM 5.2 · 744B Parameters · AgentX',
    subtitleZh: 'GLM 5.2 · 7440 亿参数 · AgentX',
    href: `${getDashboardRoute('inference').path}/glm-5-3`,
    model: 'glm-5-3',
    analyticsEvent: 'landing_trainium_results_clicked',
    isNew: true,
  },
  {
    id: 'tpu-kimi-k31-pro',
    vendor: 'Google',
    title: 'Google TPU',
    titleZh: 'Google TPU',
    subtitle: 'Kimi K3.1 Pro · 2.8T Parameters · AgentX',
    subtitleZh: 'Kimi K3.1 Pro · 2.8 万亿参数 · AgentX',
    // Opens the vLLM graph with every SKU's curve on, so TPUv7 shows next to the GPUs.
    href: `${getDashboardRoute('inference').path}/kimi-k31-pro?g_model=Kimi-K3.1-Pro&g_engine=vllm&i_seq=agentic-traces&i_best=0&i_active=b200_dynamo-vllm%2Cb300_dynamo-vllm%2Cgb200_vllm%2Cgb300_dynamo-vllm%2Cmi355x_tokenspeed%2Cmi355x_vllm%2Ctpuv7_vllm%2Cvr200_dynamo-vllm`,
    model: 'kimi-k31-pro',
    analyticsEvent: 'landing_tpu_results_clicked',
    isNew: true,
  },
  {
    id: 'rubin-mma-best-k',
    vendor: 'NVIDIA',
    title: 'Vera Rubin NVL72',
    titleZh: 'Vera Rubin NVL72',
    subtitle: 'MMA FLOPs per Cycle · uBenchX',
    subtitleZh: '每周期 MMA FLOPs · uBenchX',
    href: '/ubx/rubin/mma-best-k',
    model: 'rubin',
    analyticsEvent: 'landing_rubin_results_clicked',
  },
  {
    id: 'mi355x-ergo',
    vendor: 'AMD',
    title: 'AMD MI355X',
    titleZh: 'AMD MI355X',
    subtitle: 'Ergo · 1.1T Parameters · AgentX',
    subtitleZh: 'Ergo · 1.1 万亿参数 · AgentX',
    href: `${getDashboardRoute('inference').path}/amazon-ergo`,
    model: 'amazon-ergo',
    analyticsEvent: 'landing_mi355x_ergo_results_clicked',
    isNew: true,
  },
] as const;

// Pass the two catalog marks from the server. The interactive comparison
// doesn't need to import every vendor path or fetch separate logos.
const comparisonMarks = Object.fromEntries(
  VENDOR_MARKS.filter((mark) => mark.name === 'NVIDIA' || mark.name === 'AMD').map((mark) => [
    mark.name,
    <svg key={mark.name} data-vendor={mark.name} viewBox={mark.viewBox} aria-hidden="true">
      {mark.paths.map(({ d }) => (
        <path key={d} d={d} fill="currentColor" />
      ))}
    </svg>,
  ]),
);

export function LandingHero({ locale }: { locale: Locale }) {
  const prefix = locale === 'zh' ? '/zh' : '';
  const t =
    locale === 'zh'
      ? { revenueCalculator: 'Token 收入计算器', newModel: '新' }
      : { revenueCalculator: 'Token Revenue Calculator', newModel: 'New' };
  return (
    <section data-testid="compare-agentx-primary">
      <LandingAccelerators locale={locale} marks={comparisonMarks} />
      <div className={styles.more}>
        <div className={styles.explore}>
          <h2>{locale === 'zh' ? '更多基准测试' : 'More benchmarks'}</h2>
          <CompareIndexTrackedLink
            data-testid="compare-agentx-revenue-calculator-link"
            href={`${prefix}${getDashboardRoute('profit-estimator-per-gigawatt').path}`}
            analyticsEvent="compare_agentx_revenue_calculator_clicked"
            analyticsSurface="landing"
            appNavigation
            className={styles.calculator}
          >
            {t.revenueCalculator}
            <ArrowRight size={16} aria-hidden="true" />
          </CompareIndexTrackedLink>
        </div>
        <div className={styles.results}>
          {LANDING_HARDWARE_RESULTS.map((result) => {
            const mark =
              result.vendor === AMAZON_RESULT_MARK.name
                ? AMAZON_RESULT_MARK
                : VENDOR_MARKS.find((vendor) => vendor.name === result.vendor);
            return (
              <CompareIndexTrackedLink
                key={result.id}
                data-testid={`landing-${result.id}-results-link`}
                href={`${prefix}${result.href}`}
                analyticsEvent={result.analyticsEvent}
                analyticsTarget={result.model}
                analyticsSurface="landing"
                appNavigation
                className={styles.result}
              >
                <span className={styles.resultLabel}>
                  {mark && (
                    <svg
                      data-testid={`landing-${result.id}-${result.vendor.toLowerCase()}-logo`}
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox={mark.viewBox}
                      width={32}
                      height={32}
                      aria-hidden="true"
                      className={styles.symbol}
                    >
                      {mark.paths.map((path) => (
                        <path key={path.d} d={path.d} fill={path.fill} />
                      ))}
                    </svg>
                  )}
                  <span className="min-w-0">
                    <span className={styles.resultTitle}>
                      {locale === 'zh' ? result.titleZh : result.title}
                      {'isNew' in result && result.isNew && (
                        <NewBadge data-new-badge={`landing-${result.id}`}>{t.newModel}</NewBadge>
                      )}
                    </span>
                    <span className={styles.resultSub}>
                      {locale === 'zh' && 'subtitleZh' in result
                        ? result.subtitleZh
                        : result.subtitle}
                    </span>
                  </span>
                </span>
                <ChevronRight aria-hidden="true" size={17} />
              </CompareIndexTrackedLink>
            );
          })}
        </div>
      </div>
    </section>
  );
}
