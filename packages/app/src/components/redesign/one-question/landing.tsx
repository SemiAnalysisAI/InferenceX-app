'use client';

import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';

import { InferenceProvider, useInferenceActions } from '@/components/inference/InferenceContext';
import InferenceChartDisplay from '@/components/inference/ui/ChartDisplay';
import ChartControls from '@/components/inference/ui/ChartControls';
import { LandingPageAnalytics } from '@/components/landing/landing-analytics';
import { EphemeralUrlStateContext } from '@/hooks/useUrlState';
import { track } from '@/lib/analytics/analytics';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS } from '@/lib/news/news';
import { formatQuestionNumber, headlineDelta } from '@/lib/redesign/question';
import { DEFAULT_INFERENCE_MODEL_SLUG, getDashboardRoute } from '@/lib/routing/dashboard-routes';
import {
  getInferenceModelBySlug,
  inferenceModelPath,
  inferenceModelSlugForModel,
} from '@/lib/routing/inference-model-slug';
import { DEFAULT_Y_AXIS_METRIC } from '@/lib/routing/url-state';
import { GlobalFilterProvider } from '@/providers/GlobalFilterContext';
import { UnofficialRunProvider } from '@/providers/unofficial-run-provider';

import type { UivSlotProps } from '../registry';
import {
  QuestionFinePrint,
  QuestionHeadline,
  QuestionLedger,
  QuestionMetricTabs,
} from './chart-question';
import { Proof } from './proof';
import { QuestionProvider, useQuestion } from './question-context';
import { formatDay, OQ, QUESTION_METRICS } from './strings';

function useDashboardHref(locale: Locale): string {
  const question = useQuestion();
  const slug =
    (question && inferenceModelSlugForModel(question.model as never)) ??
    DEFAULT_INFERENCE_MODEL_SLUG;
  const query =
    !question || question.metricKey === DEFAULT_Y_AXIS_METRIC
      ? ''
      : `?i_metric=${question.metricKey}`;
  return `${localePath(inferenceModelPath(slug), locale)}${query}`;
}

/** The featured number on its own, for the variant that leads with it. */
function BigNumber({ locale }: { locale: Locale }) {
  const question = useQuestion();
  if (!question?.featured) return <div className="oq-bignum" data-state="loading" aria-hidden />;
  const { featured, metric } = question;
  return (
    <div className="oq-bignum" data-testid="oq-bignum" aria-hidden>
      <span className="oq-bignum-value">
        {metric?.prefix}
        {formatQuestionNumber(featured.best, locale)}
      </span>
      {metric && <span className="oq-bignum-unit">{metric.unit[locale]}</span>}
      <span className="oq-bignum-name">{question.label(featured.hwKey)}</span>
    </div>
  );
}

/** Six questions, each printing its answer from the data the chart has loaded. */
function QuestionCards({ locale }: { locale: Locale }) {
  const question = useQuestion();
  const { setSelectedYAxisMetric } = useInferenceActions();
  const dashboardHref = useDashboardHref(locale);
  const t = OQ[locale];
  const latest = useMemo(() => getAllNews()[0], []);
  if (!question) return null;
  const latestDelta = latest ? headlineDelta(latest[locale].title) : null;
  return (
    <ul className="oq-cards" data-testid="oq-question-cards">
      {QUESTION_METRICS.map((metric) => {
        const [leader] = question.answerFor(metric.key).chips;
        const active = metric.key === question.metricKey;
        return (
          <li key={metric.key}>
            <button
              type="button"
              className="oq-card"
              aria-pressed={active}
              data-testid={`oq-card-${metric.key}`}
              onClick={() => {
                track('uiv_question_card_selected', { metric: metric.key });
                setSelectedYAxisMetric(metric.key);
                // The cards can sit below the chart they change: bring the answer back into view.
                const answer = document.querySelector('[data-testid="oq-answer"]');
                if (answer && answer.getBoundingClientRect().top < 0) {
                  answer.scrollIntoView({ block: 'start' });
                }
              }}
            >
              <span className="oq-card-question">{metric.question[locale]}</span>
              {leader ? (
                <>
                  <span className="oq-card-value">
                    {metric.prefix}
                    {formatQuestionNumber(leader.best, locale)}
                    <small>{metric.unit[locale]}</small>
                  </span>
                  <span className="oq-card-answer">{question.label(leader.hwKey)}</span>
                </>
              ) : (
                <span className="oq-card-answer" data-state="loading">
                  {question.loading ? t.loading : t.noData}
                </span>
              )}
            </button>
          </li>
        );
      })}
      <li>
        <Link
          href={dashboardHref}
          prefetch={false}
          className="oq-card"
          data-testid="oq-card-setups"
        >
          <span className="oq-card-question">{t.setupsTested}</span>
          <span className="oq-card-value">
            {question.setupCount > 0 ? question.setupCount : ''}
            <small>
              {question.setupCount > 0
                ? t
                    .setupsAnswer(question.setupCount, question.answer.chips.length)
                    .replace(/^\d+\s*/u, '')
                : t.loading}
            </small>
          </span>
          <span className="oq-card-answer">
            {t.setupsCta}
            <ArrowRight aria-hidden className="size-3.5" />
          </span>
        </Link>
      </li>
      {latest && (
        <li>
          <Link
            href={localePath(`/news/${latest.id}`, locale)}
            prefetch={false}
            className="oq-card"
            data-testid="oq-card-latest"
          >
            <span className="oq-card-question">{t.lastChange}</span>
            <span className="oq-card-value">
              {latestDelta ?? formatDay(latest.date, locale, false)}
              <small>
                {latestDelta
                  ? formatDay(latest.date, locale, false)
                  : NEWS_TAGS[latest.tag][locale]}
              </small>
            </span>
            <span className="oq-card-answer oq-clamp">{latest[locale].title}</span>
          </Link>
        </li>
      )}
    </ul>
  );
}

