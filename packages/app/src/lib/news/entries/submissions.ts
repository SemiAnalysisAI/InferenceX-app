import type { NewsCopy, NewsEntry, NewsTag } from '../news';
import { NEWS_ENGINES, newsFacets } from '../news-facets';
import { LOGO } from './logos';
import { PREVIEW_SUBMISSIONS } from './preview-submissions';
import { SUBMISSION_ENGINES, SUBMISSION_HARDWARE, type Submission } from './submission-systems';
import { TILERT_SUBMISSIONS } from './tilert-submissions';

interface SubmissionText {
  name: string;
  hardware: string;
  /** `at 8K/1K in FP8` or `on the agentic workload in FP4`. */
  detailEn: string;
  /** `8K/1K，FP8` or `智能体负载，FP4`. */
  detailZh: string;
  /** `FP4, agentic workload` or `FP8, 8K/1K`. */
  briefEn: string;
  servedEn: string;
  servedZh: string;
  openEn: string;
  openZh: string;
}

interface SubmissionKind {
  tag: NewsTag;
  logo: (submission: Submission) => string;
  id: (submission: Submission, slug: string) => string;
  copy: (text: SubmissionText, first: boolean) => { en: NewsCopy; zh: NewsCopy };
}

const PREVIEW: SubmissionKind = {
  tag: 'preview',
  logo: (submission) => SUBMISSION_HARDWARE[submission.hardware].logo,
  id: (submission, slug) =>
    `${submission.date}-${SUBMISSION_HARDWARE[submission.hardware].slug}-${slug}-preview`,
  copy: (t, first) =>
    first
      ? {
          en: {
            title: `First ${t.hardware} preview on ${t.name}`,
            summary: `The first ${t.hardware} preview submission for ${t.name} runs ${t.detailEn}${t.servedEn}. ${t.openEn}`,
          },
          zh: {
            title: `${t.hardware} 首个 ${t.name} 预览结果`,
            summary: `${t.hardware} 首次提交 ${t.name} 的预览结果（${t.detailZh}${t.servedZh}）。${t.openZh}`,
          },
        }
      : {
          en: {
            title: `New ${t.hardware} preview on ${t.name}`,
            summary: `A new ${t.hardware} preview submission updates ${t.name} ${t.detailEn}${t.servedEn}. ${t.openEn}`,
          },
          zh: {
            title: `${t.hardware} 更新 ${t.name} 预览结果`,
            summary: `${t.hardware} 新提交了 ${t.name} 的预览结果（${t.detailZh}${t.servedZh}）。${t.openZh}`,
          },
        },
};

const TILERT: SubmissionKind = {
  tag: 'results',
  logo: () => LOGO.tilert,
  id: (submission, slug) =>
    `${submission.date}-tilert-${SUBMISSION_HARDWARE[submission.hardware].slug}-${slug}`,
  copy: (t, first) =>
    first
      ? {
          en: {
            title: `First TileRT submission on ${t.hardware} for ${t.name}`,
            summary: `TileRT submitted its first ${t.name} results for ${t.hardware} (${t.briefEn}). ${t.openEn}`,
          },
          zh: {
            title: `TileRT 首次在 ${t.hardware} 上提交 ${t.name}`,
            summary: `TileRT 首次在 ${t.hardware} 上提交 ${t.name} 的结果（${t.detailZh}）。${t.openZh}`,
          },
        }
      : {
          en: {
            title: `New TileRT submission on ${t.hardware} for ${t.name}`,
            summary: `TileRT submitted new ${t.name} results for ${t.hardware} (${t.briefEn}). ${t.openEn}`,
          },
          zh: {
            title: `TileRT 在 ${t.hardware} 上更新 ${t.name} 结果`,
            summary: `TileRT 在 ${t.hardware} 上新提交了 ${t.name} 的结果（${t.detailZh}）。${t.openZh}`,
          },
        },
};

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-|-$/gu, '');
}

