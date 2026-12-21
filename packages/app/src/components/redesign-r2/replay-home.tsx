'use client';

import { ArrowRight, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { NewsChart } from '@/components/news/news-chart';
import { NewsAbout } from '@/components/news/news-about';
import type { Model } from '@/lib/catalog/data-mappings';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';

import { replayComparisonHref, type ReplayEntry, type ReplayQuestion } from './replay-data';
import { useReplayVariant } from './variant';

const COPY = {
  en: {
    eyebrow: 'Benchmark Replay',
    title: 'Replay a published result.',
    intro:
      'Choose a dated comparison. Inspect its measured curve, then trace it to the published run.',
    index: 'Result index',
    openStory: 'Read the result',
    published: 'Exact published comparison',
    speed: 'Throughput at same user speed',
    e2e: 'Same session comparison',
    cost: 'Cost at same user speed',
    power: 'Throughput per MW',
    before: 'Before',
    after: 'After',
    systems: 'Plotted systems',
    tasks: 'Start with a question',
    tasksItems: [
      ['Which chip is fastest?', '/infx/inference/deepseek-v41-flash'],
      ['What gives the best value?', '/compare-per-dollar'],
      ['How do GPUs rank?', '/rankings'],
      ['What will my cluster cost?', '/infx/calculator'],
    ],
  },
  zh: {
    eyebrow: '基准回放',
    title: '回放一项已发布的结果。',
    intro: '选择一个带日期的对比，检查其实测曲线，再追溯到已发布的运行记录。',
    index: '结果索引',
    openStory: '阅读结果',
    published: '精确的已发布对比',
    speed: '相同单用户速度下的吞吐量',
    e2e: '相同会话对比',
    cost: '相同单用户速度下的成本',
    power: '每兆瓦吞吐量',
    before: '之前',
    after: '之后',
    systems: '图中系统',
    tasks: '从问题开始',
    tasksItems: [
      ['哪款芯片最快？', '/infx/inference/deepseek-v41-flash'],
      ['哪项配置性价比最高？', '/compare-per-dollar'],
      ['GPU 如何排名？', '/rankings'],
      ['我的集群成本是多少？', '/infx/calculator'],
    ],
  },
} as const;

type Question = ReplayQuestion;

export function ReplayHomeGate({ entries }: { entries: ReplayEntry[] }) {
  const variant = useReplayVariant();
  return variant ? <ReplayHome entries={entries} /> : null;
}

export function ReplayHome({ entries }: { entries: ReplayEntry[] }) {
  const locale = useLocale();
  const t = COPY[locale];
  const [selectedId, setSelectedId] = useState(entries[0]?.id ?? '');
  const [question, setQuestion] = useState<Question>('speed');
  const selected = useMemo(
    () => entries.find((entry) => entry.id === selectedId) ?? entries[0],
    [entries, selectedId],
  );

  useEffect(() => {
    const syncFromUrl = () => {
      const id = new URLSearchParams(window.location.hash.slice(1)).get('replay');
      if (id && entries.some((entry) => entry.id === id)) setSelectedId(id);
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [entries]);

  if (!selected) return null;
  const href = replayComparisonHref(selected, question, locale);
  const choose = (id: string) => {
    setSelectedId(id);
    const url = new URL(window.location.href);
    url.hash = `replay=${id}`;
    window.history.pushState(null, '', url);
    track('replay_result_selected', { result: id });
  };
  const questions: { key: Question; label: string }[] = [
    { key: 'speed', label: t.speed },
    { key: 'e2e', label: t.e2e },
    { key: 'cost', label: t.cost },
    { key: 'power', label: t.power },
  ];

  return (
    <div className="r2-home">
      <div className="container">
        <header className="r2-home-heading">
          <div>
            <p className="r2-eyebrow">InferenceX / {t.eyebrow}</p>
            <h1>{t.title}</h1>
          </div>
          <p>{t.intro}</p>
        </header>
        <div className="r2-replay-layout">
          <aside className="r2-result-index">
            <h2>{t.index}</h2>
            <ol>
              {entries.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    aria-pressed={entry.id === selected.id}
                    onClick={() => choose(entry.id)}
                  >
                    <time dateTime={entry.date}>{entry.date}</time>
                    <span>{entry.title}</span>
                    <small>
                      {entry.tag} · {entry.precision.toUpperCase()}
                    </small>
                  </button>
                </li>
              ))}
            </ol>
          </aside>
          <section className="r2-replay-stage" data-testid="replay-home-chart">
            <header className="r2-stage-heading">
              <div>
                <span className="r2-stage-tag">{selected.tag}</span>
                <h2>{selected.title}</h2>
              </div>
              <Link href={selected.storyHref} className="r2-text-link">
                {t.openStory} <ArrowRight aria-hidden />
              </Link>
            </header>
            <div className="r2-question-tabs" role="group" aria-label={t.eyebrow}>
              {questions.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={question === item.key}
                  onClick={() => {
                    setQuestion(item.key);
                    track('replay_question_changed', { question: item.key });
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="r2-run-change">
              <span>
                <small>{t.before}</small>
                {selected.before ?? selected.date}
              </span>
              <ArrowRight aria-hidden />
              <span>
                <small>{t.after}</small>
                {selected.after ?? selected.date}
              </span>
              <span className="r2-run-systems">
                <small>{t.systems}</small>
                {selected.systems.slice(0, 5).join(' · ')}
              </span>
            </div>
            <Link href={selected.href} className="r2-exact-home">
              {t.published} <ExternalLink aria-hidden />
            </Link>
            <NewsChart
              key={`${selected.id}-${question}`}
              model={selected.model as Model}
              caption={selected.summary}
              summary=""
              locale={locale}
              href={href}
            />
          </section>
        </div>
        <section className="r2-task-links">
          <h2>{t.tasks}</h2>
          <div>
            {t.tasksItems.map(([label, hrefValue]) => (
              <Link key={hrefValue} href={localePath(hrefValue, locale)}>
                {label} <ArrowRight aria-hidden />
              </Link>
            ))}
          </div>
        </section>
      </div>
      <div className="r2-home-proof container">
        <NewsAbout locale={locale} />
      </div>
      <div className="container r2-home-footnote">
        <Link href={localePath('/news', locale)} className="r2-text-link">
          {locale === 'zh' ? '查看完整更新记录' : 'View the complete record'}{' '}
          <ExternalLink aria-hidden />
        </Link>
      </div>
    </div>
  );
}
