'use client';

import { EyeOff } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Button } from '@/components/ui/button';
import { InfoHelp } from '@/components/ui/option-info';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/shared/utils';
import type { BlindVote, blindTally } from './blind-ab';

const STRINGS = {
  en: {
    blind: 'Blind',
    leave: 'Leave blind',
    help: 'Hides which configuration is on which side and shuffles the sides for every prompt. Play the pair, then answer; the answer shows which side was which. Difference is off until then, because it shows what the eye cannot see. The tally is your own preference on this screen, not a measurement of quality. Each answer is collected as an anonymous usage event.',
    needsBoth: 'A blind comparison needs a clip on both sides.',
    better: (side: string) => `${side} is better`,
    none: 'No visible difference',
    answered: (n: number, total: number) => `${n} of ${total} answered`,
    count: (name: string, n: number) => `${name} ${n}`,
    noneCount: (n: number) => `no difference ${n}`,
    list: (head: string, counts: string[]) => `${head}: ${counts.join(', ')}`,
    pick: (name: string) => `Your pick: ${name}`,
    pickNone: 'Your pick: no visible difference',
    next: 'Next unanswered',
  },
  zh: {
    blind: '盲测',
    leave: '退出盲测',
    help: '不显示两侧各是哪个配置，每条 prompt 的左右位置随机决定。播放后作答，作答后才揭晓两侧的配置。作答前“差异”视图不可用，因为它显示的是肉眼看不出的差别。统计只代表你本人在这块屏幕上的偏好，不是对画质的测量。每次作答会作为一条匿名使用事件上报。',
    needsBoth: '盲测需要两侧都有视频。',
    better: (side: string) => `${side} 更好`,
    none: '看不出差异',
    answered: (n: number, total: number) => `已答 ${n} / ${total}`,
    count: (name: string, n: number) => `${name} ${n} 次`,
    noneCount: (n: number) => `看不出差异 ${n} 次`,
    list: (head: string, counts: string[]) => `${head}：${counts.join('，')}`,
    pick: (name: string) => `你的选择：${name}`,
    pickNone: '你的选择：看不出差异',
    next: '下一条未答',
  },
};

/** The control that starts a blind run, or leaves the one running. */
export function BlindButton({
  on = false,
  available,
  onToggle,
}: {
  on?: boolean;
  /** Whether any prompt has a clip on both sides. */
  available: boolean;
  onToggle: () => void;
}) {
  const s = STRINGS[useLocale()];
  return (
    <Button
      data-testid="video-blind-toggle"
      variant="outline"
      size="sm"
      // Not `disabled`, which would also keep the pointer from reading why.
      aria-disabled={!available || undefined}
      title={available ? s.help : s.needsBoth}
      className={cn(!available && 'opacity-60')}
      onClick={() => available && onToggle()}
    >
      <EyeOff aria-hidden="true" />
      {on ? s.leave : s.blind}
    </Button>
  );
}

/** A running blind run in place of the Compare row: the way out, what it is, and the tally. */
export function BlindBar({
  tally,
  names,
  onLeave,
  style,
}: {
  tally: ReturnType<typeof blindTally>;
  /** Each side's configuration by stage role, which the tally names once it has an answer. */
  names: Record<'a' | 'b', string>;
  onLeave: () => void;
  style: CSSProperties;
}) {
  const s = STRINGS[useLocale()];
  const head = s.answered(tally.answered, tally.total);
  return (
    <div
      data-testid="video-blind-bar"
      className="mx-auto flex w-full flex-wrap items-center gap-2 max-md:order-1"
      style={style}
    >
      <BlindButton on available onToggle={onLeave} />
      <InfoHelp label={s.blind} value="blind" triggerTestId="video-blind-help" align="start">
        {s.help}
      </InfoHelp>
      <p role="status" data-testid="video-blind-tally" className="text-sm text-muted-foreground">
        {tally.answered > 0
          ? s.list(head, [
              s.count(names.b, tally.b),
              s.count(names.a, tally.a),
              s.noneCount(tally.none),
            ])
          : head}
      </p>
    </div>
  );
}

/** Under the transport: the three answers, then the viewer's pick once the prompt is answered. */
export function BlindAnswer({
  vote,
  judgeable,
  names,
  onAnswer,
  onNext,
  style,
}: {
  /** Undefined until the shown prompt is answered. */
  vote: BlindVote | undefined;
  /** Whether both sides have a clip of the shown prompt. */
  judgeable: boolean;
  names: Record<'a' | 'b', string>;
  /** The side picked, or null for no visible difference. */
  onAnswer: (side: 'left' | 'right' | null) => void;
  /** Shows the next unanswered prompt; undefined with none left. */
  onNext: (() => void) | undefined;
  style: CSSProperties;
}) {
  const s = STRINGS[useLocale()];
  return (
    <div
      data-testid="video-blind-answer"
      className="mx-auto flex w-full flex-wrap items-center gap-2"
      style={style}
    >
      {vote === undefined && judgeable ? (
        (
          [
            ['left', s.better('A')],
            ['right', s.better('B')],
            [null, s.none],
          ] as const
        ).map(([side, label]) => (
          <Button
            key={label}
            data-testid={`video-blind-answer-${side ?? 'none'}`}
            variant="outline"
            size="sm"
            // A phone fits A and B on one line and gives the third answer the next.
            className={side ? 'max-md:flex-1' : 'max-md:basis-full'}
            onClick={() => onAnswer(side)}
          >
            {label}
          </Button>
        ))
      ) : (
        <>
          <p data-testid="video-blind-pick" className="text-sm">
            {vote === undefined ? s.needsBoth : vote === 'none' ? s.pickNone : s.pick(names[vote])}
          </p>
          {onNext && (
            <Button data-testid="video-blind-next" variant="outline" size="sm" onClick={onNext}>
              {s.next}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
