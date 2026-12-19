'use client';

import { SITE_URL } from '@semianalysisai/inferencex-constants';
import { Bot, Check, Rss } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/analytics';
import { placementFor } from '@/lib/analytics/placement';
import type { Locale } from '@/lib/i18n/i18n';

const FEED_URL = `${SITE_URL}/news/feed.xml`;

const STRINGS = {
  en: {
    copy: 'Copy setup prompt for AI agent',
    compact: 'Copy AI agent prompt',
    label: 'Copy AI agent prompt to subscribe to the InferenceX RSS feed',
    copied: 'Prompt copied',
    failed: 'Copy failed',
    hint: 'Copies a prompt that asks your AI agent to deliver new InferenceX news wherever you want it.',
    prompt: `Subscribe me to InferenceX news.

Feed: ${FEED_URL} (RSS 2.0, newest first). Each item has a title, a summary, a publication date, a link to its news page, and a guid that never changes.

Ask me where I want new items delivered, for example a Slack channel, Discord, email or an RSS reader. Then set it up with what that destination supports, such as Slack's /feed subscribe command, a reader subscription, or a small scheduled job that polls the feed and posts each item whose guid it has not seen before. Post every new item once, with its title, summary and link. If the destination supports images, include the thumbnail from the item's media:thumbnail URL in the same post. If the image is missing, send the text alone. Do not post older items unless I ask.`,
  },
  zh: {
    copy: '复制 AI Agent 订阅提示词',
    compact: '复制 AI Agent 提示词',
    label: '复制 AI Agent 提示词：订阅 InferenceX 动态 RSS 订阅源',
    copied: '提示词已复制',
    failed: '复制失败',
    hint: '复制一段提示词，让你的 AI Agent 把 InferenceX 的新动态推送到你指定的地方。',
    prompt: `帮我订阅 InferenceX 动态。

订阅源：${FEED_URL}（RSS 2.0，按时间倒序）。每条动态包含标题、摘要、发布日期、动态详情页链接，以及不会变化的 guid。

先问我希望把新动态推送到哪里，例如 Slack 频道、Discord、邮箱或 RSS 阅读器。然后用该目标支持的方式完成设置，例如 Slack 的 /feed subscribe 命令、阅读器订阅，或一个定时轮询订阅源、推送此前未见过 guid 的条目的小任务。每条新动态只推送一次，附上标题、摘要和链接。如果目标平台支持图片，请用该条动态的 media:thumbnail 中的 URL 获取缩略图，随正文一起发送。没有缩略图时只发送文字。除非我要求，不要推送旧动态。`,
  },
} as const;

export function NewsFeedPromptButton({
  locale,
  compact = false,
}: {
  locale: Locale;
  compact?: boolean;
}) {
  const t = STRINGS[locale];
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const Icon = status === 'copied' ? Check : compact ? Rss : Bot;
  const copy = compact ? t.compact : t.copy;
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      title={compact ? t.label : t.hint}
      aria-label={compact && status === 'idle' ? t.label : undefined}
      className={compact ? 'self-center' : 'self-start'}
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
