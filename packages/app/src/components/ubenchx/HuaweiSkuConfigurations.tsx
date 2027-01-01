'use client';

import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { ResultContext } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';
import { huaweiTestPath } from './huawei/tests';
import { huaweiSkuConfigurations } from './huawei-sku-configurations';
import styles from './ubenchx.module.css';

const STRINGS = {
  en: {
    title: 'Huawei 950PR SKU Configurations',
    intro:
      '950PR variants differ in enabled core counts, clock rates, memory and cache capacity. These are configuration values from the supplied SKU table, not measured TPC or GPC groupings.',
    columns: [
      'SKU',
      'Cube',
      'Vector',
      'AICPU',
      'Cube / Vector clock (MHz)',
      'Memory (GiB)',
      'L2 (MiB)',
      'DDR Rate*',
      'Virtualisation options',
    ],
    tested: 'Profiled SKU',
    notes:
      'AI Core count equals Cube count in every source row. Cube and Vector clocks are equal; the single DDR Rate value applies to Base, Read and Write. *DDR Rate units are not specified. Do not interpret these values as measured bandwidth. Virtualisation options are reproduced as listed.',
    measured:
      'Our core-profile experiments cover PR_9579: 28 Cube and 56 Vector cores, with 14 Cube and 28 Vector IDs observed in each of two die groups. This grouping must not be extrapolated to other SKUs; the table alone does not identify enabled core IDs or physical placement.',
    profiles: 'View measured PR_9579 core profiles',
    scroll: 'Scroll horizontally to view all configuration columns',
  },
  zh: {
    title: 'Huawei 950PR SKU 配置',
    intro:
      '950PR 各型号的启用核心数、频率、内存和缓存容量有所不同。以下数值来自所提供的 SKU 配置表，并非实测的 TPC 或 GPC 分组。',
    columns: [
      'SKU',
      'Cube',
      'Vector',
      'AICPU',
      'Cube / Vector 频率（MHz）',
      '内存（GiB）',
      'L2（MiB）',
      'DDR Rate*',
      '虚拟化选项',
    ],
    tested: '已测核心访存特征',
    notes:
      '原表各行的 AI Core 数均与 Cube 数相同，Cube 和 Vector 频率也相同；DDR Rate 的 Base、Read、Write 三项数值一致，此处合并显示。*原表未注明 DDR Rate 的单位，请勿将这些数值视为实测带宽。虚拟化选项按原表保留。',
    measured:
      '我们的核心访存实验覆盖 PR_9579：共 28 个 Cube 核心、56 个 Vector 核心，在两个 die 分组中各观察到 14 个 Cube 和 28 个 Vector 核心 ID。不能将这一分组推广到其他 SKU；仅凭配置表无法确定启用的核心 ID 或物理位置。',
    profiles: '查看 PR_9579 实测核心访存特征',
    scroll: '横向滚动可查看全部配置列',
  },
} as const;

export function HuaweiSkuConfigurations() {
  const locale = useLocale();
  const t = STRINGS[locale];
  return (
    <section className={styles.result} data-testid="huawei-sku-configurations">
      <figure className="relative min-w-0">
        <Card>
          <figcaption>
            <Heading as="h2" level="card">
              {t.title}
            </Heading>
            <p className="mt-1 max-w-4xl text-sm leading-6 text-muted-foreground">{t.intro}</p>
          </figcaption>
          <p className="mt-3 text-xs text-muted-foreground lg:hidden">{t.scroll}</p>
          <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={t.title}>
            <table className={styles.skus} data-testid="huawei-sku-table">
              <thead>
                <tr className={`${TABLE_HEAD_ROW_STYLE} bg-muted`}>
                  {t.columns.map((label, index) => (
                    <th
                      key={label}
                      scope="col"
                      className={`${TABLE_HEAD_CELL_STYLE} px-4 py-2.5 ${index > 0 && index < t.columns.length - 1 ? 'text-right' : 'text-left'}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {huaweiSkuConfigurations().map((row) => (
                  <tr
                    key={row.sku}
                    data-sku={row.sku}
                    className={
                      row.hasCoreProfileMeasurements
                        ? 'border-t border-border bg-accent'
                        : 'border-t border-border/30 bg-card'
                    }
                  >
                    <th scope="row" className="px-4 py-2.5 text-left whitespace-nowrap font-medium">
                      {row.sku}
                      {row.hasCoreProfileMeasurements && (
                        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                          {t.tested}
                        </span>
                      )}
                    </th>
                    {[
                      row.cubeCores,
                      row.vectorCores,
                      row.aiCpuCores,
                      row.cubeClockMHz,
                      row.memoryGiB,
                      row.l2MiB,
                      row.ddrRate.base,
                      row.virtualisationOptions.join(', '),
                    ].map((value, index) => (
                      <td
                        key={index}
                        className={`px-4 py-2.5 tabular-nums whitespace-nowrap ${index < 7 ? 'text-right' : ''}`}
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 rounded-lg bg-muted px-4 py-3">
            <p className="text-sm max-w-4xl">{t.measured}</p>
            <IntentPrefetchLink
              href={`${locale === 'zh' ? '/zh' : ''}${huaweiTestPath('core-memory-profile')}`}
              className="inline-flex min-h-11 items-center text-sm font-medium text-brand underline underline-offset-4"
              onClick={() => track('ubenchx_sku_profiles_opened', { gpu: 'PR_9579' })}
            >
              {t.profiles}
            </IntentPrefetchLink>
          </div>
          <div className="mt-3">
            <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
            <p className="mt-2 max-w-4xl text-xs leading-5 text-muted-foreground">{t.notes}</p>
          </div>
        </Card>
      </figure>
    </section>
  );
}
