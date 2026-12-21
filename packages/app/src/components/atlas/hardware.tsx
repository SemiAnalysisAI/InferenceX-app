'use client';

import { useEffect, useRef } from 'react';
import type { Locale } from '@/lib/i18n/i18n';
import { scoreWinner } from './selection';
import { useAtlas } from './use-atlas';

export function ScorecardKey({ locale }: { locale: Locale }) {
  const atlas = useAtlas();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const main = ref.current?.closest('main');
    if (!main || !atlas) return;
    const marked: HTMLElement[] = [];
    for (const table of main.querySelectorAll<HTMLTableElement>(
      '[data-testid="hardware-article"] table',
    )) {
      const header = table.tHead?.rows[0];
      if (
        header?.cells[0]?.textContent.trim() !== 'tok/s/user' ||
        !header.cells[2]?.textContent.includes('GB300')
      )
        continue;
      table.dataset.atlasScore = '';
      marked.push(table);
      for (const row of table.tBodies[0].rows) {
        if (row.cells.length < 3) continue;
        const best = scoreWinner(row.cells[1].textContent, row.cells[2].textContent);
        if (best) {
          row.cells[best].dataset.atlasScore = '';
          marked.push(row.cells[best]);
        }
      }
    }
    ref.current?.toggleAttribute('hidden', marked.length === 0);
    return () => {
      for (const node of marked) delete node.dataset.atlasScore;
    };
  }, [atlas]);
  if (!atlas) return null;
  return (
    <div ref={ref} className="atlas-score-key">
      <b>{locale === 'zh' ? '测试对比' : 'Scorecard'}</b>
      {locale === 'zh'
        ? '同一交互速度下，底色标出每美元 token 数更高的系统。两种价格下结果不一致时不标注。'
        : 'Shading marks more tokens per dollar at the same speed. Split results at different prices stay unshaded.'}
    </div>
  );
}