function formatDate(date: string, locale: 'en-US' | 'zh-CN'): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function openText(submission: Submission): { en: string; zh: string } {
  if (!submission.previous) {
    return {
      en: 'It opens the dashboard as of that day, next to every system with comparable results then.',
      zh: '点击可查看当日的仪表板，并与当时所有具备可比结果的系统对比。',
    };
  }
  const en = formatDate(submission.previous, 'en-US');
  const zh = formatDate(submission.previous, 'zh-CN');
  const engine = submission.previousFramework && SUBMISSION_ENGINES[submission.previousFramework];
  return engine
    ? {
        en: `It is compared with the previous submission from ${en}, which ran ${engine.en}.`,
        zh: `点击可与 ${zh} 使用 ${engine.zh} 的上一次提交对比。`,
      }
    : {
        en: `It is compared with the previous submission from ${en}.`,
        zh: `点击可与 ${zh} 的上一次提交对比。`,
      };
}

function submissionEntry(submission: Submission, kind: SubmissionKind): NewsEntry {
  const engines = submission.frameworks.flatMap((framework) => SUBMISSION_ENGINES[framework] ?? []);
  const precision = submission.precision.toUpperCase().replaceAll(',', '/');
  const sequence = submission.sequence?.toUpperCase();
  const open = openText(submission);
  const { en, zh } = kind.copy(
    {
      name: submission.name,
      hardware: SUBMISSION_HARDWARE[submission.hardware].name,
      detailEn: sequence
        ? `at ${sequence} in ${precision}`
        : `on the agentic workload in ${precision}`,
      detailZh: `${sequence ?? '智能体负载'}，${precision}`,
      briefEn: `${precision}, ${sequence ?? 'agentic workload'}`,
      servedEn:
        engines.length > 0 ? `, served with ${engines.map((engine) => engine.en).join(', ')}` : '',
      servedZh:
        engines.length > 0 ? `，使用 ${engines.map((engine) => engine.zh).join('、')} 部署` : '',
      openEn: open.en,
      openZh: open.zh,
    },
    submission.first === true,
  );
  const system = `${submission.hardware}_${submission.frameworks[0]}`;
  const view = {
    model: submission.model,
    sequence: submission.sequence,
    engine: submission.engine,
  };
  const link: Pick<NewsEntry, 'compare' | 'snapshot'> = submission.previous
    ? {
        compare: {
          ...view,
          precision: submission.precision,
          gpus: submission.previousFramework
            ? [system, `${submission.hardware}_${submission.previousFramework}`]
            : [system],
          before: submission.previous,
          after: submission.date,
        },
      }
    : {
        snapshot: {
          ...view,
          precision: [submission.precision, submission.comparablePrecision]
            .filter(Boolean)
            .join(','),
          system,
          pinned: submission.pinned,
          spec: submission.spec,
          date: submission.date,
        },
      };
  const entry: NewsEntry = {
    id: kind.id(submission, slugify(submission.name)),
    date: submission.date,
    publishedAt: submission.publishedAt,
    tag: kind.tag,
    logo: kind.logo(submission),
    ...link,
    en,
    zh,
  };
  if (kind === PREVIEW && submission.hardware === 'vr200') {
    const [engine, other] = newsFacets(entry).engines;
    if (!other && (engine === 'vllm' || engine === 'sglang' || engine === 'tokenspeed')) {
      const label = NEWS_ENGINES[engine];
      const hardware = SUBMISSION_HARDWARE[submission.hardware].name;
      en.title = `${submission.first ? 'First' : 'New'} ${label} ${hardware} preview on ${submission.name}`;
      zh.title = `${label} 在 ${hardware} 上运行 ${submission.name} 的${submission.first ? '首批' : '新'}预览结果`;
    }
  }
  return entry;
}

export const NEWS_SUBMISSIONS: readonly NewsEntry[] = [
  ...PREVIEW_SUBMISSIONS.map((submission) => submissionEntry(submission, PREVIEW)),
  ...TILERT_SUBMISSIONS.map((submission) => submissionEntry(submission, TILERT)),
];
