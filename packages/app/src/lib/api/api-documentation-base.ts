import { DISPLAY_MODEL_TO_DB } from '@semianalysisai/inferencex-constants';

export const API_BASE_URL = 'https://inferencex.semianalysis.com' as const;

export const SUPPORTED_BENCHMARK_MODELS = Object.freeze(
  Object.keys(DISPLAY_MODEL_TO_DB).toSorted(),
);

/** The `model=` forms the benchmark reads and the views API accept (`resolveModelName`). */
export const MODEL_PARAM_FORMS = {
  en: 'Accepts the display name, a DB model key (dsv4, kimik3.1), a dashboard slug (kimi-k31-pro, deepseek-v4) or a retired name (Qwen3.5-397B-A17B, DeepSeek-V4-Pro-0813, Kimi-K2.6, Kimi-K3.1, GLM-5.1, GLM-5.3, MiniMax-M2.7, Llama-3.3-70B-Instruct), case-insensitively; each resolves to the display model that contains it.',
  zh: '接受展示名称、DB 模型键（如 dsv4、kimik3.1）、仪表板 slug（如 kimi-k31-pro、deepseek-v4）或旧名称（Qwen3.5-397B-A17B、DeepSeek-V4-Pro-0813、Kimi-K2.6、Kimi-K3.1、GLM-5.1、GLM-5.3、MiniMax-M2.7、Llama-3.3-70B-Instruct），不区分大小写，均解析为其所属的展示模型。',
} as const;

/** The workload a view answers with when the request names none (`resolveScenarioParam`). */
export const DEFAULT_SCENARIO_NOTE = {
  en: 'Defaults to 8k/1k, or to agentic-traces when the model has AgentX results but fewer than two chips with 8K/1K results. params.scenario returns the workload used.',
  zh: '默认为 8k/1k；若模型有 AgentX 结果，而具备 8K/1K 结果的芯片不足两种，则默认为 agentic-traces。实际使用的工作负载见 params.scenario。',
} as const;

/** The precisions a view answers with when the request names none (`resolveEffectivePrecisions`). */
export const DEFAULT_PRECISIONS_NOTE = {
  en: 'For AgentX on Qwen3.8-Flash-Next, Qwen3.5, GLM-5.2 and GLM-5.3-Flash, the default includes FP4 and FP8 where available. Otherwise the dashboard selects the precision with the most curves, or all precisions if any has fewer than four curves. Explicit selections such as precisions=fp8 override the default.',
  zh: '对于 Qwen3.8-Flash-Next、Qwen3.5、GLM-5.2 和 GLM-5.3-Flash 的 AgentX 数据，默认选中有数据的 FP4 和 FP8。其他情况下默认选择曲线最多的精度；若任一精度的曲线少于 4 条，则选中所有精度。显式指定精度（如 precisions=fp8）可覆盖默认值。',
} as const;

/** How the dashboard projections read a model that groups point releases (`keepLatestReleaseRunPerLine`). */
export const MODEL_RELEASE_LINE_NOTE = {
  en: 'GLM-5.2 and GLM-5.3 are interchangeable releases of one model: a hardware, framework, and precision line that both have run shows only the release that ran there last.',
  zh: 'GLM-5.2 与 GLM-5.3 是同一模型下可互换的小版本（point release）：两者在同一硬件、框架和精度下都有数据时，只显示最近一次运行的那个小版本。',
} as const;
