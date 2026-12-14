'use client';

import { useEffect, useState } from 'react';

import { cachedInputPricePerMillion } from '@/components/inference/token-revenue';
import type { TokenRevenuePricing } from '@/components/inference/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

const STRINGS = {
  en: {
    title: 'Set your selling prices',
    description:
      'Changing interactivity doesn’t change token prices. Enter what you charge in USD per million tokens, or skip to keep the current rates.',
    input: 'Input',
    cached: 'Cached input',
    output: 'Output',
    invalid: 'Enter a price greater than zero.',
    apply: 'Apply prices',
    skip: 'Skip',
  },
  zh: {
    title: '设置 token 售价',
    description:
      '调整交互性不会改变 token 价格。请填写每百万 token 的售价（美元），或跳过以沿用当前价格。',
    input: '输入',
    cached: '缓存输入',
    output: '输出',
    invalid: '请输入大于 0 的价格。',
    apply: '应用价格',
    skip: '跳过',
  },
};

const fields = ['input', 'cached', 'output'] as const;
type Field = (typeof fields)[number];

export default function SellingPricePrompt({
  pricing,
  slider,
  storageKey,
  onApply,
  onClose,
}: {
  pricing: TokenRevenuePricing | null;
  slider: HTMLInputElement;
  storageKey: string;
  onApply: (prices: Record<Field, string>) => void;
  onClose: () => void;
}) {
  const t = STRINGS[useLocale()];
  const [failedField, setFailedField] = useState<Field | null>(null);
  // Late catalog prices can fill untouched fields without replacing an edit.
  const [edits, setEdits] = useState<Partial<Record<Field, string>>>({});
  const defaults = {
    input: pricing?.inputPerMillion,
    cached: pricing ? cachedInputPricePerMillion(pricing) : undefined,
    output: pricing?.outputPerMillion,
  };
  const failedValue = failedField ? Number(edits[failedField] ?? defaults[failedField]) : NaN;
  const invalid = Number.isFinite(failedValue) && failedValue > 0 ? null : failedField;
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // The estimator also tracks this visit in memory.
    }
  }, [storageKey]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          track('profit_price_prompt_skipped');
          onClose();
        }
      }}
    >
      <DialogContent
        data-testid="profit-price-prompt"
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto max-sm:p-4 max-sm:[&>button]:size-11 max-sm:[&>button]:right-1 max-sm:[&>button]:top-1"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          slider.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="pr-8">{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const prices = { input: '', cached: '', output: '' };
            for (const field of fields) {
              const el = event.currentTarget.elements.namedItem(field) as HTMLInputElement;
              if (!Number.isFinite(el.valueAsNumber) || el.valueAsNumber <= 0) {
                setFailedField(field);
                el.focus();
                return;
              }
              prices[field] = el.value;
            }
            onApply(prices);
            onClose();
          }}
        >
          {fields.map((field) => (
            <div key={field} className="grid grid-cols-2 items-center gap-2">
              <Label htmlFor={`prompt-${field}`}>{t[field]}</Label>
              <Input
                id={`prompt-${field}`}
                name={field}
                type="number"
                inputMode="decimal"
                required
                step="any"
                value={edits[field] ?? defaults[field] ?? ''}
                aria-invalid={invalid === field}
                aria-describedby={invalid === field ? 'price-prompt-error' : undefined}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setEdits((previous) => ({ ...previous, [field]: value }));
                  if (failedField === field) setFailedField(null);
                }}
              />
              {invalid === field && (
                <p
                  id="price-prompt-error"
                  role="alert"
                  className="col-span-2 text-sm text-destructive"
                >
                  {t.invalid}
                </p>
              )}
            </div>
          ))}
          <div className="mt-1 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                track('profit_price_prompt_skipped');
                onClose();
              }}
            >
              {t.skip}
            </Button>
            <Button type="submit">{t.apply}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
