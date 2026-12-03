'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { useClientRouteSearch } from '@/hooks/useClientSearch';
import { useLocale } from '@/lib/i18n/use-locale';
import { isUnofficialRunParam } from '@/lib/routing/unofficial-run-param';

// Unofficial runs from submissions that were closed for not following the upstream InferenceX
// guidelines. Their overlay links stay public in PR comments, so the dashboard blocks them.
export const CLOSED_SUBMISSION_RUN_IDS: ReadonlySet<string> = new Set(['46496439253']);

export function hasClosedSubmissionRun(search: string): boolean {
  for (const [key, value] of new URLSearchParams(search)) {
    if (!isUnofficialRunParam(key)) continue;
    if (
      value
        .split(',')
        .some((id) => CLOSED_SUBMISSION_RUN_IDS.has(id.trim().replace(/^0+(?=\d)/u, '')))
    )
      return true;
  }
  return false;
}

const MESSAGE = {
  en: 'PR has closed as doesnt follow the agreed upon guidelines of upstream InferenceX',
  zh: '该 PR 已关闭，因其未遵循上游 InferenceX 的既定规范',
} as const;

/** Full-screen modal with no close control, shown for closed-submission unofficial runs. */
export function ClosedSubmissionModal() {
  const search = useClientRouteSearch();
  const locale = useLocale();
  const blocked = hasClosedSubmissionRun(search);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Make everything behind the modal inert and unscrollable so it cannot be read or operated.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!blocked || !dialog) return;
    const siblings = [...document.body.children].filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && element !== dialog && !element.inert,
    );
    for (const element of siblings) element.inert = true;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.focus();
    return () => {
      for (const element of siblings) element.inert = false;
      document.body.style.overflow = overflow;
    };
  }, [blocked]);

  if (!blocked) return null;

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="closed-submission-title"
      data-testid="closed-submission-modal"
      className="fixed inset-0 outline-none z-[2147483647] flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm"
    >
      <div className="w-full max-w-5xl rounded-2xl border-4 border-red-600 bg-background px-8 py-16 text-center shadow-2xl sm:px-16 sm:py-24">
        <h2
          id="closed-submission-title"
          className="text-3xl font-bold leading-tight text-red-600 sm:text-5xl"
        >
          {MESSAGE[locale]}
        </h2>
      </div>
    </div>,
    document.body,
  );
}
