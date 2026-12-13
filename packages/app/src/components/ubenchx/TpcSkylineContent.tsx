'use client';

import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { TABLE_HEAD_CELL_STYLE, TABLE_HEAD_ROW_STYLE } from '@/components/ui/control-styles';
import { ResultContext, sourceLinkClassName } from '@/components/ui/result-context';
import { useLocale } from '@/lib/i18n/use-locale';

import { HuaweiSkuConfigurations } from './HuaweiSkuConfigurations';
import { UbenchxHub } from './UbenchxHub';
import { TPC_SKYLINE_RUNS } from './tpc-skyline-data';
import { transformTpcSkylineRun } from './tpc-skyline-transform';
import { MethodologyFold } from './MethodologyFold';

const STRINGS = {
  en: {
    nvidia: 'NVIDIA Measured TPC Groupings',
    product: 'Product',
    gpcs: 'Measured # of GPCs',
    sms: 'Measured # of SMs',
    grouping: 'Measured TPC Groupings',
    methodology: 'Methodology',
    methodologyText:
      'gpc_query groups SMs that share a thread-block cluster, because a cluster never spans GPCs. Each list gives TPCs (two SMs each) per GPC, largest first, not in physical GPC order.',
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
      'gpc_query 将出现在同一线程块集群中的 SM 归为一组，因为一个集群不会跨 GPC。每个列表给出各 GPC 的 TPC 数量（每个 TPC 含两个 SM），按降序排列，与物理 GPC 编号无关。',
    allDevices: '所有设备：',
    device: '设备',
    hardware: '硬件',
    driver: '驱动',
    container: '容器',
    source: '数据来源：',
    aria: 'uBenchX TPC Skyline 表',
  },
} as const;

const RESULTS = Object.entries(TPC_SKYLINE_RUNS).map(([key, run]) =>
  transformTpcSkylineRun(key, run),
);

/** Environment fields under Methodology, in display order. */
const SPEC_FIELDS = ['gpu', 'driver', 'cuda', 'container'] as const;

/** A field every run agrees on is stated once; a field that differs gets a table column. */
const SHARED_SPECS = new Map(
  SPEC_FIELDS.flatMap((field) => {
    const values = new Set(RESULTS.map((r) => r.metadata[field]));
    return values.size === 1 ? [[field, [...values][0]] as const] : [];
  }),
);
const SPEC_COLUMNS = SPEC_FIELDS.filter((field) => !SHARED_SPECS.has(field));

export function TpcSkylineContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const sourceUrls = [...new Set(RESULTS.map((r) => r.metadata.sourceUrl))];
  const specLabels = { gpu: t.hardware, driver: t.driver, cuda: 'CUDA', container: t.container };

  return (
    <div className="flex flex-col gap-4">
      <UbenchxHub current="tpc-skyline" />

      <section className="space-y-4">
        <figure className="relative min-w-0">
          <Card>
            <figcaption>
              <Heading as="h2" level="card">
                {t.nvidia}
              </Heading>
            </figcaption>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm" aria-label={t.aria} data-testid="tpc-skyline-table">
                <thead>
                  <tr className={TABLE_HEAD_ROW_STYLE}>
                    <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-4 py-2.5 text-left`}>
                      {t.product}
                    </th>
                    <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-4 py-2.5 text-right`}>
                      {t.gpcs}
                    </th>
                    <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-4 py-2.5 text-right`}>
                      {t.sms}
                    </th>
                    <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} px-4 py-2.5 text-left`}>
                      {t.grouping}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RESULTS.map((r) => (
                    <tr key={r.gpu} className="border-t border-border/30">
                      <td className="px-4 py-2.5 whitespace-nowrap">{r.gpu}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.gpcCount}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.smCount}</td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        [{r.tpcsPerGpc.join(', ')}]
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3">
              <ResultContext locale={locale} layout="footer" source="SemiAnalysis InferenceX™" />
              <div className="mt-3 max-w-[80ch] space-y-1.5 text-xs leading-5 text-muted-foreground">
                <MethodologyFold title={t.methodology} testId="tpc-skyline">
                  <p>{t.methodologyText}</p>
                  {SHARED_SPECS.size > 0 && (
                    <p data-testid="tpc-skyline-shared-specs">
                      {t.allDevices}
                      {[...SHARED_SPECS]
                        .map(([field, value]) => `${specLabels[field]} ${value}`)
                        .join(' · ')}
                    </p>
                  )}
                  {SPEC_COLUMNS.length > 0 && (
                    <div className="overflow-x-auto" data-testid="tpc-skyline-device-specs">
                      <table className="text-left tabular-nums">
                        <thead>
                          <tr className={TABLE_HEAD_ROW_STYLE}>
                            <th scope="col" className={`${TABLE_HEAD_CELL_STYLE} py-1.5 pr-6`}>
                              {t.device}
                            </th>
                            {SPEC_COLUMNS.map((field) => (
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
                          {RESULTS.map((r) => (
                            <tr key={r.gpu} className="border-b border-border/30 last:border-b-0">
                              <th
                                scope="row"
                                className="py-1.5 pr-6 font-medium whitespace-nowrap text-foreground"
                              >
                                {r.gpu}
                              </th>
                              {SPEC_COLUMNS.map((field) => (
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
          </Card>
        </figure>
      </section>
      <HuaweiSkuConfigurations />
    </div>
  );
}
