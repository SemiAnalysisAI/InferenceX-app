'use client';

import { Bot, Check, Copy, Rss } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';
import { NEWS_FEED_PROMPT } from '@/lib/news/news-feed-prompt';

const STRINGS = {
  en: {
    copy: 'Copy setup prompt for AI agent',
    compact: 'Copy AI agent prompt',
    archive: 'Copy prompt',
    label: 'Copy AI agent prompt to subscribe to the InferenceX RSS feed',
    copied: 'Prompt copied',
    failed: 'Copy failed',
    hint: 'Copies a prompt that asks your AI agent to deliver new InferenceX news wherever you want it.',
    prompt: NEWS_FEED_PROMPT.en,
  },
  zh: {
    copy: '复制 AI Agent 订阅提示词',
    compact: '复制 AI Agent 提示词',
    archive: '复制提示词',
    label: '复制 AI Agent 提示词：订阅 InferenceX 动态 RSS 订阅源',
    copied: '提示词已复制',
    failed: '复制失败',
    hint: '复制一段提示词，让你的 AI Agent 把 InferenceX 的新动态推送到你指定的地方。',
    prompt: NEWS_FEED_PROMPT.zh,
  },
} as const;

export function NewsFeedPromptButton({
  locale,
  compact = false,
  archive = false,
}: {
  locale: Locale;
  compact?: boolean;
  archive?: boolean;
}) {
  const t = STRINGS[locale];
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const Icon = status === 'copied' ? Check : archive ? Copy : compact ? Rss : Bot;
  const copy = archive ? t.archive : compact ? t.compact : t.copy;
  return (
    <Button
      type="button"
      variant={archive ? 'ghost' : 'outline'}
      size="xs"
      title={compact ? t.label : t.hint}
      aria-label={compact && !archive && status === 'idle' ? t.label : undefined}
      aria-description={archive && status === 'idle' ? t.hint : undefined}
      className={
        archive ? 'text-muted-foreground has-[>svg]:px-0' : compact ? 'self-center' : 'self-start'
      }
      data-testid="news-feed-prompt"
      onClick={(event) => {
        const placement = placementFor(event.currentTarget);
        // A missing clipboard throws synchronously; route it into the same failure path.
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(t.prompt))
          .then(
            () => {
              setStatus('copied');
              track('news_feed_prompt_copied', { locale, placement });
            },
            () => {
              setStatus('failed');
              track('news_feed_prompt_copy_failed', { locale, placement });
            },
          );
      }}
    >
      <Icon aria-hidden="true" />
      <span aria-live="polite">
        {status === 'copied' ? t.copied : status === 'failed' ? t.failed : copy}
      </span>
    </Button>
  );
}
