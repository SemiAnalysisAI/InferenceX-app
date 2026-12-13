/** Helpers shared by the Huawei uBenchX suites. */
export { chooseOption, dismissStarModal } from '../ubenchx-trainium3/common';

export const huaweiPath = (slug: string, locale: 'en' | 'zh' = 'en') =>
  `${locale === 'zh' ? '/zh' : ''}/ubx/huawei/${slug}`;

export const huaweiApi = (slug: string) => `/api/v1/views/ubenchx?hardware=huawei&test=${slug}`;
