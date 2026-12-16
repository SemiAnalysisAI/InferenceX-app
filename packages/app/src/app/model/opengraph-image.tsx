import { renderSocialCard, size } from '@/lib/seo/og-image-render';

export const alt = 'InferenceX Model Architectures';
export { size };
export const contentType = 'image/png';

export default function OgImage() {
  return renderSocialCard({ art: 'model', title: 'Model Architectures', locale: 'en' });
}
