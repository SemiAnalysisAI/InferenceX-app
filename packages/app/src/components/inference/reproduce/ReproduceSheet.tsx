'use client';

import { Check, Copy } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import * as TabsPrimitive from '@radix-ui/react-tabs';

import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useLocale } from '@/lib/i18n/use-locale';
import type { ReproduceTab } from '@/lib/reproduce/reproduce-link';

export type { ReproduceTab } from '@/lib/reproduce/reproduce-link';

export interface ReproduceConfigSource {
  id: string;
  label: string;
  text: string;
  note: string;
}

export interface ReproduceEnvironmentRow {
  key: string;
  label: string;
  value: string | null;
  href?: string | null;
}

const STRINGS = {
  en: {
    title: 'Reproduce This Result',
    tabs: { command: 'Command', config: 'Config', environment: 'Environment' },
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Could not copy. Select the text to copy it manually.',
    notRecordedValue: 'Not recorded',
  },
  zh: {
    title: '复现该结果',
    tabs: { command: '命令', config: '配置', environment: '运行环境' },
    copy: '复制',
    copied: '已复制',
    copyFailed: '复制失败。请选中文本后手动复制。',
    notRecordedValue: '未记录',
  },
} as const;

function CopyButton({ text, onCopied }: { text: string; onCopied: () => void }) {
  const t = STRINGS[useLocale()];
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      data-testid="reproduce-copy"
      title={status === 'failed' ? t.copyFailed : undefined}
      className={`absolute top-2 right-2 bg-background/90 shadow-xs backdrop-blur-sm ${status === 'failed' ? 'border-destructive/30 text-destructive' : ''}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus('copied');
          onCopied();
        } catch {
          setStatus('failed');
        }
      }}
    >
      {status === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite" className="sr-only sm:not-sr-only">
        {status === 'copied' ? t.copied : t.copy}
      </span>
    </Button>
  );
}

/** A copy button pinned to the top right of the block it copies. */
function Copyable({ children, copy }: { children: ReactNode; copy?: ReactNode }) {
  return (
    <div className="relative">
      {children}
      {copy}
    </div>
  );
}

function CodeBlock({
  children,
  label,
  copy,
}: {
  children: string;
  label: string;
  copy?: ReactNode;
}) {
  return (
    <Copyable copy={copy}>
      <pre
        tabIndex={0}
        role="region"
        aria-label={label}
        className="overflow-auto whitespace-pre-wrap rounded-sm border border-border/50 bg-muted/30 p-3 pr-24 font-mono text-xs leading-relaxed wrap-break-word focus-visible:outline-none"
      >
        {children}
      </pre>
    </Copyable>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div
      className="flex flex-col items-center gap-3 py-8 text-center"
      data-testid="reproduce-command-fallback"
    >
      <p className="max-w-md text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}

const TABS = ['command', 'config', 'environment'] as const;

interface Props {
  open: boolean;
  onClose: () => void;
  /** Screen-reader description, and the footer note of a tab that has none. */
  description: string;
  /** One monospace line naming the result. */
  meta: string;
  /** A line under the meta, such as the workload and date. */
  details?: ReactNode;
  /** Header links, such as the workflow run. */
  actions?: ReactNode;
  tab: ReproduceTab;
  onTabChange: (tab: ReproduceTab) => void;
  /** The launch command to copy; `fallback`, when set, replaces its body (loading, error, unrecorded). */
  command: { text: string | null; note: string | null; fallback?: ReactNode };
  /** Config files to pick from; the first is shown until another is picked. */
  configs: readonly ReproduceConfigSource[];
  configId: string | null;
  onConfigChange: (id: string) => void;
  environment: readonly ReproduceEnvironmentRow[];
  environmentNote: string;
  onCopied: (tab: ReproduceTab) => void;
  /** Shown in every tab in place of its content, such as while the record loads. */
  pending?: ReactNode;
}

/**
 * How a result was produced, in three tabs: the launch command, the stored config files and the
 * environment it ran in. A bottom sheet on a phone and a right-side panel from `sm` up.
 */
export function ReproduceSheet({
  open,
  onClose,
  description,
  meta,
  details,
  actions,
  tab,
  onTabChange,
  command,
  configs,
  configId,
  onConfigChange,
  environment,
  environmentNote,
  onCopied,
  pending,
}: Props) {
  const t = STRINGS[useLocale()];
  const selectedConfig = configs.find((option) => option.id === configId) ?? configs[0];
  const environmentText = JSON.stringify(
    Object.fromEntries(environment.map((row) => [row.key, row.value])),
    null,
    2,
  );
  const footerNote: Record<ReproduceTab, string | null> = {
    command: command.note,
    config: selectedConfig?.note ?? null,
    environment: environmentNote,
  };
  const copyFor = (text: string | null | undefined, key: string) =>
    text ? <CopyButton key={key} text={text} onCopied={() => onCopied(tab)} /> : undefined;
  const activeCopy = pending
    ? null
    : tab === 'config'
      ? (selectedConfig?.text ?? null)
      : tab === 'command'
        ? command.fallback
          ? null
          : command.text
        : environmentText;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        data-testid="reproduce-drawer"
        className="
          inset-x-0 bottom-0 top-auto translate-x-0 translate-y-0
          w-auto max-w-none h-[85vh] max-h-[85vh]
          rounded-none rounded-t-xl border-t border-l-0 p-0
          grid-rows-[auto_auto_1fr_auto] gap-0
          data-[state=open]:zoom-in-100! data-[state=closed]:zoom-out-100!
          data-[state=open]:slide-in-from-left-0! data-[state=open]:slide-in-from-bottom!
          data-[state=closed]:slide-out-to-left-0! data-[state=closed]:slide-out-to-bottom!
          sm:inset-x-auto sm:right-0 sm:top-0 sm:bottom-auto sm:left-auto
          sm:w-[90vw] sm:max-w-4xl sm:h-screen sm:max-h-screen
          sm:rounded-none sm:border-l sm:border-t-0
          sm:data-[state=open]:slide-in-from-bottom-0! sm:data-[state=open]:slide-in-from-right!
          sm:data-[state=closed]:slide-out-to-bottom-0! sm:data-[state=closed]:slide-out-to-right!
        "
      >
        <div className="flex flex-col gap-3 border-b border-border px-4 pt-3 pb-4 pr-12 sm:flex-row sm:items-start sm:px-6 sm:pr-12">
          <div className="min-w-0 flex-1 pt-1">
            <DialogTitle className="text-base leading-snug">{t.title}</DialogTitle>
            <DialogDescription className="sr-only">{description}</DialogDescription>
            <p className="mt-2 break-words font-mono text-xs leading-relaxed text-muted-foreground">
              {meta}
            </p>
            {details && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                {details}
              </div>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 flex-wrap gap-2 sm:-mt-1.5 sm:justify-end md:mt-0">
              {actions}
            </div>
          )}
        </div>
        <TabsPrimitive.Root
          value={tab}
          onValueChange={(value) => onTabChange(value as ReproduceTab)}
          className="contents"
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-4 py-3 sm:px-6">
            <TabsPrimitive.List aria-label={t.title} className="flex flex-wrap gap-2">
              {TABS.map((value) => (
                <TabsPrimitive.Trigger
                  key={value}
                  value={value}
                  data-testid={`reproduce-tab-${value}`}
                  className={buttonVariants({
                    variant: 'outline',
                    size: 'xs',
                    className:
                      'data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground dark:data-[state=active]:bg-input',
                  })}
                >
                  {t.tabs[value]}
                </TabsPrimitive.Trigger>
              ))}
            </TabsPrimitive.List>
          </div>
          <div className="min-h-0 overflow-auto px-4 py-4 sm:px-6">
            {pending ?? (
              <>
                <TabsPrimitive.Content value="command" className="outline-none">
                  {command.fallback ?? (
                    <CodeBlock label={t.tabs.command} copy={copyFor(activeCopy, 'command')}>
                      {command.text ?? ''}
                    </CodeBlock>
                  )}
                </TabsPrimitive.Content>
                <TabsPrimitive.Content value="config" className="outline-none">
                  {configs.length > 1 && (
                    <div
                      className="mb-3 flex flex-wrap gap-2"
                      role="group"
                      aria-label={t.tabs.config}
                    >
                      {configs.map((option) => (
                        <Button
                          key={option.id}
                          type="button"
                          variant="outline"
                          size="xs"
                          aria-pressed={option.id === selectedConfig?.id}
                          data-testid="reproduce-config-file"
                          title={option.id}
                          onClick={() => onConfigChange(option.id)}
                          className="font-mono"
                        >
                          {option.label}
                        </Button>
                      ))}
                    </div>
                  )}
                  {selectedConfig && (
                    <CodeBlock
                      label={selectedConfig.label}
                      copy={copyFor(activeCopy, `config:${selectedConfig.id}`)}
                    >
                      {selectedConfig.text}
                    </CodeBlock>
                  )}
                </TabsPrimitive.Content>
                <TabsPrimitive.Content value="environment" className="outline-none">
                  <Copyable copy={copyFor(activeCopy, 'environment')}>
                    <dl className="divide-y divide-border/50 rounded-md [&>div:first-child]:pr-24 border border-border/70 bg-card/30">
                      {environment.map((row) => (
                        <div
                          key={row.key}
                          className="grid gap-1 px-3 py-2.5 sm:grid-cols-[13rem_1fr] sm:items-baseline sm:gap-4"
                          data-testid={`reproduce-env-${row.key}`}
                        >
                          <dt className="text-xs leading-relaxed font-medium text-muted-foreground">
                            {row.label}
                          </dt>
                          <dd className="min-w-0 font-mono text-xs leading-relaxed wrap-break-word">
                            {row.value === null ? (
                              <span className="font-sans text-muted-foreground">
                                {t.notRecordedValue}
                              </span>
                            ) : row.href ? (
                              <a
                                href={row.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline decoration-border underline-offset-2 hover:decoration-foreground"
                              >
                                {row.value}
                              </a>
                            ) : (
                              row.value
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Copyable>
                </TabsPrimitive.Content>
              </>
            )}
          </div>
          <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-6">
            {footerNote[tab] ?? description}
          </div>
        </TabsPrimitive.Root>
      </DialogContent>
    </Dialog>
  );
}
