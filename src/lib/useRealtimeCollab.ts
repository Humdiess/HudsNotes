'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient as createSupabaseBrowserClient } from '@/utils/supabase/client';
import type {
  CollaboratorPresence,
  LiveCursorState,
  NoteContentDoc,
  SketchElement,
  TableStyle,
} from '@/types/note';

export type RealtimeStatus = 'live' | 'connecting' | 'local';

export interface RemoteNotePatch {
  senderId: string;
  noteId: string;
  title?: string;
  content?: NoteContentDoc;
  tableStyle?: TableStyle;
  updatedAt: string;
}

export interface RemoteLiveStroke {
  senderId: string;
  noteId: string;
  stroke: SketchElement | null;
}

interface UseRealtimeCollabOptions {
  noteId: string | null;
  workspaceKey?: string | null;
  storageMode: 'supabase' | 'local';
  displayName: string;
  isGuest?: boolean;
  onRemoteNotePatch: (patch: RemoteNotePatch) => void;
  onRemoteRefetchNote?: (noteId: string) => void;
  onRemoteWorkspaceChange?: () => void;
}

const CURSOR_COLORS = [
  '#D97706',
  '#2563EB',
  '#16A34A',
  '#DC2626',
  '#7C3AED',
  '#0891B2',
  '#DB2777',
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length];
}

