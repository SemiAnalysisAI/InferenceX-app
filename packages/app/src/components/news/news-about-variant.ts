/**
 * Variants of the InferenceX explainer under each news chart, kept side by side for review.
 * `current` is the copy that shipped before the review.
 */
export const NEWS_ABOUT_VARIANTS = [
  'current',
  'stats',
  'quote',
  'wall',
  'steps',
  'read',
  'hero',
] as const;

export type NewsAboutVariant = (typeof NEWS_ABOUT_VARIANTS)[number];

export const NEWS_ABOUT_VARIANT: NewsAboutVariant = 'stats';
