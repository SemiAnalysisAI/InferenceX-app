import type { NewsEntry } from '../news';
import {
  BASELINE_NAMES,
  PREVIEW_ENGINES,
  PREVIEW_HARDWARE,
  PREVIEW_SUBMISSIONS,
  type PreviewSubmission,
} from './preview-submissions';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-|-$/gu, '');
}

function previewEntry(submission: PreviewSubmission): NewsEntry {
  const hardware = PREVIEW_HARDWARE[submission.hardware];
  const { name } = submission;
  const engines = submission.frameworks.flatMap((framework) => PREVIEW_ENGINES[framework] ?? []);
  const precision = submission.precision.toUpperCase().replaceAll(',', '/');
  const sequence = submission.sequence?.toUpperCase();
  const detailEn = sequence
    ? `at ${sequence} in ${precision}`
    : `on the agentic workload in ${precision}`;
  const detailZh = `${sequence ?? '智能体负载'}，${precision}`;
  const servedEn =
    engines.length > 0 ? `, served with ${engines.map((engine) => engine.en).join(', ')}` : '';
  const servedZh =
    engines.length > 0 ? `，使用 ${engines.map((engine) => engine.zh).join('、')} 部署` : '';
  const baseline = BASELINE_NAMES[submission.baseline[0].split('_')[0]];
  return {
    id: `${submission.date}-${hardware.slug}-${slugify(name)}-preview`,
    date: submission.date,
    tag: 'preview',
    logo: hardware.logo,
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
    en: submission.first
      ? {
          title: `First ${hardware.name} preview on ${name}`,
          summary: `The first ${hardware.name} preview submission for ${name} runs ${detailEn}${servedEn}. It opens the dashboard as of that day, next to ${baseline} from the same date.`,
        }
      : {
          title: `New ${hardware.name} preview on ${name}`,
          summary: `A new ${hardware.name} preview submission updates ${name} ${detailEn}${servedEn}. It opens the dashboard as of that day, next to ${baseline} from the same date.`,
        },
    zh: submission.first
      ? {
          title: `${hardware.name} 首个 ${name} 预览结果`,
          summary: `${hardware.name} 首次提交 ${name} 的预览结果（${detailZh}${servedZh}）。点击可查看当日的仪表板，并与同日的 ${baseline} 对比。`,
        }
      : {
          title: `${hardware.name} 更新 ${name} 预览结果`,
          summary: `${hardware.name} 新提交了 ${name} 的预览结果（${detailZh}${servedZh}）。点击可查看当日的仪表板，并与同日的 ${baseline} 对比。`,
        },
  };
}

export const NEWS_PREVIEWS: readonly NewsEntry[] = PREVIEW_SUBMISSIONS.map(previewEntry);
