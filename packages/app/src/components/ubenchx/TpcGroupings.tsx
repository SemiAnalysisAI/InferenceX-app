'use client';

import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';

import type { TpcSkylineViewResult } from './tpc-skyline-transform';
import { MethodologyFold } from './MethodologyFold';
import styles from './ubenchx.module.css';

const STRINGS = {
  en: {
    nvidia: 'NVIDIA Measured TPC Groupings',
    product: 'Product',
    gpcs: 'Measured # of GPCs',
    sms: 'Measured # of SMs',
    grouping: 'Measured TPC Groupings',
    methodology: 'Methodology',
    methodologyText:
      'gpc_query groups SMs that share a thread-block cluster, because a cluster never spans GPCs. Each list gives TPCs (two SMs each) per GPC, largest first, not in physical GPC order. VR NVL72 is one GPU of two dies, and its groups are measured by the same cluster discovery inside the SM-to-SM Latency program of the Rubin set; its GPCs are listed per die, because no GPC spans the two dies.',
    die: (die: number) => `die ${die}`,
    allDevices: 'All devices: ',
    device: 'Device',
    hardware: 'Hardware',
    driver: 'Driver',
    container: 'Container',
    source: 'Source: ',
    aria: 'uBenchX TPC Skyline table',
  },
  zh: {
    nvidia: 'NVIDIA 实测 TPC 分组',
    product: '产品',
    gpcs: '实测 GPC 数量',
    sms: '实测 SM 数量',
    grouping: '实测 TPC 分组',
    methodology: '测试方法',
    methodologyText:
      'gpc_query 将出现在同一线程块集群中的 SM 归为一组，因为一个集群不会跨 GPC。每个列表给出各 GPC 的 TPC 数量（每个 TPC 含两个 SM），按降序排列，与物理 GPC 编号无关。VR NVL72 是含两个 die 的单 GPU，其分组由 Rubin 组中 SM 间延迟程序内的同一套集群探测方法测得；由于 GPC 不会跨 die，因此按 die 分别列出。',
    die: (die: number) => `die ${die}`,
    allDevices: '所有设备：',
    device: '设备',
    hardware: '硬件',
    driver: '驱动',
    container: '容器',
    source: '数据来源：',
    aria: 'uBenchX TPC Skyline 表',
  },
} as const;

/** Environment fields under Methodology, in display order. */
const SPEC_FIELDS = ['gpu', 'driver', 'cuda', 'container'] as const;

/** Use one scale across GPUs and dies. The exact list remains available as table text. */
function Skyline({ groups, peak }: { groups: readonly number[]; peak: number }) {
  return (
    <svg
      aria-hidden="true"
      width={groups.length * 6}
      height="24"
      viewBox={`0 0 ${groups.length * 6} ${peak}`}
      preserveAspectRatio="none"
      className="shrink-0 fill-brand"
    >
      {groups.map((count, index) => (
        <rect key={index} x={index * 6} y={peak - count} width="4" height={count} />
      ))}
    </svg>
  );
}

/**
 * The measured TPC groupings of NVIDIA GPUs as one table: the TPCs of every GPC, and the GPC and
 * SM counts they add up to, with the method and the environment of the runs in the Methodology
 * fold. The table is as wide as its content, and the fold sits on its right when the card has the
 * room and under it otherwise. The page gives the results it also serves through the read-only API.
 */
