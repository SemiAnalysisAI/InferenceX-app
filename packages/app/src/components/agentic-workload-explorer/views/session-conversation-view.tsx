'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  ConversationView,
  buildConversationTree,
} from '@/components/agentic-workload-explorer/conversation-view';
import { useSession } from '@/lib/agentic-workload-explorer/session-context';
import {
  useSessionReplay,
  ReplayControls,
} from '@/components/agentic-workload-explorer/session-replay';
import { useLocale } from '@/lib/i18n/use-locale';
import { track } from '@/lib/analytics/analytics';

const STRINGS = {
  en: {
    exitReplay: 'Exit Replay',
    replay: 'Replay',
    loadingRequests: (loaded: number, total: number) =>
      `Loading all requests (${loaded} / ${total})...`,
  },
  zh: {
    exitReplay: '退出回放',
    replay: '回放',
    loadingRequests: (loaded: number, total: number) => `加载全部请求中 (${loaded} / ${total})…`,
  },
};

function getHashTargetId(hash: string): string | null {
  if (!hash.startsWith('#req-')) return null;
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
}

export default function ConversationPage() {
  const t = STRINGS[useLocale()];
  const { requests, total, loadUntil, reversed } = useSession();
  const [replayMode, setReplayMode] = useState(false);
  const [allLoaded, setAllLoaded] = useState(false);
  const [targetHash, setTargetHash] = useState('');
  const lastNodeRef = useRef<HTMLDivElement>(null);
  const pendingTargetRef = useRef<string | null>(null);
  const jumpedHashRef = useRef<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tree = useMemo(
    () => (replayMode ? buildConversationTree(requests) : []),
    [replayMode, requests],
  );

  const timestamps = useMemo(
    () =>
      tree.map((node) => {
        if (node.kind === 'message') {
          return new Date(node.timestamp).getTime();
        }
        return new Date(node.startTime).getTime();
      }),
    [tree],
  );

  const nodeCount = tree.length;

  const replay = useSessionReplay(nodeCount, timestamps);
  const loadingAll = replayMode && requests.length < total;

  const handleDisableReplay = useCallback(() => {
    replay.reset();
    setReplayMode(false);
    setAllLoaded(false);
  }, [replay]);

  useEffect(() => {
    if (!replayMode || allLoaded) return;
    if (requests.length < total) {
      loadUntil(total).catch((error) => {
        console.error('Failed to load all requests for replay:', error);
        setReplayMode(false);
      });
      return;
    }

    const frame = requestAnimationFrame(() => setAllLoaded(true));
    return () => cancelAnimationFrame(frame);
  }, [replayMode, allLoaded, requests.length, total]);

  useEffect(() => {
    if (replayMode && replay.isPlaying && lastNodeRef.current) {
      lastNodeRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [replayMode, replay.isPlaying, replay.currentIndex]);

  const replayReady = replayMode && allLoaded && nodeCount > 0;

  useEffect(() => {
    const syncHash = () => setTargetHash(window.location.hash);

    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  useEffect(() => {
    const targetId = getHashTargetId(targetHash);
    if (!targetId || jumpedHashRef.current === targetHash) return;

    const frame = requestAnimationFrame(() => {
      const el = document.querySelector(`#${targetId}`) as HTMLElement | null;
      if (el) {
        jumpedHashRef.current = targetHash;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        pendingTargetRef.current = null;

        if (highlightTimerRef.current) {
          clearTimeout(highlightTimerRef.current);
        }
        el.classList.remove('waterfall-highlight');
        void el.offsetWidth;
        el.classList.add('waterfall-highlight');
        highlightTimerRef.current = setTimeout(() => {
          el.classList.remove('waterfall-highlight');
          highlightTimerRef.current = null;
        }, 2500);
        return;
      }

      if (requests.length < total && pendingTargetRef.current !== targetId) {
        pendingTargetRef.current = targetId;
        loadUntil(total)
          .catch((error) => {
            console.error(error);
            if (pendingTargetRef.current === targetId) jumpedHashRef.current = targetHash;
          })
          .finally(() => {
            if (pendingTargetRef.current === targetId) {
              pendingTargetRef.current = null;
            }
          });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [targetHash, requests.length, total, loadUntil]);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    },
    [],
  );

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-pressed={replayMode}
          onClick={() => {
            track('agentic_workload_replay_toggled', { enabled: !replayMode });
            if (replayMode) handleDisableReplay();
            else setReplayMode(true);
          }}
        >
          {replayMode ? t.exitReplay : t.replay}
        </Button>
        {loadingAll && (
          <span className="flex items-center gap-1.5 text-2xs tabular-nums text-muted-foreground">
            <span className="h-3 w-3 border-2 border-foreground/20 border-t-foreground/60 rounded-full animate-spin" />
            {t.loadingRequests(requests.length, total)}
          </span>
        )}
      </div>

      {replayReady && (
        <div className="mb-3">
          <ReplayControls
            isPlaying={replay.isPlaying}
            currentIndex={replay.currentIndex}
            total={nodeCount}
            speed={replay.speed}
            onToggle={replay.toggle}
            onSpeedChange={replay.setSpeed}
            onSeek={replay.seekTo}
            onReset={replay.reset}
          />
        </div>
      )}

      <div>
        <ConversationView
          requests={requests}
          visibleNodeCount={replayReady ? replay.currentIndex : undefined}
          reversed={replayMode ? false : Boolean(reversed)}
          targetRequestId={getHashTargetId(targetHash)?.slice('req-'.length) ?? null}
        />
        <div ref={lastNodeRef} />
      </div>
    </div>
  );
}
