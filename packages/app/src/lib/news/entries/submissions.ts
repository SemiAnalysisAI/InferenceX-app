import type { NewsCopy, NewsEntry, NewsTag } from '../news';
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

function openText(submission: Submission): { en: string; zh: string } {
  if (submission.baseline.length === 0) {
    return { en: 'It opens the dashboard as of that day.', zh: '点击可查看当日的仪表板。' };
  }
  const baselineKey = submission.baseline[0].split('_')[0];
  if (baselineKey === submission.hardware) {
    const { name } = SUBMISSION_HARDWARE[submission.hardware];
    return {
      en: `It opens the dashboard as of that day, next to the other ${name} submissions from the same date.`,
      zh: `点击可查看当日的仪表板，并与同日 ${name} 上的其他提交对比。`,
    };
  }
  const { name } = SUBMISSION_HARDWARE[baselineKey as Submission['hardware']];
  return {
    en: `It opens the dashboard as of that day, next to ${name} from the same date.`,
    zh: `点击可查看当日的仪表板，并与同日的 ${name} 对比。`,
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
  return {
    id: kind.id(submission, slugify(submission.name)),
    date: submission.date,
    tag: kind.tag,
    logo: kind.logo(submission),
    snapshot: {
      model: submission.model,
      sequence: submission.sequence,
      precision: [submission.precision, submission.baselinePrecision].filter(Boolean).join(','),
      gpus: [
        ...submission.frameworks.map((framework) => `${submission.hardware}_${framework}`),
        ...submission.baseline,
      ],
      engine: submission.engine,
      date: submission.date,
    },
    en,
    zh,
  };
}

export const NEWS_SUBMISSIONS: readonly NewsEntry[] = [
  ...PREVIEW_SUBMISSIONS.map((submission) => submissionEntry(submission, PREVIEW)),
  ...TILERT_SUBMISSIONS.map((submission) => submissionEntry(submission, TILERT)),
];