export function TpcGroupings({ results }: { results: readonly TpcSkylineViewResult[] }) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const sourceUrls = [
    ...new Set(results.map((r) => r.metadata.sourceUrl).filter((url) => url !== undefined)),
  ];
  const peak = Math.max(1, ...results.flatMap((result) => result.tpcsPerGpc));
  const specLabels = { gpu: t.hardware, driver: t.driver, cuda: 'CUDA', container: t.container };
  // A field every run agrees on is stated once; a field that differs gets a table column.
  const sharedSpecs = new Map(
    SPEC_FIELDS.flatMap((field) => {
      const values = new Set(results.map((r) => r.metadata[field]));
      return values.size === 1 ? [[field, [...values][0]] as const] : [];
    }),
  );
  const specColumns = SPEC_FIELDS.filter((field) => !sharedSpecs.has(field));

  return (
    <section className={styles.result} data-testid="tpc-groupings">
      <figure className="relative min-w-0">
        <Card>
          <figcaption>
            <Heading as="h2" level="card">
              {t.nvidia}
            </Heading>
          </figcaption>
          <div className="mt-3 flex flex-wrap items-start gap-x-10 gap-y-3">
            <div className="max-w-full min-w-0 max-md:w-full">
              <div className="overflow-x-auto">
                <table
                  className={styles.groupings}
                  aria-label={t.aria}
                  data-testid="tpc-skyline-table"
                >
                  <thead>
                    <tr className={TABLE_HEAD_ROW_STYLE}>
                      <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} py-2.5 pr-3 text-left`}>
                        {t.product}
                      </th>
                      <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-3 py-2.5 text-right`}>
                        {t.gpcs}
                      </th>
                      <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-3 py-2.5 text-right`}>
                        {t.sms}
                      </th>
                      <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-3 py-2.5 text-left`}>
                        {t.grouping}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r) => (
                      <tr key={r.gpu} className="border-t border-border/30">
                        <td className="py-2.5 pr-3 font-medium whitespace-nowrap">{r.gpu}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.gpcCount}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{r.smCount}</td>
                        <td className="py-2.5 pl-3 tabular-nums">
                          {(r.tpcsPerGpcByDie ?? [r.tpcsPerGpc]).map((groups, die) => (
                            <span key={die} className={styles.skyline}>
                              <Skyline groups={groups} peak={peak} />
                              <span>
                                {r.tpcsPerGpcByDie && (
                                  <span className="pr-1.5 text-muted-foreground">{t.die(die)}</span>
                                )}
                                [{groups.join(', ')}]
                              </span>
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3">
                <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                {t.source}
                {sourceUrls.map((url, index) => (
                  <span key={url}>
                    {index > 0 && ' · '}
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={sourceLinkClassName}
                    >
                      {url.includes('/pull/')
                        ? `PR #${url.slice(url.lastIndexOf('/') + 1)}`
                        : url.slice(url.lastIndexOf('/') + 1)}
                    </a>
                  </span>
                ))}
              </p>
            </div>
            <div className="max-w-[80ch] min-w-0 flex-1 basis-80 space-y-1.5 pt-1 text-xs leading-5 text-muted-foreground">
              <MethodologyFold title={t.methodology} testId="tpc-skyline">
                <p>{t.methodologyText}</p>
                {sharedSpecs.size > 0 && (
                  <p data-testid="tpc-skyline-shared-specs">
                    {t.allDevices}
                    {[...sharedSpecs]
                      .map(([field, value]) => `${specLabels[field]} ${value}`)
                      .join(' · ')}
                  </p>
                )}
                {specColumns.length > 0 && (
                  <div
                    className="overflow-x-auto"
                    role="region"
                    tabIndex={0}
                    aria-label={t.hardware}
                    data-testid="tpc-skyline-device-specs"
                  >
                    <table className={styles.specs}>
                      <thead>
                        <tr className={TABLE_HEAD_ROW_STYLE}>
                          <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} py-1.5 pr-6`}>
                            {t.device}
                          </th>
                          {specColumns.map((field) => (
                            <th
                              key={field}
                              scope="col"
                              className={`${TABLE_HEAD_CELL_STYLE} py-1.5 pr-6 last:pr-0`}
                            >
                              {specLabels[field]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {results.map((r) => (
                          <tr key={r.gpu} className="border-b border-border/30 last:border-b-0">
                            <th
                              scope="row"
                              className="py-1.5 pr-6 font-medium whitespace-nowrap text-foreground"
                            >
                              {r.gpu}
                            </th>
                            {specColumns.map((field) => (
                              <td key={field} className="py-1.5 pr-6 whitespace-nowrap last:pr-0">
                                {r.metadata[field]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </MethodologyFold>
            </div>
          </div>
        </Card>
      </figure>
    </section>
  );
}
