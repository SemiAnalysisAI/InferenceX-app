import {
  AGENTX_ROUTE,
  getDashboardRoute,
  type DashboardRoute,
  type DashboardRouteKey,
} from '@/lib/routing/dashboard-routes';

// Client navigation needs these short labels without the full SEO descriptions.
export const INFERENCE_TITLE = {
  en: 'Agentic Inference Benchmarks',
  zh: '智能体推理基准测试',
} as const;

export const TAB_LABELS_EN: Record<DashboardRouteKey, string> = {
  inference: 'Inference',
  powerx: 'PowerX',
  evaluation: 'Accuracy Evals',
  historical: 'Historical Trends',
  calculator: 'TCO Calculator',
  fleet: 'Fleet Lifecycle',
  'first-token': 'First-Token Limits',
  'cache-reuse': 'Prefix Cache Reuse',
  'profit-estimator': 'Token profit',
  'profit-estimator-per-gigawatt': 'Profit Estimator per GW',
  'gpu-specs': 'Chip Specs',
  submissions: 'Submissions',
  operatorx: 'OperatorX',
  collectivex: 'CollectiveX',
  'agentic-workload-explorer': 'Agentic Workloads',
  'current-inferencex-image': 'Images',
  video: 'VideoGenX',
  feedback: 'Feedback',
};

export const TAB_LABELS_ZH: Record<DashboardRouteKey, string> = {
  powerx: 'PowerX 功耗',
  inference: '推理性能',
  evaluation: '准确率评估',
  historical: '历史趋势',
  calculator: 'TCO 计算器',
  fleet: '集群生命周期',
  'first-token': '首 token 延迟约束',
  'cache-reuse': '前缀缓存复用',
  'profit-estimator': '利润估算',
  'profit-estimator-per-gigawatt': '每吉瓦利润估算',
  'gpu-specs': '芯片规格',
  operatorx: 'OperatorX 算子',
  collectivex: 'CollectiveX 通信',
  'agentic-workload-explorer': '智能体负载',
  submissions: '提交记录',
  'current-inferencex-image': '镜像',
  video: 'VideoGenX 视频',
  feedback: '反馈',
};

export type HeaderNavHref =
  | '/'
  | typeof AGENTX_ROUTE.path
  | Extract<DashboardRoute, { key: 'inference' }>['path']
  | '/ubx'
  | '/news'
  | '/quotes'
  | '/about';

export const NAV_LABELS_ZH: Record<HeaderNavHref, string> = {
  '/': '首页',
  [getDashboardRoute('inference').path]: '仪表板',
  '/ubx': 'UBenchX',
  [AGENTX_ROUTE.path]: 'AgentX',
  '/news': '动态',
  '/quotes': '支持者',
  '/about': '关于',
};