function Answer({ locale }: { locale: Locale }) {
  const question = useQuestion();
  const dashboardHref = useDashboardHref(locale);
  const t = OQ[locale];
  return (
    <section className="oq-answer" data-testid="oq-answer">
      <div className="oq-answer-head">
        {question?.metric && <p className="oq-kicker">{question.metric.question[locale]}</p>}
        <BigNumber locale={locale} />
        <QuestionHeadline />
        <QuestionFinePrint />
      </div>
      <div className="oq-answer-controls oq-filterbar" data-testid="oq-answer-controls">
        <ChartControls layout="bar" />
        <QuestionMetricTabs />
        <Link href={dashboardHref} prefetch={false} className="oq-settings-button oq-open-full">
          {t.openDashboard}
          <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      </div>
      <div className="oq-answer-chart" data-testid="oq-answer-chart">
        <InferenceChartDisplay embedded headerLevel="card" />
      </div>
      <QuestionCards locale={locale} />
      <QuestionLedger limit={8} className="oq-answer-ledger" />
    </section>
  );
}

/** The latest dated changes, each with the delta its headline states. */
function Changes({ locale }: { locale: Locale }) {
  const t = OQ[locale];
  const entries = useMemo(() => getAllNews().slice(0, 5), []);
  return (
    <section className="oq-changes" data-testid="oq-changes">
      <header className="oq-section-head">
        <h2 className="oq-section-title">{t.whatChanged}</h2>
        <Link href={localePath('/news', locale)} prefetch={false} className="oq-link">
          {t.allChanges}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </header>
      <ol className="oq-change-rows">
        {entries.map((entry) => {
          const delta = headlineDelta(entry[locale].title);
          return (
            <li key={entry.id}>
              <Link
                href={localePath(`/news/${entry.id}`, locale)}
                prefetch={false}
                className="oq-change-row"
              >
                <time dateTime={entry.date}>{formatDay(entry.date, locale, false)}</time>
                <span className="oq-delta" data-empty={delta ? undefined : ''}>
                  {delta ?? NEWS_TAGS[entry.tag][locale]}
                </span>
                <span className="oq-change-title">{entry[locale].title}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const TOOLS: readonly {
  href: string;
  title: Record<Locale, string>;
  note: Record<Locale, string>;
}[] = [
  {
    href: '/compare',
    title: { en: 'Compare two chips', zh: '对比两款芯片' },
    note: { en: 'Side by side on one model', zh: '同一模型下并排比较' },
  },
  {
    href: '/rankings',
    title: { en: 'GPU Rankings', zh: 'GPU 排名' },
    note: { en: 'Every chip, ranked by model', zh: '按模型为每款芯片排名' },
  },
  {
    href: getDashboardRoute('calculator').path,
    title: { en: 'TCO Calculator', zh: 'TCO 计算器' },
    note: { en: 'Put your own costs in', zh: '填入你自己的成本' },
  },
  {
    href: '/compare-per-dollar',
    title: { en: 'Performance per Dollar', zh: '每美元性能' },
    note: { en: 'Throughput against price', zh: '吞吐量与价格的比值' },
  },
  {
    href: '/hardware',
    title: { en: 'Hardware', zh: '硬件' },
    note: { en: 'Results for each accelerator', zh: '每款加速器的结果' },
  },
  {
    href: '/infx/agentx/methodology',
    title: { en: 'Methods', zh: '方法' },
    note: { en: 'How AgentX runs are measured', zh: 'AgentX 的测试方式' },
  },
];

function Tools({ locale }: { locale: Locale }) {
  return (
    <section className="oq-tools" data-testid="oq-tools">
      <h2 className="oq-section-title">{OQ[locale].tools}</h2>
      <ul>
        {TOOLS.map((tool) => (
          <li key={tool.href}>
            <Link href={localePath(tool.href, locale)} prefetch={false} className="oq-tool">
              <span className="oq-tool-title">
                {tool.title[locale]}
                <ArrowRight aria-hidden className="size-4" />
              </span>
              <span className="oq-tool-note">{tool.note[locale]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Home: a question, its answer as a sentence with real numbers, and the live chart behind it. */
export function Landing({ locale }: UivSlotProps) {
  const model = getInferenceModelBySlug(DEFAULT_INFERENCE_MODEL_SLUG)?.model;
  return (
    <main className="oq-landing" data-testid="oq-landing">
      <LandingPageAnalytics />
      <div className="container mx-auto flex flex-col gap-6 px-4 pb-12 lg:px-8">
        <EphemeralUrlStateContext.Provider value={true}>
          <UnofficialRunProvider showBanner={false}>
            <GlobalFilterProvider initialModel={model}>
              <InferenceProvider activeTab="inference" quietEngineResolution>
                <QuestionProvider>
                  <Answer locale={locale} />
                </QuestionProvider>
              </InferenceProvider>
            </GlobalFilterProvider>
          </UnofficialRunProvider>
        </EphemeralUrlStateContext.Provider>
        <Proof locale={locale} />
        <div className="oq-below">
          <Changes locale={locale} />
          <Tools locale={locale} />
        </div>
      </div>
    </main>
  );
}
