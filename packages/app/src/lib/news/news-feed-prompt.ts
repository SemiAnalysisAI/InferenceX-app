import { SITE_URL } from '@semianalysisai/inferencex-constants';

export const NEWS_FEED_URL = `${SITE_URL}/news/feed.xml`;

/** The prompt the /news "Copy AI agent prompt" button copies, also written into CSV exports. */
export const NEWS_FEED_PROMPT = {
  en: `Subscribe me to InferenceX news.

Feed: ${NEWS_FEED_URL} (RSS 2.0, newest first). Each item has a title, a summary, a publication date, a link to its news page, and a guid that never changes.

Ask me where I want new items delivered, for example a Slack channel, Discord, email or an RSS reader. Then set it up with what that destination supports, such as Slack's /feed subscribe command, a reader subscription, or a small scheduled job that polls the feed and posts each item whose guid it has not seen before. Post every new item once, with its title, summary and link. If the destination supports images, include the thumbnail from the item's media:thumbnail URL in the same post. If the image is missing, send the text alone. Do not post older items unless I ask.`,
  zh: `帮我订阅 InferenceX 动态。

订阅源：${NEWS_FEED_URL}（RSS 2.0，按时间倒序）。每条动态包含标题、摘要、发布日期、动态详情页链接，以及不会变化的 guid。

先问我希望把新动态推送到哪里，例如 Slack 频道、Discord、邮箱或 RSS 阅读器。然后用该目标支持的方式完成设置，例如 Slack 的 /feed subscribe 命令、阅读器订阅，或一个定时轮询订阅源、推送此前未见过 guid 的条目的小任务。每条新动态只推送一次，附上标题、摘要和链接。如果目标平台支持图片，请用该条动态的 media:thumbnail 中的 URL 获取缩略图，随正文一起发送。没有缩略图时只发送文字。除非我要求，不要推送旧动态。`,
} as const;
