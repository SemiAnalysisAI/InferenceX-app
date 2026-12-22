'use client';

import { useMemo } from 'react';

import {
  useInferenceActions,
  useInferenceData,
  useInferenceFilters,
} from '@/components/inference/InferenceContext';
import { Button } from '@/components/ui/button';
import { useAvailability } from '@/hooks/api/use-availability';
import { track } from '@/lib/analytics/analytics';
import { getModelLabel, scenarioKind, type Model } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';

import type { PowerXRole } from './powerx-role';
import { modelsWithRoleData } from './powerx-role-availability';

const STRINGS = {
  en: {
    message: (model: string) =>
      `No prefill/decode split for ${model} in this scenario: every result runs aggregated.`,
    showingAll: (message: string) => `${message} Showing All GPUs.`,
    existsOn: 'Prefill/decode data exists on',
    switchTo: (model: string) => `Switch to ${model}`,
    video: (model: string) =>
      `${model} has no prefill/decode roles: every GPU of a video run generates the clip.`,
  },
  zh: {
    message: (model: string) => `${model} 在此场景下没有预填充/解码拆分：所有结果均为聚合式部署。`,
    showingAll: (message: string) => `${message}当前显示全部 GPU。`,
    existsOn: '以下模型有预填充/解码数据：',
    switchTo: (model: string) => `切换到 ${model}`,
    video: (model: string) => `${model} 没有预填充/解码角色：视频运行中的每块 GPU 都参与生成视频。`,
  },
} as const;

/**
 * Under the GPU role control when the selection has no prefill/decode data, so its role
 * options are off: why, that a picked role draws All GPUs until then, and the models with
 * prefill/decode results for the same scenario, one click away.
 */
export function PowerXRoleNoData({ role }: { role: PowerXRole }) {
  const t = STRINGS[useLocale()];
  const { selectedModel, selectedScenario, selectedPrecisions } = useInferenceFilters();
  const { availableModels } = useInferenceData();
  const { setSelectedModel } = useInferenceActions();
  const { data: availability } = useAvailability();
  const alternatives = useMemo(
    () =>
      modelsWithRoleData(
        availability,
        { sequence: selectedScenario, precisions: selectedPrecisions },
        availableModels,
      ).filter((model) => model !== selectedModel),
    [availability, selectedScenario, selectedPrecisions, availableModels, selectedModel],
  );
  const pick = (model: string) => {
    track('powerx_role_nodata_model_selected', { role, from: selectedModel, model });
    setSelectedModel(model as Model);
  };
  const modelLabel = getModelLabel(selectedModel as Model);
  const message =
    scenarioKind(selectedScenario) === 'video' ? t.video(modelLabel) : t.message(modelLabel);
  return (
    <div
      role="status"
      data-testid="powerx-role-no-data"
      className="flex min-w-0 flex-col gap-1.5 text-xs text-muted-foreground"
    >
      <p>{role === 'all' ? message : t.showingAll(message)}</p>
      {alternatives.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
          <span>{t.existsOn}</span>
          {alternatives.map((model) => {
            const label = getModelLabel(model as Model);
            return (
              <Button
                key={model}
                type="button"
                variant="outline"
                size="xs"
                aria-label={t.switchTo(label)}
                data-testid="powerx-role-no-data-model"
                data-model={model}
                onClick={() => pick(model)}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
