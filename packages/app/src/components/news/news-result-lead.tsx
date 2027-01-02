import type { Locale } from '@/lib/i18n/i18n';
import type { NewsEntry } from '@/lib/news/news';

const STRINGS = {
  en: {
    throughput: 'Throughput',
    throughputUnit: 'total tok/s per GPU',
    speed: 'P90 user speed',
    requests: (count: number) => (count === 1 ? '1 request' : `${count} concurrent requests`),
  },
  zh: {
    throughput: '单卡总吞吐量',
    throughputUnit: 'tok/s',
    speed: 'P90 单用户速度',
    requests: (count: number) => (count === 1 ? '1 个请求' : `${count} 个并发请求`),
  },
} as const;

/**
 * Only typeset the two operating points when both the headline and the published
 * summary explicitly name them. Other leads keep their full, unbroken headline.
 */
export function resultLead(entry: NewsEntry, locale: Locale) {
  if (!entry.snapshot || entry.tag !== 'results') return null;
  const { title, summary } = entry[locale];
  const zh = locale === 'zh';
  const metrics = (
    zh
      ? /^(?<headline>.+)：单卡总吞吐量 (?<throughput>\d+(?:\.\d+)? 万) tok\/s，单用户速度 (?<speed>\d+(?:\.\d+)?) tok\/s$/u
      : /^(?<headline>.+): (?<throughput>\d+(?:\.\d+)?K) total tok\/s per GPU and (?<speed>\d+(?:\.\d+)?) tok\/s\/user$/u
  ).exec(title)?.groups;
  const load = (
    zh
      ? /^在 AgentX 测试中，(?<requests>\d+) 个并发请求时，.+单卡总吞吐量达到 (?<throughput>\d+(?:\.\d+)? 万) tok\/s；1 个并发请求时，P90 单用户速度达到 (?<speed>\d+(?:\.\d+)?) tok\/s。(?<method>.+)$/u
      : /^On AgentX, .+ reaches (?<throughput>\d+(?:\.\d+)?K) total tok\/s per GPU at (?<requests>\d+) concurrent requests, and (?<speed>\d+(?:\.\d+)?) tok\/s\/user at P90 with one\. (?<method>.+)$/u
  ).exec(summary)?.groups;
  if (!metrics || !load) return null;
  const { headline, throughput, speed } = metrics;
  const requests = Number(load.requests);
  if (load.throughput !== throughput || load.speed !== speed || requests < 2 || requests > 96) {
    return null;
  }
  return { headline, throughput, speed, requests, method: load.method };
}

type Readings = NonNullable<ReturnType<typeof resultLead>>;

/** Keep this count beside the request label. The two output rates have different units. */
function RequestGrid({ count, total }: { count: number; total: number }) {
  const columns = Math.min(total, 12);
  const rows = Math.ceil(total / columns);
  return (
    <svg
      aria-hidden
      width={columns * 4}
      height={rows * 4}
      viewBox={`0 0 ${columns * 4} ${rows * 4}`}
      className="shrink-0 text-brand-fill max-[23rem]:hidden"
    >
      {Array.from({ length: total }, (_, index) => (
        <g
          key={index}
          transform={`translate(${(index % columns) * 4} ${Math.floor(index / columns) * 4})`}
        >
          <rect width="3" height="3" fill="var(--border)" />
          {index < count && <path d="M0 0h3v3H0z" fill="currentColor" />}
        </g>
      ))}
    </svg>
  );
}

export function NewsResultLead({ data, locale }: { data: Readings; locale: Locale }) {
  const t = STRINGS[locale];
  return (
    <dl
      data-testid="news-lead-results"
      className="divide-y divide-border border-y border-border tabular-nums"
    >
      {[
        {
          count: data.requests,
          metric: t.throughput,
          value: data.throughput,
          unit: t.throughputUnit,
        },
        { count: 1, metric: t.speed, value: data.speed, unit: 'tok/s/user' },
      ].map(({ count, metric, value, unit }) => (
        <div key={metric} className="flex items-center justify-between gap-3 py-3 sm:py-4">
          <dt className="flex min-w-0 items-center gap-3 sm:gap-5">
            <RequestGrid count={count} total={data.requests} />
            <span>
              <span className="block text-sm font-semibold sm:text-base">{metric}</span>
              <span className="sr-only"> · </span>
              <span className="block text-xs text-muted-foreground sm:text-sm">
                {t.requests(count)}
              </span>
            </span>
          </dt>
          <dd className="grid shrink-0 items-baseline text-right sm:grid-cols-[auto_9rem] sm:gap-x-3">
            <span className="text-title leading-none font-semibold sm:text-3xl">{value}</span>
            <span className="mt-1 text-xs text-muted-foreground sm:mt-0 sm:text-left sm:text-sm">
              {unit}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
