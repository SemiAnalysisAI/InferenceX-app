import type { Locale } from '@/lib/i18n/i18n';
import type { NewsEntry } from '@/lib/news/news';

const STRINGS = {
  en: {
    throughput: 'Total throughput',
    speed: 'P90 user speed',
    requests: (count: number) => (count === 1 ? '1 request' : `${count} concurrent requests`),
  },
  zh: {
    throughput: '单卡总吞吐量',
    speed: 'P90 单用户速度',
    requests: (count: number) => `${count} 个并发请求`,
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

/** The two grids encode request counts on the same scale, never unlike output units. */
function RequestGrid({ count, total }: { count: number; total: number }) {
  const columns = Math.min(total, 12);
  const rows = Math.ceil(total / columns);
  return (
    <svg viewBox={`0 0 ${columns * 16} ${rows * 13}`} className="my-3 w-full">
      {Array.from({ length: total }, (_, index) => {
        const active = index < count;
        return (
          <g
            key={index}
            transform={`translate(${(index % columns) * 16} ${Math.floor(index / columns) * 13})`}
          >
            <rect
              x="0.5"
              y="0.5"
              width="13"
              height="10"
              rx="1.75"
              fill="currentColor"
              fillOpacity={active ? 1 : 0.045}
              stroke="currentColor"
              strokeOpacity={active ? 1 : 0.18}
              strokeWidth="0.75"
            />
            {active && (
              <path
                d="M2 8.5V2H12M4 8.5V4H12"
                stroke="white"
                strokeOpacity="0.4"
                strokeWidth="0.75"
                fill="none"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function NewsResultLead({ data, locale }: { data: Readings; locale: Locale }) {
  const t = STRINGS[locale];
  return (
    <div
      aria-hidden="true"
      data-testid="news-lead-results"
      className="my-5 grid grid-cols-2 gap-x-5 sm:my-6 sm:gap-x-10"
    >
      {[
        {
          count: data.requests,
          metric: t.throughput,
          value: data.throughput,
          unit: 'tok/s per GPU',
        },
        { count: 1, metric: t.speed, value: data.speed, unit: 'tok/s/user' },
      ].map(({ count, metric, value, unit }) => (
        <div
          key={metric}
          className="row-span-5 grid grid-rows-subgrid"
          style={{ color: count === 1 ? 'var(--ix-series-b)' : 'var(--ix-series-a)' }}
        >
          <div className="text-sm font-semibold text-foreground sm:text-base">{metric}</div>
          <div className="mt-2 text-4xl leading-none font-semibold tracking-heading tabular-nums sm:text-5xl xl:text-6xl">
            {value}
          </div>
          <div className="mt-1.5 text-xs font-medium sm:text-sm">{unit}</div>
          <RequestGrid count={count} total={data.requests} />
          <div className="text-xs font-medium text-muted-foreground tabular-nums sm:text-sm">
            {t.requests(count)}
          </div>
        </div>
      ))}
    </div>
  );
}