function getTabClientId(): string {
  if (typeof window === 'undefined') return 'ssr';
  const key = 'hudsnotes-tab-client-id';
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

/**
 * Multi-browser & Multiplayer Realtime Sync Engine.
 * Uses Supabase Realtime (Broadcast + Presence) AND mirrors over BroadcastChannel
 * so edits, strokes, and live cursors sync instantaneously across all open browsers & tabs.
 */
export function useRealtimeCollab({
  noteId,
  workspaceKey,
  storageMode,
  displayName,
  isGuest = false,
  onRemoteNotePatch,
  onRemoteRefetchNote,
  onRemoteWorkspaceChange,
}: UseRealtimeCollabOptions) {
  const clientId = useMemo(() => getTabClientId(), []);
  const myColor = useMemo(() => pickColor(clientId), [clientId]);

  const [status, setStatus] = useState<RealtimeStatus>(
    storageMode === 'supabase' ? 'connecting' : 'local'
  );
  const [collaborators, setCollaborators] = useState<CollaboratorPresence[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<Record<string, LiveCursorState>>({});
  const [remoteLiveStrokes, setRemoteLiveStrokes] = useState<Record<string, SketchElement>>({});

  const noteChannelRef = useRef<RealtimeChannel | null>(null);
  const wsChannelRef = useRef<RealtimeChannel | null>(null);
  const localBcRef = useRef<BroadcastChannel | null>(null);
  const localWsBcRef = useRef<BroadcastChannel | null>(null);

  const onPatchRef = useRef(onRemoteNotePatch);
  const onRefetchRef = useRef(onRemoteRefetchNote);
  const onWsChangeRef = useRef(onRemoteWorkspaceChange);

  useEffect(() => {
    onPatchRef.current = onRemoteNotePatch;
    onRefetchRef.current = onRemoteRefetchNote;
    onWsChangeRef.current = onRemoteWorkspaceChange;
  }, [onRemoteNotePatch, onRemoteRefetchNote, onRemoteWorkspaceChange]);

  const lastDocBroadcastRef = useRef<number>(0);
  const queuedDocTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCursorSentRef = useRef<number>(0);
  const lastStrokeSentRef = useRef<number>(0);

  // Prune stale remote cursors every 4s
  useEffect(() => {
    const timer = setInterval(() => {
      const cutoff = Date.now() - 8000;
      setRemoteCursors((prev) => {
        const keys = Object.keys(prev);
        if (keys.length === 0) return prev;
        let changed = false;
        const next: Record<string, LiveCursorState> = {};
        for (const k of keys) {
          if (prev[k].updatedAt >= cutoff) next[k] = prev[k];
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  // Subscribe to Active Note Realtime Channel (Supabase Realtime + BroadcastChannel)
  useEffect(() => {
    if (!noteId) return;

    const handleIncomingEvent = (event: string, payload: Record<string, unknown>) => {
      if (!payload || payload.senderId === clientId) return;

      if (event === 'doc-sync') {
        onPatchRef.current(payload as unknown as RemoteNotePatch);
      } else if (event === 'doc-refetch' && typeof payload.noteId === 'string') {
        onRefetchRef.current?.(payload.noteId);
      } else if (event === 'cursor') {
        const sender = String(payload.senderId || '');
        if (!sender) return;
        setRemoteCursors((prev) => ({
          ...prev,
          [sender]: {
            clientId: sender,
            name: String(payload.name || 'Tamu'),
            color: String(payload.color || '#2563EB'),
            x: Number(payload.x || 0),
            y: Number(payload.y || 0),
            updatedAt: Date.now(),
          },
        }));
      } else if (event === 'live-stroke') {
        const sender = String(payload.senderId || '');
        if (!sender) return;
        const stroke = (payload.stroke as SketchElement | null) ?? null;
        setRemoteLiveStrokes((prev) => {
          if (!stroke) {
            if (!(sender in prev)) return prev;
            const next = { ...prev };
            delete next[sender];
            return next;
          }
          return { ...prev, [sender]: stroke };
        });
      }
    };

    // 1) Local same-browser BroadcastChannel (instant cross-tab sync even offline/local!)
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(`hudsnotes-note-${noteId}`);
        bc.onmessage = (ev) => {
          const data = ev.data as { event?: string; payload?: Record<string, unknown> };
          if (data?.event && data?.payload) {
            handleIncomingEvent(data.event, data.payload);
          }
        };
        localBcRef.current = bc;
      } catch {
        bc = null;
      }
    }

    // 2) Supabase Realtime Broadcast + Presence (cross-browser, cross-device, multiplayer!)
    let channel: RealtimeChannel | null = null;
    if (
      storageMode === 'supabase' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      try {
        const supabase = createSupabaseBrowserClient();
        channel = supabase.channel(`hudsnotes-note-${noteId}`, {
          config: {
            broadcast: { self: false },
            presence: { key: clientId },
          },
        });

        channel
          .on('broadcast', { event: 'doc-sync' }, ({ payload }) =>
            handleIncomingEvent('doc-sync', (payload ?? {}) as Record<string, unknown>)
          )
          .on('broadcast', { event: 'doc-refetch' }, ({ payload }) =>
            handleIncomingEvent('doc-refetch', (payload ?? {}) as Record<string, unknown>)
          )
          .on('broadcast', { event: 'cursor' }, ({ payload }) =>
            handleIncomingEvent('cursor', (payload ?? {}) as Record<string, unknown>)
          )
          .on('broadcast', { event: 'live-stroke' }, ({ payload }) =>
            handleIncomingEvent('live-stroke', (payload ?? {}) as Record<string, unknown>)
          )
          .on('presence', { event: 'sync' }, () => {
            if (!channel) return;
            const state = channel.presenceState<CollaboratorPresence>();
            const list: CollaboratorPresence[] = [];
            const seen = new Set<string>();
            for (const entries of Object.values(state)) {
              for (const entry of entries) {
                if (entry.clientId && !seen.has(entry.clientId)) {
                  seen.add(entry.clientId);
                  list.push({
                    clientId: entry.clientId,
                    name: entry.name || 'Pengguna',
                    color: entry.color || '#D97706',
                    isGuest: Boolean(entry.isGuest),
                  });
                }
              }
            }
            setCollaborators(list);
          })
          .subscribe((subStatus) => {
            if (subStatus === 'SUBSCRIBED') {
              setStatus('live');
              void channel?.track({
                clientId,
                name: displayName,
                color: myColor,
                isGuest,
              });
            } else if (subStatus === 'CLOSED' || subStatus === 'CHANNEL_ERROR') {
              setStatus('connecting');
            }
          });

        noteChannelRef.current = channel;
      } catch {
        // Fallback silently to BroadcastChannel
      }
    }

    return () => {
      if (queuedDocTimerRef.current) {
        clearTimeout(queuedDocTimerRef.current);
        queuedDocTimerRef.current = null;
      }
      if (bc) {
        bc.close();
        localBcRef.current = null;
      }
      if (channel) {
        void channel.unsubscribe();
        noteChannelRef.current = null;
      }
      setCollaborators([]);
      setRemoteCursors({});
      setRemoteLiveStrokes({});
    };
  }, [clientId, displayName, isGuest, myColor, noteId, storageMode]);

  // Workspace-level sidebar sync across browsers (note create/delete/folder changes)
  useEffect(() => {
    if (!workspaceKey) return;

    let wsBc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        wsBc = new BroadcastChannel(`hudsnotes-ws-${workspaceKey}`);
        wsBc.onmessage = (ev) => {
          const data = ev.data as { senderId?: string };
          if (data?.senderId !== clientId) {
            onWsChangeRef.current?.();
          }
        };
        localWsBcRef.current = wsBc;
      } catch {
        wsBc = null;
      }
    }

    let wsCh: RealtimeChannel | null = null;
    if (
      storageMode === 'supabase' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      try {
        const supabase = createSupabaseBrowserClient();
        wsCh = supabase.channel(`hudsnotes-ws-${workspaceKey}`, {
          config: { broadcast: { self: false } },
        });
        wsCh
          .on('broadcast', { event: 'ws-changed' }, ({ payload }) => {
            if ((payload as { senderId?: string })?.senderId !== clientId) {
              onWsChangeRef.current?.();
            }
          })
          .subscribe();
        wsChannelRef.current = wsCh;
      } catch {
        // Ignore
      }
    }

    return () => {
      if (wsBc) {
        wsBc.close();
        localWsBcRef.current = null;
      }
      if (wsCh) {
        void wsCh.unsubscribe();
        wsChannelRef.current = null;
      }
    };
  }, [clientId, storageMode, workspaceKey]);

  const sendEvent = useCallback((event: string, payload: Record<string, unknown>) => {
    try {
      localBcRef.current?.postMessage({ event, payload });
    } catch {
      // Ignore closed channel
    }
    const ch = noteChannelRef.current;
    if (ch) {
      void ch.send({
        type: 'broadcast',
        event,
        payload,
      });
    }
  }, []);

  const broadcastNoteUpdate = useCallback(
    (patch: {
      noteId: string;
      title?: string;
      content?: NoteContentDoc;
      tableStyle?: TableStyle;
    }) => {
      const doSend = () => {
        lastDocBroadcastRef.current = Date.now();
        const payload: RemoteNotePatch = {
          senderId: clientId,
          noteId: patch.noteId,
          title: patch.title,
          content: patch.content,
          tableStyle: patch.tableStyle,
          updatedAt: new Date().toISOString(),
        };
        // Avoid pushing huge base64 image payloads over Realtime broadcast (use refetch ping instead)
        const approxSize = patch.content ? JSON.stringify(patch.content).length : 0;
        if (approxSize > 110_000) {
          sendEvent('doc-refetch', { senderId: clientId, noteId: patch.noteId });
        } else {
          sendEvent('doc-sync', payload as unknown as Record<string, unknown>);
        }
      };

      const elapsed = Date.now() - lastDocBroadcastRef.current;
      if (elapsed >= 90) {
        if (queuedDocTimerRef.current) {
          clearTimeout(queuedDocTimerRef.current);
          queuedDocTimerRef.current = null;
        }
        doSend();
      } else {
        if (queuedDocTimerRef.current) clearTimeout(queuedDocTimerRef.current);
        queuedDocTimerRef.current = setTimeout(doSend, 95);
      }
    },
    [clientId, sendEvent]
  );

  const broadcastDocRefetch = useCallback(
    (targetNoteId: string) => {
      sendEvent('doc-refetch', { senderId: clientId, noteId: targetNoteId });
    },
    [clientId, sendEvent]
  );

  const broadcastCursor = useCallback(
    (x: number, y: number) => {
      const now = Date.now();
      if (now - lastCursorSentRef.current < 55) return;
      lastCursorSentRef.current = now;
      sendEvent('cursor', {
        senderId: clientId,
        name: displayName,
        color: myColor,
        x: Math.round(x),
        y: Math.round(y),
      });
    },
    [clientId, displayName, myColor, sendEvent]
  );

  const broadcastLiveStroke = useCallback(
    (stroke: SketchElement | null) => {
      const now = Date.now();
      if (stroke && now - lastStrokeSentRef.current < 65) return;
      lastStrokeSentRef.current = now;
      sendEvent('live-stroke', {
        senderId: clientId,
        stroke,
      });
    },
    [clientId, sendEvent]
  );

  const broadcastWorkspaceChange = useCallback(() => {
    try {
      localWsBcRef.current?.postMessage({ senderId: clientId });
    } catch {
      // Ignore
    }
    const ws = wsChannelRef.current;
    if (ws) {
      void ws.send({
        type: 'broadcast',
        event: 'ws-changed',
        payload: { senderId: clientId },
      });
    }
  }, [clientId]);

  return {
    clientId,
    status: storageMode === 'supabase' ? status : 'local',
    collaborators,
    remoteCursors: Object.values(remoteCursors),
    remoteLiveStrokes: Object.values(remoteLiveStrokes),
    broadcastNoteUpdate,
    broadcastDocRefetch,
    broadcastCursor,
    broadcastLiveStroke,
    broadcastWorkspaceChange,
  };
}
