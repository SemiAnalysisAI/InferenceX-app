import { contentType, renderSocialCard, size } from '@/lib/seo/og-image-render';

export const alt = 'InferenceX Model Architectures';
export { contentType, size };

export default function OgImage() {
  return renderSocialCard({ art: 'model', title: 'Model Architectures', locale: 'en' });
}
