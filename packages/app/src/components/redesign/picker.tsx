'use client';

import { Layers } from 'lucide-react';

import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';
import { designs, type Design } from './registry';

export function DesignPicker({ design }: { design: Design }) {
  const locale = useLocale();
  return (
    <label className="ix-picker">
      <Layers aria-hidden size={16} />
      {design}
      <select
        aria-label={locale === 'zh' ? '界面方案' : 'Design preview'}
        value={design}
        onChange={(event) => {
          const url = new URL(window.location.href);
          url.searchParams.set('uiv', event.target.value);
          track('design_preview_changed', { target: event.target.value });
          window.location.assign(url);
        }}
      >
        <option value="0">{locale === 'zh' ? '原版' : 'Current site'}</option>
        {Object.entries(designs).map(([id, name]) => (
          <option key={id} value={id}>
            {id} · {name[locale]}
          </option>
        ))}
      </select>
    </label>
  );
}
