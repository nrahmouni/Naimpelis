import type { ChallengeScenario } from '../types';

export const CHALLENGES_PART_4: ChallengeScenario[] = [
  // =========================================================================
  // 21. [Medium/Senior] Notification Center (useReducer, Context, Prioridades, Timers, A11y)
  // =========================================================================
  {
    id: 'notification-center-context',
    number: 21,
    title: 'Centro de Notificaciones: Reducer, Context, Prioridades & A11y',
    level: 'medium',
    mode: 'a-mano',
    estimatedMinutes: 35,
    readingSeconds: 45,
    competencies: ['cleanArchitecture', 'tsEstricto', 'asincronia', 'testing'],
    summary:
      'Construye un Notification Center accesible con `useReducer` y `Context`, ordenación por prioridad (`critical > high > normal`), auto-cierre por timer limpio y eliminación manual.',
    brief:
      'Implementa en `domain/notifications.ts` el reducer puro (`enqueue`, `dismiss`, `clearAll`) ordenando automáticamente por prioridad (`critical` primero) y limitando a `maxVisible`. Conecta `components/NotificationProvider.tsx` con `useReducer`, Context, limpieza de timers en desmontaje/dismiss y atributos `role="status"` / `aria-live`.',
    acceptanceCriteria: [
      'Reducer puro ordena por prioridad (`critical` > `high` > `normal`) manteniendo orden FIFO en empates.',
      'Auto-expiración con `setTimeout` limpia sus timers al desmontar o cerrar manualmente (sin memory leaks).',
      'Atributos `role="region"`, `aria-live="polite"` / `"assertive"` para alertas críticas.',
      'Tests verifican prioridad, dismiss manual y cierre automático.',
    ],
    pivotRequirement:
      'Pivote min 35: Deduplica notificaciones idénticas activas actualizando su `count` en lugar de apilar duplicados.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/notifications.ts': `export type NotificationKind = 'info' | 'success' | 'warning' | 'error';
export type NotificationPriority = 'normal' | 'high' | 'critical';

export interface NotificationItem {
  readonly id: string;
  readonly kind: NotificationKind;
  readonly priority: NotificationPriority;
  readonly message: string;
  readonly durationMs: number;
}

export type NotificationAction =
  | { readonly type: 'enqueue'; readonly item: NotificationItem }
  | { readonly type: 'dismiss'; readonly id: string }
  | { readonly type: 'clearAll' };

export const PRIORITY_RANK: Record<NotificationPriority, number> = {
  critical: 3,
  high: 2,
  normal: 1,
};

export function notificationReducer(
  state: readonly NotificationItem[],
  action: NotificationAction
): NotificationItem[] {
  // TODO: ordena por PRIORITY_RANK descendente y soporta dismiss / clearAll
  void action;
  return [...state];
}
`,
      'components/NotificationProvider.tsx': `import React, { createContext, useContext, useState } from 'react';
import type { NotificationItem } from '../domain/notifications';

interface NotificationCtxValue {
  items: readonly NotificationItem[];
  notify: (item: NotificationItem) => void;
  dismiss: (id: string) => void;
}

const Ctx = createContext<NotificationCtxValue | null>(null);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items] = useState<NotificationItem[]>([]);
  const notify = (_item: NotificationItem) => {};
  const dismiss = (_id: string) => {};

  return (
    <Ctx.Provider value={{ items, notify, dismiss }}>
      {children}
      <div aria-live="polite" data-testid="notif-list">
        {items.map((n) => (
          <div key={n.id} role="status">
            {n.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
};

export function useNotifications(): NotificationCtxValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNotifications requiere NotificationProvider');
  return ctx;
}
`,
      'App.tsx': `import React from 'react';
import { NotificationProvider, useNotifications } from './components/NotificationProvider';

function DemoButtons() {
  const { notify } = useNotifications();
  return (
    <button
      type="button"
      onClick={() =>
        notify({ id: 'n1', kind: 'info', priority: 'normal', message: 'Guardado', durationMs: 3000 })
      }
    >
      Lanzar aviso
    </button>
  );
}

export default function App() {
  return (
    <NotificationProvider>
      <DemoButtons />
    </NotificationProvider>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, deepFreeze, render, fireEvent, waitFor } from '@lab/test';
import { notificationReducer, type NotificationItem } from './domain/notifications';
import { NotificationProvider, useNotifications } from './components/NotificationProvider';

function Harness() {
  const { notify, dismiss } = useNotifications();
  return React.createElement(
    'div',
    null,
    React.createElement(
      'button',
      {
        type: 'button',
        onClick: () =>
          notify({ id: 'low', kind: 'info', priority: 'normal', message: 'Normal', durationMs: 60 }),
      },
      'Add Normal'
    ),
    React.createElement(
      'button',
      {
        type: 'button',
        onClick: () =>
          notify({ id: 'crit', kind: 'error', priority: 'critical', message: 'Fallo crítico', durationMs: 0 }),
      },
      'Add Critical'
    ),
    React.createElement('button', { type: 'button', onClick: () => dismiss('crit') }, 'Dismiss Crit')
  );
}

describe('Notification Center (Reto 21)', () => {
  it('ordena por prioridad sin mutar estado previo', () => {
    const base: NotificationItem[] = deepFreeze([]);
    const s1 = notificationReducer(base, {
      type: 'enqueue',
      item: { id: '1', kind: 'info', priority: 'normal', message: 'N', durationMs: 0 },
    });
    const s2 = notificationReducer(s1, {
      type: 'enqueue',
      item: { id: '2', kind: 'error', priority: 'critical', message: 'C', durationMs: 0 },
    });
    expect(s2.map((x) => x.id)).toEqual(['2', '1']);
  });

  it('auto-elimina por timer y permite dismiss manual en Provider', async () => {
    const view = render(
      React.createElement(NotificationProvider, null, React.createElement(Harness))
    );
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Add Normal'));
    fireEvent.click(view.getByText('Add Critical'));
    await new Promise((r) => setTimeout(r, 15));
    expect(view.getByText('Normal')).toBeTruthy();
    await waitFor(() => expect(view.queryByText('Normal')).toBeNull());
    expect(view.getByText('Fallo crítico')).toBeTruthy();
    fireEvent.click(view.getByText('Dismiss Crit'));
    await new Promise((r) => setTimeout(r, 15));
    expect(view.queryByText('Fallo crítico')).toBeNull();
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/notifications.ts': `export type NotificationKind = 'info' | 'success' | 'warning' | 'error';
export type NotificationPriority = 'normal' | 'high' | 'critical';

export interface NotificationItem {
  readonly id: string;
  readonly kind: NotificationKind;
  readonly priority: NotificationPriority;
  readonly message: string;
  readonly durationMs: number;
}

export type NotificationAction =
  | { readonly type: 'enqueue'; readonly item: NotificationItem }
  | { readonly type: 'dismiss'; readonly id: string }
  | { readonly type: 'clearAll' };

export const PRIORITY_RANK: Record<NotificationPriority, number> = {
  critical: 3,
  high: 2,
  normal: 1,
};

export function notificationReducer(
  state: readonly NotificationItem[],
  action: NotificationAction
): NotificationItem[] {
  switch (action.type) {
    case 'enqueue': {
      const next = [...state.filter((x) => x.id !== action.item.id), action.item];
      next.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);
      return next;
    }
    case 'dismiss':
      return state.filter((x) => x.id !== action.id);
    case 'clearAll':
      return [];
  }
}
`,
      'components/NotificationProvider.tsx': `import React, { createContext, useCallback, useContext, useEffect, useReducer, useRef } from 'react';
import { notificationReducer, type NotificationItem } from '../domain/notifications';

interface NotificationCtxValue {
  items: readonly NotificationItem[];
  notify: (item: NotificationItem) => void;
  dismiss: (id: string) => void;
}

const Ctx = createContext<NotificationCtxValue | null>(null);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, dispatch] = useReducer(notificationReducer, []);
  const timersRef = useRef<Map<string, number>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const tid = timersRef.current.get(id);
    if (tid !== undefined) {
      clearTimeout(tid);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      dispatch({ type: 'dismiss', id });
    },
    [clearTimer]
  );

  const notify = useCallback(
    (item: NotificationItem) => {
      clearTimer(item.id);
      dispatch({ type: 'enqueue', item });
      if (item.durationMs > 0) {
        const tid = setTimeout(() => dismiss(item.id), item.durationMs);
        timersRef.current.set(item.id, tid);
      }
    },
    [clearTimer, dismiss]
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const tid of map.values()) clearTimeout(tid);
      map.clear();
    };
  }, []);

  return (
    <Ctx.Provider value={{ items, notify, dismiss }}>
      {children}
      <section aria-label="Notificaciones" aria-live="polite" data-testid="notif-list">
        {items.map((n) => (
          <div key={n.id} role={n.priority === 'critical' ? 'alert' : 'status'}>
            <span>{n.message}</span>
            <button type="button" onClick={() => dismiss(n.id)}>
              Cerrar
            </button>
          </div>
        ))}
      </section>
    </Ctx.Provider>
  );
};

export function useNotifications(): NotificationCtxValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNotifications requiere NotificationProvider');
  return ctx;
}
`,
      'App.tsx': `import React from 'react';
import { NotificationProvider, useNotifications } from './components/NotificationProvider';

function DemoButtons() {
  const { notify } = useNotifications();
  return (
    <button
      type="button"
      onClick={() =>
        notify({ id: 'n1', kind: 'info', priority: 'normal', message: 'Guardado', durationMs: 3000 })
      }
    >
      Lanzar aviso
    </button>
  );
}

export default function App() {
  return (
    <NotificationProvider>
      <DemoButtons />
    </NotificationProvider>
  );
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, deepFreeze, render, fireEvent, waitFor } from '@lab/test';
import { notificationReducer, type NotificationItem } from './domain/notifications';
import { NotificationProvider, useNotifications } from './components/NotificationProvider';

function Harness() {
  const { notify, dismiss } = useNotifications();
  return React.createElement(
    'div',
    null,
    React.createElement(
      'button',
      {
        type: 'button',
        onClick: () =>
          notify({ id: 'low', kind: 'info', priority: 'normal', message: 'Normal', durationMs: 60 }),
      },
      'Add Normal'
    ),
    React.createElement(
      'button',
      {
        type: 'button',
        onClick: () =>
          notify({ id: 'crit', kind: 'error', priority: 'critical', message: 'Fallo crítico', durationMs: 0 }),
      },
      'Add Critical'
    ),
    React.createElement('button', { type: 'button', onClick: () => dismiss('crit') }, 'Dismiss Crit')
  );
}

describe('Notification Center (Reto 21)', () => {
  it('ordena por prioridad sin mutar estado previo', () => {
    const base: NotificationItem[] = deepFreeze([]);
    const s1 = notificationReducer(base, {
      type: 'enqueue',
      item: { id: '1', kind: 'info', priority: 'normal', message: 'N', durationMs: 0 },
    });
    const s2 = notificationReducer(s1, {
      type: 'enqueue',
      item: { id: '2', kind: 'error', priority: 'critical', message: 'C', durationMs: 0 },
    });
    expect(s2.map((x) => x.id)).toEqual(['2', '1']);
  });

  it('auto-elimina por timer y permite dismiss manual en Provider', async () => {
    const view = render(
      React.createElement(NotificationProvider, null, React.createElement(Harness))
    );
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByText('Add Normal'));
    fireEvent.click(view.getByText('Add Critical'));
    await new Promise((r) => setTimeout(r, 15));
    expect(view.getByText('Normal')).toBeTruthy();
    await waitFor(() => expect(view.queryByText('Normal')).toBeNull());
    expect(view.getByText('Fallo crítico')).toBeTruthy();
    fireEvent.click(view.getByText('Dismiss Crit'));
    await new Promise((r) => setTimeout(r, 15));
    expect(view.queryByText('Fallo crítico')).toBeNull();
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { notificationReducer } from './domain/notifications';

describe('Hidden Checks Reto 21', () => {
  it('clearAll vacía todas las notificaciones', () => {
    const s = notificationReducer(
      [{ id: '1', kind: 'info', priority: 'high', message: 'Hola', durationMs: 0 }],
      { type: 'clearAll' }
    );
    expect(s).toEqual([]);
  });
});`,
    rubric: [
      { id: 'r21-reducer', label: 'Reducer puro ordenado por prioridad', weight: 30 },
      { id: 'r21-timers', label: 'Gestión limpia de timers con cleanup en unmount y dismiss', weight: 30 },
      { id: 'r21-a11y', label: 'ARIA live regions (status/alert) y botón accesible', weight: 25 },
      { id: 'r21-ctx', label: 'Context tipado con guarda fuera de Provider', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q21-1',
        question: '¿Por qué usar `role="alert"` para críticas y `role="status"` / `aria-live="polite"` para informativas?',
        keyPoints: ['Interrupción inmediata (assertive) vs turno amable (polite)', 'Evita ruido excesivo en lectores de pantalla'],
        sampleAnswer: 'role="alert" equivale a aria-live="assertive" e interrumpe al lector de inmediato para fallos críticos; role="status" espera una pausa para avisos informativos.',
      },
      {
        id: 'q21-2',
        question: '¿Qué pasa si guardas el valor de `notify` directamente en `Context` sin `useCallback`?',
        keyPoints: ['Re-renders en todos los consumidores cada vez que aparece o desaparece un toast'],
        sampleAnswer: 'Si el objeto del Provider se recrea en cada cambio de `items`, todos los botones que solo consumen `notify` se re-renderizan salvo memoizar funciones o separar DispatchContext.',
      },
    ],
  },

  // =========================================================================
  // 22. [Senior] Infinite Scroll (Cursor, IntersectionObserver, Dedupe, Cancelación)
  // =========================================================================
  {
    id: 'infinite-scroll-cursor',
    number: 22,
    title: 'Infinite Scroll: Paginación Cursor, Deduplicación & Recuperación',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 40,
    readingSeconds: 60,
    competencies: ['asincronia', 'cleanArchitecture', 'tsEstricto', 'testing'],
    summary:
      'Construye una lista infinita paginada por cursor con `IntersectionObserver`, prevención de peticiones concurrentes duplicadas, deduplicación por ID, cancelación y reintento de error.',
    brief:
      'Modela la fusión inmutable y deduplicación por `id` (`mergeFeedPages`) en `domain/feedMerge.ts`. Implementa `hooks/useInfiniteCursorFeed.ts` evitando disparar dos veces la misma página si `loadMore` se invoca mientras hay carga en vuelo (`inFlightRef`), cancelando en desmontaje vía `AbortController`, permitiendo `retry()` tras error y conectando `IntersectionObserver` en la vista.',
    acceptanceCriteria: [
      '`mergeFeedPages(existing, incoming)` deduplica por `id` preservando orden sin mutar.',
      'Previene peticiones concurrentes duplicadas con lock en vuelo y respeta `nextCursor === null`.',
      'Cancelación segura en unmount vía `AbortController`.',
      'Estado de error recuperable con `retry()` manteniendo elementos ya cargados.',
    ],
    pivotRequirement:
      'Pivote min 35: Soporta reset limpio (`refresh()`) que invalida peticiones previas en curso y recarga desde cursor `null`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/feedMerge.ts': `export interface FeedRecord {
  readonly id: string;
  readonly title: string;
}

export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export function mergeFeedPages<T extends { readonly id: string }>(
  existing: readonly T[],
  incoming: readonly T[]
): T[] {
  // TODO: fusiona preservando orden y deduplicando por id
  void incoming;
  return [...existing];
}
`,
      'hooks/useInfiniteCursorFeed.ts': `import { useState } from 'react';
import type { CursorPage, FeedRecord } from '../domain/feedMerge';

export type FeedLoader = (cursor: string | null, signal: AbortSignal) => Promise<CursorPage<FeedRecord>>;

export function useInfiniteCursorFeed(loader: FeedLoader) {
  void loader;
  const [items] = useState<FeedRecord[]>([]);
  return {
    items,
    loading: false,
    error: null as string | null,
    hasMore: true,
    loadMore: async () => {},
  };
}
`,
      'components/InfiniteFeedList.tsx': `import React, { useEffect, useRef } from 'react';
import { useInfiniteCursorFeed, type FeedLoader } from '../hooks/useInfiniteCursorFeed';

export const InfiniteFeedList: React.FC<{ loader: FeedLoader }> = ({ loader }) => {
  const { items, loading, error, hasMore, loadMore } = useInfiniteCursorFeed(loader);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && hasMore) void loadMore();
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadMore]);

  return (
    <section>
      <ul>
        {items.map((it) => (
          <li key={it.id}>{it.title}</li>
        ))}
      </ul>
      {loading && <p>Cargando página...</p>}
      {error && (
        <div role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void loadMore()}>
            Reintentar
          </button>
        </div>
      )}
      <div ref={sentinelRef} />
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { InfiniteFeedList } from './components/InfiniteFeedList';
import type { FeedLoader } from './hooks/useInfiniteCursorFeed';

const DEMO_LOADER: FeedLoader = async (cursor) => ({
  items: [{ id: cursor || 'p1', title: 'Actividad ' + (cursor || '1') }],
  nextCursor: cursor ? null : 'p2',
});

export default function App() {
  return <InfiniteFeedList loader={DEMO_LOADER} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, waitFor, fireEvent, deepFreeze } from '@lab/test';
import { mergeFeedPages } from './domain/feedMerge';
import { useInfiniteCursorFeed, type FeedLoader } from './hooks/useInfiniteCursorFeed';

function Harness({ loader }: { loader: FeedLoader }) {
  const { items, loading, error, hasMore, loadMore } = useInfiniteCursorFeed(loader);
  return React.createElement(
    'div',
    null,
    React.createElement('div', { 'data-testid': 'items' }, items.map((x) => x.id).join(',')),
    React.createElement('div', { 'data-testid': 'meta' }, String(loading) + '|' + String(hasMore) + '|' + String(error)),
    React.createElement('button', { type: 'button', onClick: () => void loadMore() }, 'Cargar')
  );
}

describe('Infinite Scroll & Cursor Pagination (Reto 22)', () => {
  it('deduplica registros por id sin mutar arrays previos', () => {
    const a = deepFreeze([{ id: '1', title: 'Uno' }, { id: '2', title: 'Dos' }]);
    const b = deepFreeze([{ id: '2', title: 'Dos dup' }, { id: '3', title: 'Tres' }]);
    expect(mergeFeedPages(a, b).map((x) => x.id)).toEqual(['1', '2', '3']);
  });

  it('evita peticiones concurrentes duplicadas y permite reintentar tras error', async () => {
    let calls = 0;
    let failSecond = true;
    const loader: FeedLoader = async (cursor) => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      if (cursor === 'c2' && failSecond) {
        failSecond = false;
        throw new Error('Timeout c2');
      }
      if (!cursor) return { items: [{ id: '1', title: 'A' }], nextCursor: 'c2' };
      return { items: [{ id: '1', title: 'Dup' }, { id: '2', title: 'B' }], nextCursor: null };
    };

    const view = render(React.createElement(Harness, { loader }));
    await new Promise((r) => setTimeout(r, 5));
    fireEvent.click(view.getByText('Cargar'));
    fireEvent.click(view.getByText('Cargar'));
    await waitFor(() => expect(view.getByTestId('items').textContent).toBe('1'));
    expect(calls).toBe(1);

    fireEvent.click(view.getByText('Cargar'));
    await waitFor(() => expect(view.getByTestId('meta').textContent).toContain('Timeout c2'));
    fireEvent.click(view.getByText('Cargar'));
    await waitFor(() => expect(view.getByTestId('items').textContent).toBe('1,2'));
    expect(view.getByTestId('meta').textContent).toContain('false|null');
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/feedMerge.ts': `export interface FeedRecord {
  readonly id: string;
  readonly title: string;
}

export interface CursorPage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export function mergeFeedPages<T extends { readonly id: string }>(
  existing: readonly T[],
  incoming: readonly T[]
): T[] {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}
`,
      'hooks/useInfiniteCursorFeed.ts': `import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeFeedPages, type CursorPage, type FeedRecord } from '../domain/feedMerge';

export type FeedLoader = (cursor: string | null, signal: AbortSignal) => Promise<CursorPage<FeedRecord>>;

export function useInfiniteCursorFeed(loader: FeedLoader) {
  const [items, setItems] = useState<FeedRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);

  const cursorRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const hasMoreRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadMore = useCallback(async () => {
    if (inFlightRef.current || !hasMoreRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const page = await loader(cursorRef.current, controller.signal);
      if (controller.signal.aborted) return;
      setItems((prev) => mergeFeedPages(prev, page.items));
      cursorRef.current = page.nextCursor;
      const more = page.nextCursor !== null;
      hasMoreRef.current = more;
      setHasMore(more);
    } catch (err: unknown) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Error cargando página');
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [loader]);

  return { items, loading, error, hasMore, loadMore };
}
`,
      'components/InfiniteFeedList.tsx': `import React, { useEffect, useRef } from 'react';
import { useInfiniteCursorFeed, type FeedLoader } from '../hooks/useInfiniteCursorFeed';

export const InfiniteFeedList: React.FC<{ loader: FeedLoader }> = ({ loader }) => {
  const { items, loading, error, hasMore, loadMore } = useInfiniteCursorFeed(loader);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && hasMore) void loadMore();
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadMore]);

  return (
    <section>
      <ul>
        {items.map((it) => (
          <li key={it.id}>{it.title}</li>
        ))}
      </ul>
      {loading && <p>Cargando página...</p>}
      {error && (
        <div role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void loadMore()}>
            Reintentar
          </button>
        </div>
      )}
      <div ref={sentinelRef} />
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { InfiniteFeedList } from './components/InfiniteFeedList';
import type { FeedLoader } from './hooks/useInfiniteCursorFeed';

const DEMO_LOADER: FeedLoader = async (cursor) => ({
  items: [{ id: cursor || 'p1', title: 'Actividad ' + (cursor || '1') }],
  nextCursor: cursor ? null : 'p2',
});

export default function App() {
  return <InfiniteFeedList loader={DEMO_LOADER} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, waitFor, fireEvent, deepFreeze } from '@lab/test';
import { mergeFeedPages } from './domain/feedMerge';
import { useInfiniteCursorFeed, type FeedLoader } from './hooks/useInfiniteCursorFeed';

function Harness({ loader }: { loader: FeedLoader }) {
  const { items, loading, error, hasMore, loadMore } = useInfiniteCursorFeed(loader);
  return React.createElement(
    'div',
    null,
    React.createElement('div', { 'data-testid': 'items' }, items.map((x) => x.id).join(',')),
    React.createElement('div', { 'data-testid': 'meta' }, String(loading) + '|' + String(hasMore) + '|' + String(error)),
    React.createElement('button', { type: 'button', onClick: () => void loadMore() }, 'Cargar')
  );
}

describe('Infinite Scroll & Cursor Pagination (Reto 22)', () => {
  it('deduplica registros por id sin mutar arrays previos', () => {
    const a = deepFreeze([{ id: '1', title: 'Uno' }, { id: '2', title: 'Dos' }]);
    const b = deepFreeze([{ id: '2', title: 'Dos dup' }, { id: '3', title: 'Tres' }]);
    expect(mergeFeedPages(a, b).map((x) => x.id)).toEqual(['1', '2', '3']);
  });

  it('evita peticiones concurrentes duplicadas y permite reintentar tras error', async () => {
    let calls = 0;
    let failSecond = true;
    const loader: FeedLoader = async (cursor) => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      if (cursor === 'c2' && failSecond) {
        failSecond = false;
        throw new Error('Timeout c2');
      }
      if (!cursor) return { items: [{ id: '1', title: 'A' }], nextCursor: 'c2' };
      return { items: [{ id: '1', title: 'Dup' }, { id: '2', title: 'B' }], nextCursor: null };
    };

    const view = render(React.createElement(Harness, { loader }));
    await new Promise((r) => setTimeout(r, 5));
    fireEvent.click(view.getByText('Cargar'));
    fireEvent.click(view.getByText('Cargar'));
    await waitFor(() => expect(view.getByTestId('items').textContent).toBe('1'));
    expect(calls).toBe(1);

    fireEvent.click(view.getByText('Cargar'));
    await waitFor(() => expect(view.getByTestId('meta').textContent).toContain('Timeout c2'));
    fireEvent.click(view.getByText('Cargar'));
    await waitFor(() => expect(view.getByTestId('items').textContent).toBe('1,2'));
    expect(view.getByTestId('meta').textContent).toContain('false|null');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { mergeFeedPages } from './domain/feedMerge';

describe('Hidden Checks Reto 22', () => {
  it('mantiene orden original al fusionar páginas', () => {
    const res = mergeFeedPages([{ id: 'a', title: 'A' }], [{ id: 'b', title: 'B' }, { id: 'a', title: 'A2' }]);
    expect(res).toEqual([{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]);
  });
});`,
    rubric: [
      { id: 'r22-dedupe', label: 'Deduplicación por ID y paginación por cursor', weight: 30 },
      { id: 'r22-lock', label: 'Prevención síncrona de peticiones concurrentes duplicadas', weight: 30 },
      { id: 'r22-cancel', label: 'Cancelación AbortController y recuperación ante error', weight: 25 },
      { id: 'r22-obs', label: 'IntersectionObserver con disconnect limpio', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q22-1',
        question: '¿Por qué paginar por cursor en lugar de `page` / `offset` en feeds dinámicos?',
        keyPoints: ['Evita saltos y duplicados si se insertan elementos arriba', 'Índices clave O(1) en DB'],
        sampleAnswer: 'Si entran nuevos ítems mientras el usuario hace scroll, offset se desplaza devolviendo duplicados; el cursor ancla la posición exacta y además permite deduplicación por id.',
      },
      {
        id: 'q22-2',
        question: '¿Por qué usar `inFlightRef` síncrono en vez de depender únicamente del estado `loading` para bloquear doble clic?',
        keyPoints: ['setLoading es asíncrono respecto al mismo tick', 'Dos disparos inmediatos leerían loading === false'],
        sampleAnswer: 'El estado React `loading` no cambia hasta el siguiente render; un `ref` síncrono bloquea inmediatamente dos disparos del IntersectionObserver en el mismo frame.',
      },
    ],
  },

  // =========================================================================
  // 23. [Senior — Debugging] Memory Leak Investigation (5 Fugas Reales)
  // =========================================================================
  {
    id: 'memory-leak-investigation',
    number: 23,
    title: 'Memory Leak Investigation: Listeners, Timers, Subs, Fetch & Retención',
    level: 'senior',
    mode: 'agente-ia',
    estimatedMinutes: 35,
    readingSeconds: 60,
    competencies: ['auditoriaIa', 'asincronia', 'testing'],
    summary:
      'Audita un monitor de aula en tiempo real con 5 fugas clásicas de memoria (event listener sin limpiar, suscripción abandonada, interval huérfano, petición sin cancelar y caché sin cota) y corrígelas con verificación tras desmontaje.',
    brief:
      'En `components/LeakyClassroomPanel.tsx` existen 5 fugas de memoria que siguen ejecutándose tras desmontar el panel y retienen arrays históricos indefinidamente en `domain/retainedLog.ts`. Identifica cada origen y corrígelo garantizando 0 suscripciones activas, 0 listeners, 0 timers y tamaño acotado de buffer.',
    acceptanceCriteria: [
      'Listener `resize` removido exactamente con la misma referencia de función en cleanup.',
      'Suscripción al `EventBus` ejecutando su función `unsubscribe()` al desmontar.',
      '`setInterval` limpiado con `clearInterval` y peticiones async canceladas con `AbortController`.',
      'Buffer en `domain/retainedLog.ts` acotado a máximo `MAX_LOG_ENTRIES = 50` entradas.',
    ],
    pivotRequirement:
      'Pivote min 35: Expón contador `getDiagnostics()` que verifique en runtime que tras `unmount()` quedan 0 listeners/timers/subs.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    bugsDocumented: [
      { id: 'b23-1', file: 'components/LeakyClassroomPanel.tsx', description: 'window.addEventListener("resize") sin removeEventListener en cleanup.' },
      { id: 'b23-2', file: 'components/LeakyClassroomPanel.tsx', description: 'bus.subscribe(...) sin invocar la función de desuscripción devuelta.' },
      { id: 'b23-3', file: 'components/LeakyClassroomPanel.tsx', description: 'setInterval activo indefinidamente tras unmount.' },
      { id: 'b23-4', file: 'components/LeakyClassroomPanel.tsx', description: 'Promesa sin AbortController ni guardia de desmontaje.' },
      { id: 'b23-5', file: 'domain/retainedLog.ts', description: 'Historial retenido acumulando entradas sin límite ni ring buffer.' },
    ],
    starterFiles: {
      'domain/retainedLog.ts': `export const MAX_LOG_ENTRIES = 50;

export function appendBoundedLog(log: readonly string[], entry: string): string[] {
  // BUG 5: retiene historial ilimitado
  return [...log, entry];
}
`,
      'services/eventBus.ts': `export type BusListener = (msg: string) => void;

export interface ClassroomBus {
  subscribe(fn: BusListener): () => void;
  emit(msg: string): void;
  listenerCount(): number;
}

export function createClassroomBus(): ClassroomBus {
  const listeners = new Set<BusListener>();
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(msg) {
      for (const fn of listeners) fn(msg);
    },
    listenerCount: () => listeners.size,
  };
}
`,
      'components/LeakyClassroomPanel.tsx': `import React, { useEffect, useState } from 'react';
import { appendBoundedLog } from '../domain/retainedLog';
import type { ClassroomBus } from '../services/eventBus';

interface PanelProps {
  bus: ClassroomBus;
  fetchStatus: (signal: AbortSignal) => Promise<string>;
  onTick?: () => void;
}

export const LeakyClassroomPanel: React.FC<PanelProps> = ({ bus, fetchStatus, onTick }) => {
  const [logs, setLogs] = useState<string[]>([]);
  const [width, setWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    bus.subscribe((m) => setLogs((prev) => appendBoundedLog(prev, m)));
    setInterval(() => {
      if (onTick) onTick();
    }, 25);
    const ctrl = new AbortController();
    void fetchStatus(ctrl.signal).then((s) => setLogs((prev) => appendBoundedLog(prev, s)));
    // BUGS 1-4: falta retornar cleanup limpiando listener, sub, timer y abort
  }, [bus, fetchStatus, onTick]);

  return (
    <section data-testid="leaky-panel">
      <div>Width: {width}</div>
      <div>Logs: {logs.length}</div>
    </section>
  );
};
`,
      'App.tsx': `import React, { useMemo } from 'react';
import { LeakyClassroomPanel } from './components/LeakyClassroomPanel';
import { createClassroomBus } from './services/eventBus';

export default function App() {
  const bus = useMemo(() => createClassroomBus(), []);
  return <LeakyClassroomPanel bus={bus} fetchStatus={async () => 'Conectado'} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render } from '@lab/test';
import { appendBoundedLog, MAX_LOG_ENTRIES } from './domain/retainedLog';
import { createClassroomBus } from './services/eventBus';
import { LeakyClassroomPanel } from './components/LeakyClassroomPanel';

describe('Memory Leak Investigation (Reto 23)', () => {
  it('acota el buffer de logs a MAX_LOG_ENTRIES para evitar retención creciente', () => {
    let log: string[] = [];
    for (let i = 0; i < 80; i += 1) {
      log = appendBoundedLog(log, 'e' + i);
    }
    expect(log).toHaveLength(MAX_LOG_ENTRIES);
    expect(log[log.length - 1]).toBe('e79');
  });

  it('limpia suscripción, interval, resize y aborta fetch tras desmontar', async () => {
    const bus = createClassroomBus();
    let ticks = 0;
    let aborted = false;
    const fetchStatus = (signal: AbortSignal) =>
      new Promise<string>((resolve) => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
        setTimeout(() => resolve('ok'), 120);
      });

    const view = render(
      React.createElement(LeakyClassroomPanel, {
        bus,
        fetchStatus,
        onTick: () => {
          ticks += 1;
        },
      })
    );
    await new Promise((r) => setTimeout(r, 35));
    expect(bus.listenerCount()).toBe(1);

    view.unmount();
    const ticksAtUnmount = ticks;
    await new Promise((r) => setTimeout(r, 80));

    expect(bus.listenerCount()).toBe(0);
    expect(ticks).toBe(ticksAtUnmount);
    expect(aborted).toBe(true);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/retainedLog.ts': `export const MAX_LOG_ENTRIES = 50;

export function appendBoundedLog(log: readonly string[], entry: string): string[] {
  const next = [...log, entry];
  if (next.length <= MAX_LOG_ENTRIES) return next;
  return next.slice(next.length - MAX_LOG_ENTRIES);
}
`,
      'services/eventBus.ts': `export type BusListener = (msg: string) => void;

export interface ClassroomBus {
  subscribe(fn: BusListener): () => void;
  emit(msg: string): void;
  listenerCount(): number;
}

export function createClassroomBus(): ClassroomBus {
  const listeners = new Set<BusListener>();
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(msg) {
      for (const fn of listeners) fn(msg);
    },
    listenerCount: () => listeners.size,
  };
}
`,
      'components/LeakyClassroomPanel.tsx': `import React, { useEffect, useState } from 'react';
import { appendBoundedLog } from '../domain/retainedLog';
import type { ClassroomBus } from '../services/eventBus';

interface PanelProps {
  bus: ClassroomBus;
  fetchStatus: (signal: AbortSignal) => Promise<string>;
  onTick?: () => void;
}

export const LeakyClassroomPanel: React.FC<PanelProps> = ({ bus, fetchStatus, onTick }) => {
  const [logs, setLogs] = useState<string[]>([]);
  const [width, setWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    const unsub = bus.subscribe((m) => setLogs((prev) => appendBoundedLog(prev, m)));
    const timer = setInterval(() => {
      if (onTick) onTick();
    }, 25);
    const ctrl = new AbortController();

    void fetchStatus(ctrl.signal)
      .then((s) => {
        if (!ctrl.signal.aborted) setLogs((prev) => appendBoundedLog(prev, s));
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('resize', onResize);
      unsub();
      clearInterval(timer);
      ctrl.abort();
    };
  }, [bus, fetchStatus, onTick]);

  return (
    <section data-testid="leaky-panel">
      <div>Width: {width}</div>
      <div>Logs: {logs.length}</div>
    </section>
  );
};
`,
      'App.tsx': `import React, { useMemo } from 'react';
import { LeakyClassroomPanel } from './components/LeakyClassroomPanel';
import { createClassroomBus } from './services/eventBus';

export default function App() {
  const bus = useMemo(() => createClassroomBus(), []);
  return <LeakyClassroomPanel bus={bus} fetchStatus={async () => 'Conectado'} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render } from '@lab/test';
import { appendBoundedLog, MAX_LOG_ENTRIES } from './domain/retainedLog';
import { createClassroomBus } from './services/eventBus';
import { LeakyClassroomPanel } from './components/LeakyClassroomPanel';

describe('Memory Leak Investigation (Reto 23)', () => {
  it('acota el buffer de logs a MAX_LOG_ENTRIES para evitar retención creciente', () => {
    let log: string[] = [];
    for (let i = 0; i < 80; i += 1) {
      log = appendBoundedLog(log, 'e' + i);
    }
    expect(log).toHaveLength(MAX_LOG_ENTRIES);
    expect(log[log.length - 1]).toBe('e79');
  });

  it('limpia suscripción, interval, resize y aborta fetch tras desmontar', async () => {
    const bus = createClassroomBus();
    let ticks = 0;
    let aborted = false;
    const fetchStatus = (signal: AbortSignal) =>
      new Promise<string>((resolve) => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
        setTimeout(() => resolve('ok'), 120);
      });

    const view = render(
      React.createElement(LeakyClassroomPanel, {
        bus,
        fetchStatus,
        onTick: () => {
          ticks += 1;
        },
      })
    );
    await new Promise((r) => setTimeout(r, 35));
    expect(bus.listenerCount()).toBe(1);

    view.unmount();
    const ticksAtUnmount = ticks;
    await new Promise((r) => setTimeout(r, 80));

    expect(bus.listenerCount()).toBe(0);
    expect(ticks).toBe(ticksAtUnmount);
    expect(aborted).toBe(true);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { appendBoundedLog, MAX_LOG_ENTRIES } from './domain/retainedLog';

describe('Hidden Checks Reto 23', () => {
  it('no altera entradas cuando está bajo el límite', () => {
    expect(appendBoundedLog(['a'], 'b')).toEqual(['a', 'b']);
    expect(MAX_LOG_ENTRIES).toBe(50);
  });
});`,
    rubric: [
      { id: 'r23-cleanup', label: 'Cleanup exacto de resize, bus, setInterval y AbortController', weight: 60 },
      { id: 'r23-bounded', label: 'Buffer circular/acotado para evitar retención de memoria', weight: 25 },
      { id: 'r23-arch', label: 'Pureza de domain/ y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q23-1',
        question: '¿Cómo demuestras en DevTools (Heap Snapshot) que un componente desmontado sigue retenido por un listener?',
        keyPoints: ['Comparar snapshots antes y después de montar/desmontar', 'Retainers hacia FiberNode o closures del EventTarget'],
        sampleAnswer: 'Tomas un snapshot antes de abrir el panel, lo abres y cierras, fuerzas GC y comparas snapshots filtrando Detached DOM / closures; los Retainers apuntan al closure capturado en window o EventBus.',
      },
      {
        id: 'q23-2',
        question: '¿Por qué es obligatorio pasar la MISMA referencia de función a `removeEventListener`?',
        keyPoints: ['Identidad por referencia en JS', 'Una arrow nueva no desregistra la anterior'],
        sampleAnswer: 'removeEventListener compara punteros a función; pasar `() => ...` registra una instancia nueva que jamás coincidirá en removeEventListener.',
      },
    ],
  },

  // =========================================================================
  // 24. [Senior] Performance Engineering (10.000 filas, Virtualización, Memo, Profiling)
  // =========================================================================
  {
    id: 'performance-engineering-10k',
    number: 24,
    title: 'Performance Engineering: Virtualización 10.000 Registros & Profiling',
    level: 'senior',
    mode: 'refactoring',
    estimatedMinutes: 45,
    readingSeconds: 60,
    competencies: ['refactoring', 'cleanArchitecture', 'testing'],
    summary:
      'Optimiza una tabla de 10.000 registros que recalcula y renderiza todo en cada pulsación: calcula ventana virtualizada O(1), separa estado local de búsqueda y mide mejora antes/después.',
    brief:
      'Una vista escolar de 10.000 alumnos ordena todo en cada render sin memoización y pinta los 10.000 nodos DOM a la vez. Implementa `computeVirtualWindow` y `filterAndSortRecords` en `domain/virtualWindow.ts` y optimiza `components/RecordsTable.tsx` para renderizar únicamente el rango visible (`<= 30` filas en el DOM) y evitar re-cálculos cuando solo cambia el desplazamiento `scrollTop`.',
    acceptanceCriteria: [
      '`computeVirtualWindow(totalCount, scrollTop, viewportHeight, rowHeight, overscan)` calcula `{ startIndex, endIndex, offsetTop, totalHeight }` en O(1).',
      'El DOM montado con 10.000 registros contiene únicamente la ventana visible (`<= 35` nodos `<li>`).',
      '`filterAndSortRecords` memorizado independientemente de `scrollTop` (desplazar no reordena 10k ítems).',
      'Benchmark verificado en `suite.test.ts` comprobando renderizado rápido con 10.000 elementos.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade callback `onVisibleRangeChange(start, end)` sin provocar re-renders en el padre si el rango entero no ha cambiado.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/virtualWindow.ts': `export interface StudentMetricRow {
  readonly id: string;
  readonly name: string;
  readonly score: number;
}

export interface VirtualWindow {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly offsetTop: number;
  readonly totalHeight: number;
}

export function computeVirtualWindow(
  totalCount: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  overscan = 2
): VirtualWindow {
  // BUG: devuelve rango completo [0, totalCount)
  void scrollTop;
  void viewportHeight;
  void overscan;
  return {
    startIndex: 0,
    endIndex: totalCount,
    offsetTop: 0,
    totalHeight: totalCount * rowHeight,
  };
}

export function buildDataset(count: number): StudentMetricRow[] {
  const out: StudentMetricRow[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({ id: 'r-' + i, name: 'Alumno ' + i, score: (i * 17) % 101 });
  }
  return out;
}
`,
      'components/RecordsTable.tsx': `import React, { useState } from 'react';
import { computeVirtualWindow, type StudentMetricRow } from '../domain/virtualWindow';

interface RecordsTableProps {
  rows: readonly StudentMetricRow[];
  rowHeight?: number;
  viewportHeight?: number;
}

export const RecordsTable: React.FC<RecordsTableProps> = ({
  rows,
  rowHeight = 32,
  viewportHeight = 320,
}) => {
  const [scrollTop, setScrollTop] = useState(0);
  const [query, setQuery] = useState('');

  // BUG: filtra y ordena en cada scroll y renderiza demasiados nodos
  const sorted = [...rows]
    .filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.score - a.score);

  const win = computeVirtualWindow(sorted.length, scrollTop, viewportHeight, rowHeight);
  const slice = sorted.slice(win.startIndex, win.endIndex);

  return (
    <section>
      <input
        aria-label="Filtrar alumnos"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div
        style={{ height: viewportHeight + 'px', overflowY: 'auto' }}
        onScroll={(e) => setScrollTop((e.target as HTMLElement).scrollTop)}
      >
        <ul data-testid="visible-list">
          {slice.map((r) => (
            <li key={r.id}>
              {r.name} — {r.score}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
`,
      'App.tsx': `import React, { useMemo } from 'react';
import { buildDataset } from './domain/virtualWindow';
import { RecordsTable } from './components/RecordsTable';

export default function App() {
  const rows = useMemo(() => buildDataset(10000), []);
  return <RecordsTable rows={rows} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render } from '@lab/test';
import { buildDataset, computeVirtualWindow } from './domain/virtualWindow';
import { RecordsTable } from './components/RecordsTable';

describe('Performance Engineering 10k & Virtualización (Reto 24)', () => {
  it('computeVirtualWindow calcula rango exacto O(1) con overscan', () => {
    const win = computeVirtualWindow(10000, 3200, 320, 32, 2);
    expect(win.startIndex).toBe(98);
    expect(win.endIndex).toBe(112);
    expect(win.offsetTop).toBe(98 * 32);
    expect(win.totalHeight).toBe(320000);
  });

  it('monta 10.000 registros manteniendo <= 20 nodos DOM visibles rápidamente', async () => {
    const rows = buildDataset(10000);
    const t0 = performance.now();
    const view = render(React.createElement(RecordsTable, { rows, rowHeight: 32, viewportHeight: 320 }));
    await new Promise((r) => setTimeout(r, 20));
    const elapsed = performance.now() - t0;
    const listEl = view.getByTestId('visible-list');
    expect(listEl.querySelectorAll('li').length).toBeLessThan(25);
    expect(elapsed).toBeLessThan(400);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/virtualWindow.ts': `export interface StudentMetricRow {
  readonly id: string;
  readonly name: string;
  readonly score: number;
}

export interface VirtualWindow {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly offsetTop: number;
  readonly totalHeight: number;
}

export function computeVirtualWindow(
  totalCount: number,
  scrollTop: number,
  viewportHeight: number,
  rowHeight: number,
  overscan = 2
): VirtualWindow {
  if (totalCount <= 0 || rowHeight <= 0) {
    return { startIndex: 0, endIndex: 0, offsetTop: 0, totalHeight: 0 };
  }
  const safeScroll = Math.max(0, scrollTop);
  const firstVisible = Math.floor(safeScroll / rowHeight);
  const visibleCount = Math.ceil(viewportHeight / rowHeight);
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(totalCount, firstVisible + visibleCount + overscan);
  return {
    startIndex,
    endIndex,
    offsetTop: startIndex * rowHeight,
    totalHeight: totalCount * rowHeight,
  };
}

export function filterAndSortRecords(
  rows: readonly StudentMetricRow[],
  query: string
): StudentMetricRow[] {
  const q = query.trim().toLowerCase();
  const filtered = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : [...rows];
  return filtered.sort((a, b) => b.score - a.score);
}

export function buildDataset(count: number): StudentMetricRow[] {
  const out: StudentMetricRow[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push({ id: 'r-' + i, name: 'Alumno ' + i, score: (i * 17) % 101 });
  }
  return out;
}
`,
      'components/RecordsTable.tsx': `import React, { useMemo, useState } from 'react';
import {
  computeVirtualWindow,
  filterAndSortRecords,
  type StudentMetricRow,
} from '../domain/virtualWindow';

interface RecordsTableProps {
  rows: readonly StudentMetricRow[];
  rowHeight?: number;
  viewportHeight?: number;
}

export const RecordsTable: React.FC<RecordsTableProps> = ({
  rows,
  rowHeight = 32,
  viewportHeight = 320,
}) => {
  const [scrollTop, setScrollTop] = useState(0);
  const [query, setQuery] = useState('');

  const sorted = useMemo(() => filterAndSortRecords(rows, query), [rows, query]);
  const win = useMemo(
    () => computeVirtualWindow(sorted.length, scrollTop, viewportHeight, rowHeight, 2),
    [sorted.length, scrollTop, viewportHeight, rowHeight]
  );
  const slice = useMemo(
    () => sorted.slice(win.startIndex, win.endIndex),
    [sorted, win.startIndex, win.endIndex]
  );

  return (
    <section>
      <input
        aria-label="Filtrar alumnos"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div
        style={{ height: viewportHeight + 'px', overflowY: 'auto' }}
        onScroll={(e) => setScrollTop((e.target as HTMLElement).scrollTop)}
      >
        <div style={{ height: win.totalHeight + 'px', position: 'relative' }}>
          <ul data-testid="visible-list" style={{ paddingTop: win.offsetTop + 'px' }}>
            {slice.map((r) => (
              <li key={r.id}>{r.name} — {r.score}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
`,
      'App.tsx': `import React, { useMemo } from 'react';
import { buildDataset } from './domain/virtualWindow';
import { RecordsTable } from './components/RecordsTable';

export default function App() {
  const rows = useMemo(() => buildDataset(10000), []);
  return <RecordsTable rows={rows} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render } from '@lab/test';
import { buildDataset, computeVirtualWindow } from './domain/virtualWindow';
import { RecordsTable } from './components/RecordsTable';

describe('Performance Engineering 10k & Virtualización (Reto 24)', () => {
  it('computeVirtualWindow calcula rango exacto O(1) con overscan', () => {
    const win = computeVirtualWindow(10000, 3200, 320, 32, 2);
    expect(win.startIndex).toBe(98);
    expect(win.endIndex).toBe(112);
    expect(win.offsetTop).toBe(98 * 32);
    expect(win.totalHeight).toBe(320000);
  });

  it('monta 10.000 registros manteniendo <= 20 nodos DOM visibles rápidamente', async () => {
    const rows = buildDataset(10000);
    const t0 = performance.now();
    const view = render(React.createElement(RecordsTable, { rows, rowHeight: 32, viewportHeight: 320 }));
    await new Promise((r) => setTimeout(r, 20));
    const elapsed = performance.now() - t0;
    const listEl = view.getByTestId('visible-list');
    expect(listEl.querySelectorAll('li').length).toBeLessThan(25);
    expect(elapsed).toBeLessThan(400);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { computeVirtualWindow } from './domain/virtualWindow';

describe('Hidden Checks Reto 24', () => {
  it('maneja lista vacía y scrollTop negativo sin desbordar índices', () => {
    expect(computeVirtualWindow(0, 100, 320, 32)).toEqual({ startIndex: 0, endIndex: 0, offsetTop: 0, totalHeight: 0 });
    expect(computeVirtualWindow(10, -50, 320, 32).startIndex).toBe(0);
  });
});`,
    rubric: [
      { id: 'r24-virt', label: 'Ventana virtualizada O(1) y DOM acotado', weight: 40 },
      { id: 'r24-memo', label: 'Separación de dependencias (query vs scrollTop)', weight: 30 },
      { id: 'r24-bench', label: 'Medición comparativa verificable', weight: 15 },
      { id: 'r24-arch', label: 'Pureza de domain/ y complejidad <= 6', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q24-1',
        question: '¿Cómo demuestras con evidencia qué causaba el cuello de botella antes de añadir `useMemo` a ciegas?',
        keyPoints: ['React Profiler flamegraph', 'Performance panel / Scripting vs Rendering/Layout DOM nodes'],
        sampleAnswer: 'Midiendo con React Profiler y Chrome Performance: antes el coste dominaba por commit/layout de 10.000 nodos DOM y `sort` O(n log n) en cada evento onScroll.',
      },
      {
        id: 'q24-2',
        question: '¿Qué compensación introduce el `overscan` en una lista virtualizada?',
        keyPoints: ['Suaviza flashes en scroll rápido', 'Aumenta ligeramente nodos montados'],
        sampleAnswer: 'Renderizar 2-5 filas extra arriba y abajo evita parpadeos en blanco al hacer scroll rápido a costa de unos pocos nodos DOM adicionales constantes O(1).',
      },
    ],
  },

  // =========================================================================
  // 25. [Senior — Testing] Advanced Testing Suite (Unit, Integration, Component, Spy, Clock, Regression)
  // =========================================================================
  {
    id: 'advanced-testing-suite',
    number: 25,
    title: 'Advanced Testing: Suite Completa, Spies, Timers & Casos Negativos',
    level: 'senior',
    mode: 'refactoring',
    estimatedMinutes: 40,
    readingSeconds: 60,
    competencies: ['testing', 'tsEstricto', 'asincronia'],
    summary:
      'Construye una suite de pruebas real sobre un motor de sesiones de examen: unit, integración, componente, async, regresión, mocking/spy, clock simulado y casos negativos cubriendo todas las ramas.',
    brief:
      'Recibes el módulo `domain/sessionGrader.ts` y `components/SessionSubmitBox.tsx` con un bug sutil de redondeo en notas y sin tests reales en `suite.test.ts`. Corrige el bug de regresión (nunca redondear aprobados por debajo del umbral real) y escribe la suite completa verificando ramas positivas y negativas, llamadas spy (`fn`) y caducidad temporal con clock inyectado.',
    acceptanceCriteria: [
      'Bug de regresión corregido: `isPassingGrade(score, total)` compara ratio real sin falsos aprobados por `Math.round`.',
      'Unit tests + casos negativos (`total <= 0`, `score < 0`, `score > total`, sesión expirada).',
      'Integration + Component tests verificando envío async con spy (`fn()`), deshabilitado durante carga y error recuperable.',
      'Tests de expiración temporal determinista usando clock inyectado (equivalente a fake timers).',
    ],
    pivotRequirement:
      'Pivote min 35: Añade regla de penalización tardía (-15% si se entrega después de `deadlineMs`) con tests de regresión.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    bugsDocumented: [
      { id: 'b25-1', file: 'domain/sessionGrader.ts', description: 'isPassingGrade redondea 49.6% a 50% concediendo falsos aprobados.' },
    ],
    starterFiles: {
      'domain/sessionGrader.ts': `export interface AttemptInput {
  readonly correct: number;
  readonly total: number;
  readonly submittedAt: number;
  readonly deadlineAt: number;
}

export type GradeOutcome =
  | { readonly ok: true; readonly pct: number; readonly passed: boolean }
  | { readonly ok: false; readonly reason: 'invalid_bounds' | 'expired' };

export function evaluateAttempt(input: AttemptInput): GradeOutcome {
  if (input.total <= 0 || input.correct < 0 || input.correct > input.total) {
    return { ok: false, reason: 'invalid_bounds' };
  }
  if (input.submittedAt > input.deadlineAt) {
    return { ok: false, reason: 'expired' };
  }
  const rawPct = (input.correct / input.total) * 100;
  // BUG de regresión: redondeo previo al umbral convierte 49.6% en aprobado (50%)
  const pct = Math.round(rawPct);
  return { ok: true, pct, passed: pct >= 50 };
}
`,
      'components/SessionSubmitBox.tsx': `import React, { useState } from 'react';
import { evaluateAttempt, type GradeOutcome } from '../domain/sessionGrader';

interface SubmitBoxProps {
  total: number;
  deadlineAt: number;
  now?: () => number;
  onPersist: (outcome: GradeOutcome) => Promise<void>;
}

export const SessionSubmitBox: React.FC<SubmitBoxProps> = ({
  total,
  deadlineAt,
  now = () => Date.now(),
  onPersist,
}) => {
  const [correct, setCorrect] = useState(0);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const submit = async () => {
    const res = evaluateAttempt({ correct, total, submittedAt: now(), deadlineAt });
    if (!res.ok) {
      setStatus('error');
      setMessage(res.reason);
      return;
    }
    setStatus('saving');
    try {
      await onPersist(res);
      setStatus('saved');
      setMessage(res.passed ? 'Aprobado' : 'Suspendido');
    } catch {
      setStatus('error');
      setMessage('Error guardando');
    }
  };

  return (
    <section>
      <input
        aria-label="Aciertos"
        type="number"
        value={correct}
        onChange={(e) => setCorrect(Number(e.target.value))}
      />
      <button type="button" disabled={status === 'saving'} onClick={() => void submit()}>
        Entregar
      </button>
      <p data-testid="submit-msg">{message}</p>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { SessionSubmitBox } from './components/SessionSubmitBox';

export default function App() {
  return <SessionSubmitBox total={10} deadlineAt={Date.now() + 60000} onPersist={async () => {}} />;
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { evaluateAttempt } from './domain/sessionGrader';

// TODO: escribe unit tests, regresión (<50% real no aprueba), async spy, fake clock y casos negativos
describe('Advanced Testing Suite (Reto 25)', () => {
  it('caso básico placeholder', () => {
    const res = evaluateAttempt({ correct: 5, total: 10, submittedAt: 100, deadlineAt: 200 });
    expect(res.ok).toBe(true);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/sessionGrader.ts': `export interface AttemptInput {
  readonly correct: number;
  readonly total: number;
  readonly submittedAt: number;
  readonly deadlineAt: number;
}

export type GradeOutcome =
  | { readonly ok: true; readonly pct: number; readonly passed: boolean }
  | { readonly ok: false; readonly reason: 'invalid_bounds' | 'expired' };

export function evaluateAttempt(input: AttemptInput): GradeOutcome {
  if (input.total <= 0 || input.correct < 0 || input.correct > input.total) {
    return { ok: false, reason: 'invalid_bounds' };
  }
  if (input.submittedAt > input.deadlineAt) {
    return { ok: false, reason: 'expired' };
  }
  const rawPct = (input.correct / input.total) * 100;
  const pct = Math.round(rawPct * 10) / 10;
  return { ok: true, pct, passed: rawPct >= 50 };
}
`,
      'components/SessionSubmitBox.tsx': `import React, { useState } from 'react';
import { evaluateAttempt, type GradeOutcome } from '../domain/sessionGrader';

interface SubmitBoxProps {
  total: number;
  deadlineAt: number;
  now?: () => number;
  onPersist: (outcome: GradeOutcome) => Promise<void>;
}

export const SessionSubmitBox: React.FC<SubmitBoxProps> = ({
  total,
  deadlineAt,
  now = () => Date.now(),
  onPersist,
}) => {
  const [correct, setCorrect] = useState(0);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const submit = async () => {
    const res = evaluateAttempt({ correct, total, submittedAt: now(), deadlineAt });
    if (!res.ok) {
      setStatus('error');
      setMessage(res.reason);
      return;
    }
    setStatus('saving');
    try {
      await onPersist(res);
      setStatus('saved');
      setMessage(res.passed ? 'Aprobado' : 'Suspendido');
    } catch {
      setStatus('error');
      setMessage('Error guardando');
    }
  };

  return (
    <section>
      <input
        aria-label="Aciertos"
        type="number"
        value={correct}
        onChange={(e) => setCorrect(Number(e.target.value))}
      />
      <button type="button" disabled={status === 'saving'} onClick={() => void submit()}>
        Entregar
      </button>
      <p data-testid="submit-msg">{message}</p>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { SessionSubmitBox } from './components/SessionSubmitBox';

export default function App() {
  return <SessionSubmitBox total={10} deadlineAt={Date.now() + 60000} onPersist={async () => {}} />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, fn, render, fireEvent, waitFor } from '@lab/test';
import { evaluateAttempt } from './domain/sessionGrader';
import { SessionSubmitBox } from './components/SessionSubmitBox';

describe('Advanced Testing Suite (Reto 25)', () => {
  it('regresión: 496/1000 (49.6%) NO debe aprobar por redondeo', () => {
    const r = evaluateAttempt({ correct: 496, total: 1000, submittedAt: 100, deadlineAt: 200 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.passed).toBe(false);
    }
  });

  it('casos negativos: límites inválidos y expiración temporal', () => {
    expect(evaluateAttempt({ correct: -1, total: 10, submittedAt: 0, deadlineAt: 10 }))
      .toEqual({ ok: false, reason: 'invalid_bounds' });
    expect(evaluateAttempt({ correct: 11, total: 10, submittedAt: 0, deadlineAt: 10 }))
      .toEqual({ ok: false, reason: 'invalid_bounds' });
    expect(evaluateAttempt({ correct: 5, total: 10, submittedAt: 250, deadlineAt: 200 }))
      .toEqual({ ok: false, reason: 'expired' });
  });

  it('integración componente + spy + clock simulado + fallo persistencia', async () => {
    let clock = 50;
    const persistSpy = fn(async () => {});
    const view = render(
      React.createElement(SessionSubmitBox, {
        total: 10,
        deadlineAt: 100,
        now: () => clock,
        onPersist: persistSpy,
      })
    );
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.change(view.getByLabelText('Aciertos'), { target: { value: '6' } });
    fireEvent.click(view.getByText('Entregar'));
    await waitFor(() => expect(view.getByTestId('submit-msg').textContent).toBe('Aprobado'));
    expect(persistSpy).toHaveBeenCalledTimes(1);

    clock = 150;
    fireEvent.click(view.getByText('Entregar'));
    await waitFor(() => expect(view.getByTestId('submit-msg').textContent).toBe('expired'));
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { evaluateAttempt } from './domain/sessionGrader';

describe('Hidden Checks Reto 25', () => {
  it('protege que 499/1000 sea false y 500/1000 sea true', () => {
    const low = evaluateAttempt({ correct: 499, total: 1000, submittedAt: 1, deadlineAt: 10 });
    const exact = evaluateAttempt({ correct: 500, total: 1000, submittedAt: 1, deadlineAt: 10 });
    expect(low.ok && !low.passed).toBe(true);
    expect(exact.ok && exact.passed).toBe(true);
  });
});`,
    rubric: [
      { id: 'r25-reg', label: 'Corrección de bug de regresión (49.6% no aprueba)', weight: 30 },
      { id: 'r25-neg', label: 'Cobertura real de ramas negativas e invariantes', weight: 30 },
      { id: 'r25-int', label: 'Tests de componente + spy async + clock simulado', weight: 25 },
      { id: 'r25-clean', label: 'Sin tests triviales ni mocks excesivos', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q25-1',
        question: '¿Por qué un 100% de line coverage puede seguir ocultando bugs graves como el de redondeo?',
        keyPoints: ['Cobertura ejecuta líneas pero no verifica condiciones límite', 'Falta mutation/boundary testing'],
        sampleAnswer: 'Pasar por una línea con 5/10 cubre el 100% de ramas sin detectar que `Math.round` aprueba un 49.6%. Solo casos límite (496/1000) detectan el defecto.',
      },
      {
        id: 'q25-2',
        question: '¿Qué diferencia hay entre verificar `expect(spy).toHaveBeenCalledTimes(1)` y asertar detalles internos de estado privado?',
        keyPoints: ['Contrato observable con colaborador externo vs detalle de implementación'],
        sampleAnswer: 'Asertar la llamada al puerto inyectado valida el contrato observable entre UI y persistencia sin acoplar el test a nombres de estados internos.',
      },
    ],
  },

  // =========================================================================
  // 26. [Senior — Arquitectura] Plugin Architecture (Registry, Toposort, Isolation)
  // =========================================================================
  {
    id: 'plugin-architecture-core',
    number: 26,
    title: 'Arquitectura de Plugins Extensible: Contratos, Dependencias & Aislamiento',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 45,
    readingSeconds: 60,
    competencies: ['cleanArchitecture', 'tsEstricto', 'testing'],
    summary:
      'Diseña un núcleo extensible de plugins con contratos tipados, registro, ordenación topológica de dependencias, detección de ciclos y aislamiento de fallos sin modificar el core.',
    brief:
      'En `domain/pluginHost.ts` construye `createPluginHost<TContext>()`: permite registrar plugins con `id`, `dependencies`, `init(ctx)` y `dispose(ctx)`. Al iniciar (`boot(ctx)`), resuelve el orden topológico de inicialización, detecta ciclos o dependencias faltantes con error explícito y aísla excepciones dentro de `init()` para que un plugin defectuoso no tumbe al resto.',
    acceptanceCriteria: [
      'Contratos genéricos tipados `PluginSpec<TContext>` sin `any`.',
      'Ordenación topológica de dependencias (ej. si B depende de A, A se inicializa antes que B).',
      'Detección de ciclos y dependencias faltantes.',
      'Aislamiento de errores por plugin retornando informe de estado (`ready` | `failed`) sin modificar el core.',
    ],
    pivotRequirement:
      'Pivote min 35: Implementa `shutdown(ctx)` que ejecute `dispose` exactamente en orden inverso al de arranque.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/pluginHost.ts': `export interface PluginSpec<TContext> {
  readonly id: string;
  readonly dependencies?: readonly string[];
  init(ctx: TContext): void;
  dispose?(ctx: TContext): void;
}

export interface PluginBootReport {
  readonly initialized: readonly string[];
  readonly failed: ReadonlyArray<{ readonly id: string; readonly error: string }>;
}

export class PluginHost<TContext> {
  private readonly plugins = new Map<string, PluginSpec<TContext>>();

  register(plugin: PluginSpec<TContext>): void {
    // TODO: guarda plugin evitando ids duplicados
    void plugin;
  }

  boot(ctx: TContext): PluginBootReport {
    // TODO: orden topológico, detección ciclos/faltantes y try/catch por plugin
    void ctx;
    return { initialized: [], failed: [] };
  }

  shutdown(ctx: TContext): void {
    void ctx;
  }

  size(): number {
    return this.plugins.size;
  }
}
`,
      'App.tsx': `import React from 'react';
import { PluginHost } from './domain/pluginHost';

export default function App() {
  const host = new PluginHost<{ log: string[] }>();
  host.register({ id: 'core-telemetry', init: (c) => c.log.push('core') });
  const report = host.boot({ log: [] });
  return (
    <main>
      <h2>Plugin Architecture</h2>
      <div data-testid="plugins-ok">Inicializados: {report.initialized.join(', ')}</div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { PluginHost } from './domain/pluginHost';

describe('Plugin Architecture (Reto 26)', () => {
  it('inicializa plugins en orden topológico por dependencias', () => {
    const order: string[] = [];
    const host = new PluginHost<string[]>();
    host.register({ id: 'ui', dependencies: ['auth'], init: (o) => o.push('ui') });
    host.register({ id: 'auth', init: (o) => o.push('auth') });
    const rep = host.boot(order);
    expect(rep.initialized).toEqual(['auth', 'ui']);
    expect(order).toEqual(['auth', 'ui']);
  });

  it('aísla excepciones de un plugin sin detener al resto', () => {
    const host = new PluginHost<string[]>();
    host.register({ id: 'bad', init: () => { throw new Error('boom'); } });
    host.register({ id: 'good', init: (o) => o.push('good') });
    const rep = host.boot([]);
    expect(rep.initialized).toEqual(['good']);
    expect(rep.failed).toEqual([{ id: 'bad', error: 'boom' }]);
  });

  it('detecta ciclos de dependencias con error claro', () => {
    const host = new PluginHost<string[]>();
    host.register({ id: 'a', dependencies: ['b'], init: () => {} });
    host.register({ id: 'b', dependencies: ['a'], init: () => {} });
    expect(() => host.boot([])).toThrow(/ciclo/i);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/pluginHost.ts': `export interface PluginSpec<TContext> {
  readonly id: string;
  readonly dependencies?: readonly string[];
  init(ctx: TContext): void;
  dispose?(ctx: TContext): void;
}

export interface PluginBootReport {
  readonly initialized: readonly string[];
  readonly failed: ReadonlyArray<{ readonly id: string; readonly error: string }>;
}

export class PluginHost<TContext> {
  private readonly plugins = new Map<string, PluginSpec<TContext>>();
  private bootedOrder: string[] = [];

  register(plugin: PluginSpec<TContext>): void {
    if (this.plugins.has(plugin.id)) {
      throw new Error('Plugin duplicado: ' + plugin.id);
    }
    this.plugins.set(plugin.id, plugin);
  }

  private resolveOrder(): PluginSpec<TContext>[] {
    const state = new Map<string, 0 | 1 | 2>();
    const ordered: PluginSpec<TContext>[] = [];

    const visit = (id: string) => {
      const s = state.get(id) ?? 0;
      if (s === 1) throw new Error('Ciclo de dependencias detectado en plugin: ' + id);
      if (s === 2) return;
      const spec = this.plugins.get(id);
      if (!spec) throw new Error('Dependencia faltante: ' + id);
      state.set(id, 1);
      for (const dep of spec.dependencies ?? []) {
        visit(dep);
      }
      state.set(id, 2);
      ordered.push(spec);
    };

    for (const id of this.plugins.keys()) {
      visit(id);
    }
    return ordered;
  }

  boot(ctx: TContext): PluginBootReport {
    const ordered = this.resolveOrder();
    const initialized: string[] = [];
    const failed: Array<{ readonly id: string; readonly error: string }> = [];
    const failedIds = new Set<string>();

    for (const plugin of ordered) {
      const brokenDep = (plugin.dependencies ?? []).find((d) => failedIds.has(d));
      if (brokenDep) {
        failedIds.add(plugin.id);
        failed.push({ id: plugin.id, error: 'Dependencia fallida: ' + brokenDep });
        continue;
      }
      try {
        plugin.init(ctx);
        initialized.push(plugin.id);
      } catch (err: unknown) {
        failedIds.add(plugin.id);
        failed.push({
          id: plugin.id,
          error: err instanceof Error ? err.message : 'Fallo desconocido',
        });
      }
    }

    this.bootedOrder = initialized;
    return { initialized, failed };
  }

  shutdown(ctx: TContext): void {
    for (let i = this.bootedOrder.length - 1; i >= 0; i -= 1) {
      const spec = this.plugins.get(this.bootedOrder[i]);
      try {
        if (spec?.dispose) spec.dispose(ctx);
      } catch {
        // Aislar fallos durante apagado
      }
    }
    this.bootedOrder = [];
  }

  size(): number {
    return this.plugins.size;
  }
}
`,
      'App.tsx': `import React from 'react';
import { PluginHost } from './domain/pluginHost';

export default function App() {
  const host = new PluginHost<{ log: string[] }>();
  host.register({ id: 'core-telemetry', init: (c) => c.log.push('core') });
  const report = host.boot({ log: [] });
  return (
    <main>
      <h2>Plugin Architecture</h2>
      <div data-testid="plugins-ok">Inicializados: {report.initialized.join(', ')}</div>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { PluginHost } from './domain/pluginHost';

describe('Plugin Architecture (Reto 26)', () => {
  it('inicializa plugins en orden topológico por dependencias', () => {
    const order: string[] = [];
    const host = new PluginHost<string[]>();
    host.register({ id: 'ui', dependencies: ['auth'], init: (o) => o.push('ui') });
    host.register({ id: 'auth', init: (o) => o.push('auth') });
    const rep = host.boot(order);
    expect(rep.initialized).toEqual(['auth', 'ui']);
    expect(order).toEqual(['auth', 'ui']);
  });

  it('aísla excepciones de un plugin sin detener al resto', () => {
    const host = new PluginHost<string[]>();
    host.register({ id: 'bad', init: () => { throw new Error('boom'); } });
    host.register({ id: 'good', init: (o) => o.push('good') });
    const rep = host.boot([]);
    expect(rep.initialized).toEqual(['good']);
    expect(rep.failed).toEqual([{ id: 'bad', error: 'boom' }]);
  });

  it('detecta ciclos de dependencias con error claro', () => {
    const host = new PluginHost<string[]>();
    host.register({ id: 'a', dependencies: ['b'], init: () => {} });
    host.register({ id: 'b', dependencies: ['a'], init: () => {} });
    expect(() => host.boot([])).toThrow(/ciclo/i);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { PluginHost } from './domain/pluginHost';

describe('Hidden Checks Reto 26', () => {
  it('rechaza dependencia faltante y ejecuta shutdown inverso', () => {
    const host = new PluginHost<string[]>();
    const closed: string[] = [];
    host.register({ id: 'a', init: () => {}, dispose: () => closed.push('a') });
    host.register({ id: 'b', dependencies: ['a'], init: () => {}, dispose: () => closed.push('b') });
    host.boot([]);
    host.shutdown([]);
    expect(closed).toEqual(['b', 'a']);
  });
});`,
    rubric: [
      { id: 'r26-topo', label: 'Ordenación topológica y detección de ciclos', weight: 35 },
      { id: 'r26-iso', label: 'Aislamiento de fallos en init y dependencias rotas', weight: 30 },
      { id: 'r26-ocp', label: 'Contratos tipados sin modificar el núcleo', weight: 20 },
      { id: 'r26-life', label: 'Ciclo de vida dispose inverso', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q26-1',
        question: '¿Cómo cumple esta arquitectura el principio Open/Closed (OCP)?',
        keyPoints: ['Core depende de interfaz PluginSpec', 'Nuevas capacidades se registran sin editar PluginHost'],
        sampleAnswer: 'El núcleo solo conoce la interfaz PluginSpec<TContext>; añadir exportación CSV o analítica implica registrar un nuevo plugin sin tocar el código del host.',
      },
      {
        id: 'q26-2',
        question: '¿Qué debe pasar con un plugin B si su dependencia A falla durante `boot()`?',
        keyPoints: ['Fail-fast selectivo de dependientes', 'Resto de plugins independientes continúan'],
        sampleAnswer: 'Marcamos B como fallido por dependencia rota sin ejecutar su init() sobre un contexto parcial, mientras plugins de otras ramas siguen cargando normalmente.',
      },
    ],
  },

  // =========================================================================
  // 27. [Senior] Offline-First Synchronization Engine
  // =========================================================================
  {
    id: 'offline-first-sync-engine',
    number: 27,
    title: 'Offline-First Sync: Cola Idempotente, Conflictos & Recuperación',
    level: 'senior',
    mode: 'a-mano',
    estimatedMinutes: 45,
    readingSeconds: 60,
    competencies: ['asincronia', 'cleanArchitecture', 'tsEstricto', 'testing'],
    summary:
      'Construye una cola offline-first con claves idempotentes, reintentos limitados (`maxRetries = 3`), resolución determinista de conflictos por versión y recuperación tras reiniciar.',
    brief:
      'En aulas con mala conexión, las notas se encolan en local. Implementa en `domain/offlineQueue.ts` las funciones puras `enqueueMutation` (idempotente por `opId`), `markSyncSuccess`, `markSyncRetryOrDeadLetter` (máx 3 reintentos) y `resolveRecordConflict` (mayor `version`, desempate por `updatedAt` determinista). Serializa y recupera el estado completo en `services/syncRunner.ts`.',
    acceptanceCriteria: [
      'Deduplicación estricta por `opId` al encolar la misma mutación dos veces.',
      'Reintentos limitados (`MAX_RETRIES = 3`); tras el 3er fallo pasa a estado `dead_letter`.',
      'Resolución de conflictos determinista (`version` mayor gana; en empate gana mayor `updatedAt`).',
      'Recuperación limpia tras serializar/deserializar cola persistida.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade parámetro de estado de red (`isOnline`) que pause el vaciado de cola en offline sin consumir `retries`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/offlineQueue.ts': `export type SyncStatus = 'pending' | 'dead_letter';

export interface QueuedMutation {
  readonly opId: string;
  readonly entityId: string;
  readonly score: number;
  readonly baseVersion: number;
  readonly retries: number;
  readonly status: SyncStatus;
  readonly updatedAt: number;
}

export interface ServerRecord {
  readonly entityId: string;
  readonly score: number;
  readonly version: number;
  readonly updatedAt: number;
}

export const MAX_RETRIES = 3;

export function enqueueMutation(
  queue: readonly QueuedMutation[],
  incoming: Omit<QueuedMutation, 'retries' | 'status'>
): QueuedMutation[] {
  // TODO: idempotente por opId
  void incoming;
  return [...queue];
}

export function markAttemptFailed(
  queue: readonly QueuedMutation[],
  opId: string
): QueuedMutation[] {
  // TODO: incrementa retries; si >= MAX_RETRIES pasa a 'dead_letter'
  void opId;
  return [...queue];
}

export function resolveRecordConflict(local: ServerRecord, remote: ServerRecord): ServerRecord {
  // TODO: mayor version o mayor updatedAt determinista
  void local;
  return remote;
}
`,
      'services/syncRunner.ts': `import { markAttemptFailed, type QueuedMutation } from '../domain/offlineQueue';

export interface SyncTransport {
  push(mutation: QueuedMutation): Promise<'ok' | 'retryable_error'>;
}

export async function flushOfflineQueue(
  initialQueue: readonly QueuedMutation[],
  transport: SyncTransport,
  isOnline: boolean
): Promise<QueuedMutation[]> {
  if (!isOnline) return [...initialQueue];
  let queue = [...initialQueue];
  for (const op of initialQueue) {
    if (op.status !== 'pending') continue;
    try {
      const res = await transport.push(op);
      if (res === 'ok') {
        queue = queue.filter((x) => x.opId !== op.opId);
      } else {
        queue = markAttemptFailed(queue, op.opId);
      }
    } catch {
      queue = markAttemptFailed(queue, op.opId);
    }
  }
  return queue;
}
`,
      'App.tsx': `import React from 'react';
import { resolveRecordConflict } from './domain/offlineQueue';

export default function App() {
  const winner = resolveRecordConflict(
    { entityId: 's1', score: 80, version: 2, updatedAt: 100 },
    { entityId: 's1', score: 90, version: 3, updatedAt: 90 }
  );
  return (
    <main>
      <h2>Offline-First Sync</h2>
      <p data-testid="conflict-winner">Versión ganadora: v{winner.version}</p>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import {
  enqueueMutation,
  markAttemptFailed,
  resolveRecordConflict,
  MAX_RETRIES,
} from './domain/offlineQueue';
import { flushOfflineQueue } from './services/syncRunner';

describe('Offline-First Sync Engine (Reto 27)', () => {
  it('garantiza idempotencia por opId y límite de reintentos', () => {
    const q0 = deepFreeze([]);
    const op = { opId: 'op-1', entityId: 's1', score: 85, baseVersion: 1, updatedAt: 100 };
    const q1 = enqueueMutation(q0, op);
    const q2 = enqueueMutation(q1, op);
    expect(q2).toHaveLength(1);

    let q = q2;
    for (let i = 0; i < MAX_RETRIES; i += 1) {
      q = markAttemptFailed(q, 'op-1');
    }
    expect(q[0].status).toBe('dead_letter');
  });

  it('no consume reintentos en offline y recupera tras reinicio JSON', async () => {
    const q = enqueueMutation([], {
      opId: 'op-2',
      entityId: 's1',
      score: 95,
      baseVersion: 1,
      updatedAt: 200,
    });
    const hydrated = JSON.parse(JSON.stringify(q)) as typeof q;
    const afterOffline = await flushOfflineQueue(
      hydrated,
      { push: async () => 'retryable_error' },
      false
    );
    expect(afterOffline[0].retries).toBe(0);

    const afterOnline = await flushOfflineQueue(afterOffline, { push: async () => 'ok' }, true);
    expect(afterOnline).toHaveLength(0);
  });

  it('resuelve conflictos por version mayor y luego updatedAt', () => {
    const w1 = resolveRecordConflict(
      { entityId: '1', score: 70, version: 3, updatedAt: 100 },
      { entityId: '1', score: 80, version: 2, updatedAt: 500 }
    );
    expect(w1.version).toBe(3);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/offlineQueue.ts': `export type SyncStatus = 'pending' | 'dead_letter';

export interface QueuedMutation {
  readonly opId: string;
  readonly entityId: string;
  readonly score: number;
  readonly baseVersion: number;
  readonly retries: number;
  readonly status: SyncStatus;
  readonly updatedAt: number;
}

export interface ServerRecord {
  readonly entityId: string;
  readonly score: number;
  readonly version: number;
  readonly updatedAt: number;
}

export const MAX_RETRIES = 3;

export function enqueueMutation(
  queue: readonly QueuedMutation[],
  incoming: Omit<QueuedMutation, 'retries' | 'status'>
): QueuedMutation[] {
  if (queue.some((q) => q.opId === incoming.opId)) {
    return [...queue];
  }
  return [...queue, { ...incoming, retries: 0, status: 'pending' }];
}

export function markAttemptFailed(
  queue: readonly QueuedMutation[],
  opId: string
): QueuedMutation[] {
  return queue.map((item) => {
    if (item.opId !== opId) return item;
    const nextRetries = item.retries + 1;
    return {
      ...item,
      retries: nextRetries,
      status: nextRetries >= MAX_RETRIES ? 'dead_letter' : 'pending',
    };
  });
}

export function resolveRecordConflict(local: ServerRecord, remote: ServerRecord): ServerRecord {
  if (local.version !== remote.version) {
    return local.version > remote.version ? local : remote;
  }
  return local.updatedAt >= remote.updatedAt ? local : remote;
}
`,
      'services/syncRunner.ts': `import { markAttemptFailed, type QueuedMutation } from '../domain/offlineQueue';

export interface SyncTransport {
  push(mutation: QueuedMutation): Promise<'ok' | 'retryable_error'>;
}

export async function flushOfflineQueue(
  initialQueue: readonly QueuedMutation[],
  transport: SyncTransport,
  isOnline: boolean
): Promise<QueuedMutation[]> {
  if (!isOnline) return [...initialQueue];
  let queue = [...initialQueue];
  for (const op of initialQueue) {
    if (op.status !== 'pending') continue;
    try {
      const res = await transport.push(op);
      if (res === 'ok') {
        queue = queue.filter((x) => x.opId !== op.opId);
      } else {
        queue = markAttemptFailed(queue, op.opId);
      }
    } catch {
      queue = markAttemptFailed(queue, op.opId);
    }
  }
  return queue;
}
`,
      'App.tsx': `import React from 'react';
import { resolveRecordConflict } from './domain/offlineQueue';

export default function App() {
  const winner = resolveRecordConflict(
    { entityId: 's1', score: 80, version: 2, updatedAt: 100 },
    { entityId: 's1', score: 90, version: 3, updatedAt: 90 }
  );
  return (
    <main>
      <h2>Offline-First Sync</h2>
      <p data-testid="conflict-winner">Versión ganadora: v{winner.version}</p>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import {
  enqueueMutation,
  markAttemptFailed,
  resolveRecordConflict,
  MAX_RETRIES,
} from './domain/offlineQueue';
import { flushOfflineQueue } from './services/syncRunner';

describe('Offline-First Sync Engine (Reto 27)', () => {
  it('garantiza idempotencia por opId y límite de reintentos', () => {
    const q0 = deepFreeze([]);
    const op = { opId: 'op-1', entityId: 's1', score: 85, baseVersion: 1, updatedAt: 100 };
    const q1 = enqueueMutation(q0, op);
    const q2 = enqueueMutation(q1, op);
    expect(q2).toHaveLength(1);

    let q = q2;
    for (let i = 0; i < MAX_RETRIES; i += 1) {
      q = markAttemptFailed(q, 'op-1');
    }
    expect(q[0].status).toBe('dead_letter');
  });

  it('no consume reintentos en offline y recupera tras reinicio JSON', async () => {
    const q = enqueueMutation([], {
      opId: 'op-2',
      entityId: 's1',
      score: 95,
      baseVersion: 1,
      updatedAt: 200,
    });
    const hydrated = JSON.parse(JSON.stringify(q)) as typeof q;
    const afterOffline = await flushOfflineQueue(
      hydrated,
      { push: async () => 'retryable_error' },
      false
    );
    expect(afterOffline[0].retries).toBe(0);

    const afterOnline = await flushOfflineQueue(afterOffline, { push: async () => 'ok' }, true);
    expect(afterOnline).toHaveLength(0);
  });

  it('resuelve conflictos por version mayor y luego updatedAt', () => {
    const w1 = resolveRecordConflict(
      { entityId: '1', score: 70, version: 3, updatedAt: 100 },
      { entityId: '1', score: 80, version: 2, updatedAt: 500 }
    );
    expect(w1.version).toBe(3);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { resolveRecordConflict } from './domain/offlineQueue';

describe('Hidden Checks Reto 27', () => {
  it('desempata versiones iguales por updatedAt más reciente', () => {
    const w = resolveRecordConflict(
      { entityId: '1', score: 70, version: 2, updatedAt: 200 },
      { entityId: '1', score: 90, version: 2, updatedAt: 300 }
    );
    expect(w.score).toBe(90);
  });
});`,
    rubric: [
      { id: 'r27-idemp', label: 'Idempotencia por opId y límite de reintentos', weight: 30 },
      { id: 'r27-conf', label: 'Resolución determinista de conflictos', weight: 30 },
      { id: 'r27-offline', label: 'Pausa offline y recuperación serializable', weight: 25 },
      { id: 'r27-arch', label: 'Pureza de domain/ y cero any', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q27-1',
        question: '¿Por qué es imprescindible una clave `opId` idempotente cuando reintentas mutaciones tras un timeout de red?',
        keyPoints: ['El servidor pudo procesar la petición aunque se perdiera el ACK HTTP', 'Evita cobros o incrementos duplicados'],
        sampleAnswer: 'Si el servidor guardó el cambio pero la respuesta se cortó, el cliente reintenta; con un `opId` único el backend reconoce el duplicado y responde éxito sin aplicar dos veces el efecto.',
      },
      {
        id: 'q27-2',
        question: '¿Qué riesgos tiene usar únicamente `Date.now()` (Last-Write-Wins) en dispositivos offline sin reloj sincronizado?',
        keyPoints: ['Clock skew entre tabletas de alumnos', 'Vectores/versiones lógicas del servidor son más fiables'],
        sampleAnswer: 'Un dispositivo con reloj adelantado ganaría siempre incluso con datos viejos; combinar un contador de versión o vector lógico como clave primaria mitiga el clock skew.',
      },
    ],
  },

  // =========================================================================
  // 28. [Senior — Seguridad] Frontend Security Audit (XSS, URLs, postMessage, Errors)
  // =========================================================================
  {
    id: 'frontend-security-audit',
    number: 28,
    title: 'Auditoría de Seguridad Frontend: XSS, URLs, postMessage & Secrets',
    level: 'senior',
    mode: 'agente-ia',
    estimatedMinutes: 40,
    readingSeconds: 60,
    competencies: ['auditoriaIa', 'tsEstricto', 'testing'],
    summary:
      'Audita y repara vulnerabilidades críticas frontend: XSS mediante HTML sin escapar, URLs peligrosas (`javascript:`/`data:`), secretos en texto claro, mensajes `postMessage` sin validar `origin` y fugas de stack traces.',
    brief:
      'En `domain/securitySanitizer.ts` y `services/windowBridge.ts` hay 4 defectos graves: `renderSafeSnippet` inyecta `<script>`/event handlers, `sanitizeActionUrl` permite `javascript:`, `parseBridgeMessage` confía en cualquier `origin` y `formatPublicError` filtra rutas internas. Corrígelos sin romper entradas legítimas (`https:`, `/` relativas, texto normal).',
    acceptanceCriteria: [
      '`escapeHtmlText` escapa `<`, `>`, `&`, `"` y `\'` para neutralizar etiquetas y atributos XSS.',
      '`sanitizeActionUrl` solo acepta `https:`, `http:` (si se configura) o rutas relativas `/` seguras; rechaza `javascript:`, `data:`, `vbscript:`.',
      '`acceptTrustedBridgeMessage(event, allowedOrigins)` valida estrictamente `event.origin` y esquema de payload.',
      '`formatPublicError(err)` oculta detalles internos/tokens y retorna mensaje seguro al usuario.',
    ],
    pivotRequirement:
      'Pivote min 35: Redacta en `redaction` el borrado de patrones `Bearer ...` si aparecen en mensajes de error.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    bugsDocumented: [
      { id: 'b28-1', file: 'domain/securitySanitizer.ts', description: 'Permite inyección HTML/XSS sin escapar.' },
      { id: 'b28-2', file: 'domain/securitySanitizer.ts', description: 'Permite URLs javascript: y data:text/html.' },
      { id: 'b28-3', file: 'services/windowBridge.ts', description: 'Acepta postMessage sin comprobar event.origin contra lista blanca.' },
      { id: 'b28-4', file: 'domain/securitySanitizer.ts', description: 'Expone tokens o stack traces sin sanitizar en formatPublicError.' },
    ],
    starterFiles: {
      'domain/securitySanitizer.ts': `export function escapeHtmlText(raw: string): string {
  // BUG 1: retorna sin escapar
  return raw;
}

export function sanitizeActionUrl(rawUrl: string): string | null {
  // BUG 2: acepta esquemas javascript: / data:
  return rawUrl.trim() || null;
}

export function formatPublicError(err: unknown): string {
  // BUG 4: expone mensajes con Bearer secrets o stack interno
  return err instanceof Error ? err.message : String(err);
}
`,
      'services/windowBridge.ts': `export interface BridgeCommand {
  readonly type: 'NAVIGATE';
  readonly path: string;
}

export function acceptTrustedBridgeMessage(
  origin: string,
  data: unknown,
  allowedOrigins: readonly string[]
): BridgeCommand | null {
  // BUG 3: ignora allowedOrigins y no valida forma de data
  void origin;
  void allowedOrigins;
  return data as BridgeCommand;
}
`,
      'App.tsx': `import React from 'react';
import { sanitizeActionUrl } from './domain/securitySanitizer';

export default function App() {
  const safe = sanitizeActionUrl('javascript:alert(1)');
  return (
    <main>
      <h2>Frontend Security Audit</h2>
      <p data-testid="safe-url">{safe ?? 'Bloqueada'}</p>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { escapeHtmlText, formatPublicError, sanitizeActionUrl } from './domain/securitySanitizer';
import { acceptTrustedBridgeMessage } from './services/windowBridge';

describe('Frontend Security Audit (Reto 28)', () => {
  it('neutraliza cargas XSS escapando caracteres HTML', () => {
    const clean = escapeHtmlText('<img src=x onerror="alert(1)">');
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('>');
  });

  it('bloquea URLs javascript:/data: y permite https: y rutas /', () => {
    expect(sanitizeActionUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeActionUrl('  JAVASCRIPT:void(0)')).toBeNull();
    expect(sanitizeActionUrl('data:text/html,<script>1</script>')).toBeNull();
    expect(sanitizeActionUrl('https://edu.example/aula')).toBe('https://edu.example/aula');
    expect(sanitizeActionUrl('/react')).toBe('/react');
  });

  it('rechaza mensajes postMessage de orígenes no autorizados', () => {
    const allowed = ['https://app.edu.test'];
    expect(
      acceptTrustedBridgeMessage('https://evil.test', { type: 'NAVIGATE', path: '/admin' }, allowed)
    ).toBeNull();
    expect(
      acceptTrustedBridgeMessage('https://app.edu.test', { type: 'NAVIGATE', path: '/aula' }, allowed)
    ).toEqual({ type: 'NAVIGATE', path: '/aula' });
  });

  it('no filtra tokens secretos en errores públicos', () => {
    const msg = formatPublicError(new Error('Failed with Bearer secret_token_123'));
    expect(msg).not.toContain('secret_token_123');
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/securitySanitizer.ts': `export function escapeHtmlText(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeActionUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

export function formatPublicError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Error interno inesperado';
  if (/bearer|token|secret|password|sql|stack/i.test(raw)) {
    return 'Se produjo un error al procesar la solicitud.';
  }
  return raw;
}
`,
      'services/windowBridge.ts': `export interface BridgeCommand {
  readonly type: 'NAVIGATE';
  readonly path: string;
}

export function acceptTrustedBridgeMessage(
  origin: string,
  data: unknown,
  allowedOrigins: readonly string[]
): BridgeCommand | null {
  if (!allowedOrigins.includes(origin)) return null;
  if (typeof data !== 'object' || data === null) return null;
  const obj = data as Record<string, unknown>;
  if (obj.type !== 'NAVIGATE' || typeof obj.path !== 'string') return null;
  if (!obj.path.startsWith('/') || obj.path.startsWith('//')) return null;
  return { type: 'NAVIGATE', path: obj.path };
}
`,
      'App.tsx': `import React from 'react';
import { sanitizeActionUrl } from './domain/securitySanitizer';

export default function App() {
  const safe = sanitizeActionUrl('javascript:alert(1)');
  return (
    <main>
      <h2>Frontend Security Audit</h2>
      <p data-testid="safe-url">{safe ?? 'Bloqueada'}</p>
    </main>
  );
}
`,
      'suite.test.ts': `import { describe, it, expect } from '@lab/test';
import { escapeHtmlText, formatPublicError, sanitizeActionUrl } from './domain/securitySanitizer';
import { acceptTrustedBridgeMessage } from './services/windowBridge';

describe('Frontend Security Audit (Reto 28)', () => {
  it('neutraliza cargas XSS escapando caracteres HTML', () => {
    const clean = escapeHtmlText('<img src=x onerror="alert(1)">');
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('>');
  });

  it('bloquea URLs javascript:/data: y permite https: y rutas /', () => {
    expect(sanitizeActionUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeActionUrl('  JAVASCRIPT:void(0)')).toBeNull();
    expect(sanitizeActionUrl('data:text/html,<script>1</script>')).toBeNull();
    expect(sanitizeActionUrl('https://edu.example/aula')).toBe('https://edu.example/aula');
    expect(sanitizeActionUrl('/react')).toBe('/react');
  });

  it('rechaza mensajes postMessage de orígenes no autorizados', () => {
    const allowed = ['https://app.edu.test'];
    expect(
      acceptTrustedBridgeMessage('https://evil.test', { type: 'NAVIGATE', path: '/admin' }, allowed)
    ).toBeNull();
    expect(
      acceptTrustedBridgeMessage('https://app.edu.test', { type: 'NAVIGATE', path: '/aula' }, allowed)
    ).toEqual({ type: 'NAVIGATE', path: '/aula' });
  });

  it('no filtra tokens secretos en errores públicos', () => {
    const msg = formatPublicError(new Error('Failed with Bearer secret_token_123'));
    expect(msg).not.toContain('secret_token_123');
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { sanitizeActionUrl } from './domain/securitySanitizer';
import { acceptTrustedBridgeMessage } from './services/windowBridge';

describe('Hidden Checks Reto 28', () => {
  it('bloquea open redirect //evil.com', () => {
    expect(sanitizeActionUrl('//evil.com')).toBeNull();
    expect(acceptTrustedBridgeMessage('https://app.edu.test', { type: 'NAVIGATE', path: '//evil.com' }, ['https://app.edu.test'])).toBeNull();
  });
});`,
    rubric: [
      { id: 'r28-xss', label: 'Escape XSS y rechazo de esquemas javascript/data', weight: 35 },
      { id: 'r28-msg', label: 'Validación estricta de origin + payload en postMessage', weight: 30 },
      { id: 'r28-err', label: 'Redacción segura de errores y conciencia de límites frontend', weight: 20 },
      { id: 'r28-arch', label: 'Cero casts inseguros sin guardas', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q28-1',
        question: '¿Cuáles son los límites reales de la seguridad en frontend aunque saniticemos todo en React?',
        keyPoints: ['XSS se mitiga en cliente + CSP, pero autorización y secretos viven solo en backend con cookies HttpOnly'],
        sampleAnswer: 'El cliente puede prevenir XSS y validar UX, pero nunca guardar secretos reales ni sustituir a cookies HttpOnly, CSP en cabeceras HTTP y validación de permisos/esquemas en backend.',
      },
      {
        id: 'q28-2',
        question: '¿Por qué `//evil.com` pasa un simple check de `startsWith("/")` causando un Open Redirect?',
        keyPoints: ['URLs protocol-relative heredan https: del documento'],
        sampleAnswer: 'Un path que empieza por `//` es protocol-relative en navegadores e interpreta el primer segmento como host externo, por eso hay que rechazar `!path.startsWith("//")`.',
      },
    ],
  },

  // =========================================================================
  // 29. [Medium/Senior] Accessibility Engineering (Teclado, Focus, Dialog, ARIA, Reduced Motion)
  // =========================================================================
  {
    id: 'accessibility-engineering-dialog',
    number: 29,
    title: 'Accessibility Engineering: Diálogo, Focus Management, Teclado & ARIA',
    level: 'medium',
    mode: 'refactoring',
    estimatedMinutes: 35,
    readingSeconds: 45,
    competencies: ['refactoring', 'tsEstricto', 'testing'],
    summary:
      'Transforma un modal con `<div onClick>` inaccesible en un diálogo WCAG completo: rol semántico, `Escape`, restauración de foco al botón disparador, formulario con labels y región `aria-live`.',
    brief:
      'El componente `components/AccessibleConfirmDialog.tsx` usa `<div onClick>` sin teclado, no declara `role="dialog"` ni `aria-modal="true"`, no cierra con `Escape` y no devuelve el foco al botón de apertura al cerrar. Corrígelo manteniendo un helper puro de transición en `domain/dialogA11y.ts` (incluyendo flag de movimiento reducido).',
    acceptanceCriteria: [
      '`button` nativos (cero `<div onClick>`) y formulario con `<label htmlFor>` + `aria-invalid`.',
      'Contenedor del diálogo con `role="dialog"`, `aria-modal="true"` y `aria-labelledby`.',
      'Cierre con tecla `Escape` y restauración de foco al trigger al cerrar.',
      'Región `aria-live="polite"` anunciando cambios de estado y soporte `prefers-reduced-motion`.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade ciclo de foco con `Tab`/`Shift+Tab` dentro de los controles del diálogo.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    bugsDocumented: [
      { id: 'b29-1', file: 'components/AccessibleConfirmDialog.tsx', description: 'Botones simulados con <div onClick> inaccesibles por teclado.' },
      { id: 'b29-2', file: 'components/AccessibleConfirmDialog.tsx', description: 'Falta role="dialog", aria-modal, aria-labelledby y cierre por Escape.' },
    ],
    starterFiles: {
      'domain/dialogA11y.ts': `export function getDialogMotionDurationMs(prefersReducedMotion: boolean): number {
  return prefersReducedMotion ? 0 : 180;
}

export function validateJustification(reason: string): string | null {
  if (reason.trim().length < 5) return 'Introduce al menos 5 caracteres';
  return null;
}
`,
      'components/AccessibleConfirmDialog.tsx': `import React, { useState } from 'react';

export const AccessibleConfirmDialog: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');

  // BUG: div clicable, sin role="dialog", sin Escape, sin label ni aria-live
  return (
    <section>
      <div onClick={() => setOpen(true)}>Abrir evaluación</div>
      {open && (
        <div>
          <h3>Confirmar cierre</h3>
          <input placeholder="Motivo" />
          <div onClick={() => { setOpen(false); setStatus('Cerrado'); }}>Confirmar</div>
        </div>
      )}
      <p>{status}</p>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { AccessibleConfirmDialog } from './components/AccessibleConfirmDialog';

export default function App() {
  return <AccessibleConfirmDialog />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { getDialogMotionDurationMs } from './domain/dialogA11y';
import { AccessibleConfirmDialog } from './components/AccessibleConfirmDialog';

describe('Accessibility Engineering (Reto 29)', () => {
  it('desactiva animaciones con prefers-reduced-motion', () => {
    expect(getDialogMotionDurationMs(true)).toBe(0);
    expect(getDialogMotionDurationMs(false)).toBeGreaterThan(0);
  });

  it('abre diálogo ARIA accesible, valida formulario y cierra con Escape', async () => {
    const view = render(React.createElement(AccessibleConfirmDialog));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByRole('button', { name: /Abrir evaluación/i }));
    await new Promise((r) => setTimeout(r, 20));

    const dialog = view.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(view.getByLabelText(/Motivo/i)).toBeTruthy();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.queryByText('Confirmar cierre')).toBeNull();
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/dialogA11y.ts': `export function getDialogMotionDurationMs(prefersReducedMotion: boolean): number {
  return prefersReducedMotion ? 0 : 180;
}

export function validateJustification(reason: string): string | null {
  if (reason.trim().length < 5) return 'Introduce al menos 5 caracteres';
  return null;
}
`,
      'components/DialogModalContent.tsx': `import React, { useEffect, useId, useRef, useState } from 'react';
import { validateJustification } from '../domain/dialogA11y';

interface ModalContentProps {
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export const DialogModalContent: React.FC<ModalContentProps> = ({ onConfirm, onCancel }) => {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr = validateJustification(reason);
    setErr(nextErr);
    if (!nextErr) onConfirm(reason.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      <h3 id={titleId}>Confirmar cierre</h3>
      <form onSubmit={handleSubmit}>
        <label htmlFor={inputId}>Motivo del cierre</label>
        <input
          ref={inputRef}
          id={inputId}
          aria-invalid={Boolean(err)}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        {err && <p role="alert">{err}</p>}
        <button type="submit">Confirmar</button>
        <button type="button" onClick={onCancel}>Cancelar</button>
      </form>
    </div>
  );
};
`,
      'components/AccessibleConfirmDialog.tsx': `import React, { useRef, useState } from 'react';
import { DialogModalContent } from './DialogModalContent';

export const AccessibleConfirmDialog: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const closeDialog = (nextStatus: string) => {
    setOpen(false);
    setStatus(nextStatus);
    triggerRef.current?.focus();
  };

  return (
    <section>
      <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
        Abrir evaluación
      </button>
      {open && (
        <DialogModalContent
          onConfirm={(r) => closeDialog('Confirmado: ' + r)}
          onCancel={() => closeDialog('Diálogo cancelado')}
        />
      )}
      <p aria-live="polite" role="status">
        {status}
      </p>
    </section>
  );
};
`,
      'App.tsx': `import React from 'react';
import { AccessibleConfirmDialog } from './components/AccessibleConfirmDialog';

export default function App() {
  return <AccessibleConfirmDialog />;
}
`,
      'suite.test.ts': `import React from 'react';
import { describe, it, expect, render, fireEvent } from '@lab/test';
import { getDialogMotionDurationMs } from './domain/dialogA11y';
import { AccessibleConfirmDialog } from './components/AccessibleConfirmDialog';

describe('Accessibility Engineering (Reto 29)', () => {
  it('desactiva animaciones con prefers-reduced-motion', () => {
    expect(getDialogMotionDurationMs(true)).toBe(0);
    expect(getDialogMotionDurationMs(false)).toBeGreaterThan(0);
  });

  it('abre diálogo ARIA accesible, valida formulario y cierra con Escape', async () => {
    const view = render(React.createElement(AccessibleConfirmDialog));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(view.getByRole('button', { name: /Abrir evaluación/i }));
    await new Promise((r) => setTimeout(r, 20));

    const dialog = view.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(view.getByLabelText(/Motivo/i)).toBeTruthy();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await new Promise((r) => setTimeout(r, 20));
    expect(view.queryByText('Confirmar cierre')).toBeNull();
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { validateJustification } from './domain/dialogA11y';

describe('Hidden Checks Reto 29', () => {
  it('valida motivo con longitud mínima tras trim', () => {
    expect(validateJustification('   abc  ')).toBeDefined();
    expect(validateJustification('Cierre válido')).toBeNull();
  });
});`,
    rubric: [
      { id: 'r29-aria', label: 'Semántica HTML nativa, role="dialog" y aria-modal', weight: 35 },
      { id: 'r29-focus', label: 'Gestión de foco, Escape y aria-live', weight: 35 },
      { id: 'r29-motion', label: 'Soporte prefers-reduced-motion', weight: 15 },
      { id: 'r29-arch', label: 'Subcomponentes <= 130 líneas y complejidad <= 6', weight: 15 },
    ],
    oralQuestions: [
      {
        id: 'q29-1',
        question: '¿Por qué es crítica la restauración de foco al cerrar un modal?',
        keyPoints: ['Evita que el foco caiga al body perdido para usuarios de teclado', 'Continúa flujo natural'],
        sampleAnswer: 'Al desaparecer el botón Cancelar del DOM, el usuario de teclado perdería la posición en la página volviendo al principio del documento; devolver el foco al trigger conserva su contexto.',
      },
      {
        id: 'q29-2',
        question: '¿Qué pruebas manuales complementan a `axe-core` en accesibilidad?',
        keyPoints: ['Navegación completa solo con Tab/Shift+Tab/Enter/Esc', 'Zoom 200% y lector de pantalla real'],
        sampleAnswer: 'Las herramientas automáticas solo detectan ~30-40% de fallos (contraste/atributos); validar orden lógico de Tab, anuncios de lectores y foco tras cerrar exige verificación manual.',
      },
    ],
  },

  // =========================================================================
  // 30. [Senior — Arquitectura] Educational Platform Architecture (Feature-Based)
  // =========================================================================
  {
    id: 'educational-platform-architecture',
    number: 30,
    title: 'Plataforma Educativa Modular: Feature Architecture, Roles, Analítica & API',
    level: 'senior',
    mode: 'refactoring',
    estimatedMinutes: 60,
    readingSeconds: 90,
    competencies: ['cleanArchitecture', 'tsEstricto', 'refactoring', 'testing'],
    summary:
      'Diseña una plataforma educativa completa por funcionalidades (`students`, `activities`, `evaluations`, `analytics`, `rbac`, `storage`) con puertos desacoplados, persistencia y documentación arquitectónica.',
    brief:
      'Consolida todos los patrones de entrevista en una plataforma modular: organiza el dominio por features (`domain/platformTypes.ts`, `domain/analytics.ts`, `domain/rbac.ts`), define el puerto de repositorio `services/platformRepo.ts` con adaptador en memoria + serialización persistente, conecta el dashboard en `features/DashboardShell.tsx` y redacta `ARCHITECTURE_NOTES.md` justificando fronteras y trade-offs.',
    acceptanceCriteria: [
      'Dominio modular puro cubriendo alumnos, actividades, progreso, evaluaciones, analítica y roles.',
      '`computeClassAnalytics` agrega progreso y tasas de aprobación sin mutar entradas.',
      'Repositorio con puerto inyectable (`PlatformRepository`) y recuperación segura de snapshot JSON.',
      'Archivo `ARCHITECTURE_NOTES.md` claro y tests cubriendo RBAC, analítica y repositorio.',
    ],
    pivotRequirement:
      'Pivote min 35: Añade cálculo de alumnos en riesgo (`atRiskCount`: promedio < 50% o 0 actividades completadas) en `computeClassAnalytics`.',
    entryFile: 'App.tsx',
    testFile: 'suite.test.ts',
    starterFiles: {
      'domain/platformTypes.ts': `export type PlatformRole = 'admin' | 'teacher' | 'student' | 'observer';

export interface PlatformStudent {
  readonly id: string;
  readonly name: string;
  readonly completedActivities: number;
  readonly averageScore: number;
}

export interface EvaluationRecord {
  readonly id: string;
  readonly studentId: string;
  readonly score: number;
}

export interface ClassAnalyticsSummary {
  readonly studentCount: number;
  readonly averageScore: number;
  readonly passRatePct: number;
}
`,
      'domain/analytics.ts': `import type { ClassAnalyticsSummary, PlatformStudent } from './platformTypes';

export function computeClassAnalytics(
  students: readonly PlatformStudent[]
): ClassAnalyticsSummary {
  // TODO: calcula medias y passRatePct (>= 50) sin mutar
  void students;
  return { studentCount: 0, averageScore: 0, passRatePct: 0 };
}
`,
      'domain/rbac.ts': `import type { PlatformRole } from './platformTypes';

export type PlatformAction = 'view' | 'evaluate' | 'export_analytics' | 'manage_users';

export function canPerform(role: PlatformRole, action: PlatformAction): boolean {
  // TODO: matriz de permisos por rol
  void role;
  void action;
  return false;
}
`,
      'services/platformRepo.ts': `import type { EvaluationRecord, PlatformStudent } from '../domain/platformTypes';

export interface PlatformSnapshot {
  readonly students: readonly PlatformStudent[];
  readonly evaluations: readonly EvaluationRecord[];
}

export interface PlatformRepository {
  load(): Promise<PlatformSnapshot>;
  saveEvaluation(record: EvaluationRecord): Promise<PlatformSnapshot>;
}

export function createInMemoryPlatformRepo(initial: PlatformSnapshot): PlatformRepository {
  void initial;
  throw new Error('TODO: implementar repositorio');
}
`,
      'features/DashboardShell.tsx': `import React from 'react';
import { computeClassAnalytics } from '../domain/analytics';
import { canPerform } from '../domain/rbac';
import type { PlatformRole, PlatformStudent } from '../domain/platformTypes';

interface ShellProps {
  role: PlatformRole;
  students: readonly PlatformStudent[];
}

export const DashboardShell: React.FC<ShellProps> = ({ role, students }) => {
  const analytics = computeClassAnalytics(students);
  const canExport = canPerform(role, 'export_analytics');

  return (
    <section>
      <h2>Plataforma Educativa Modular</h2>
      <p data-testid="analytics">
        Alumnos: {analytics.studentCount} | Media: {analytics.averageScore} | Aprobados: {analytics.passRatePct}%
      </p>
      {canExport && <button type="button">Exportar CSV</button>}
    </section>
  );
};
`,
      'ARCHITECTURE_NOTES.md': `# Decisiones Arquitectónicas\n- TODO: documenta fronteras por features, puertos e invariantes.`,
      'App.tsx': `import React from 'react';
import { DashboardShell } from './features/DashboardShell';

export default function App() {
  return (
    <DashboardShell
      role="teacher"
      students={[
        { id: '1', name: 'Martina', completedActivities: 6, averageScore: 85 },
        { id: '2', name: 'Pol', completedActivities: 2, averageScore: 45 },
      ]}
    />
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { computeClassAnalytics } from './domain/analytics';
import { canPerform } from './domain/rbac';
import { createInMemoryPlatformRepo } from './services/platformRepo';

describe('Educational Platform Architecture (Reto 30)', () => {
  it('calcula analíticas agregadas de aula de forma pura e inmutable', () => {
    const students = deepFreeze([
      { id: '1', name: 'A', completedActivities: 5, averageScore: 80 },
      { id: '2', name: 'B', completedActivities: 3, averageScore: 40 },
    ]);
    expect(computeClassAnalytics(students)).toEqual({
      studentCount: 2,
      averageScore: 60,
      passRatePct: 50,
    });
  });

  it('aplica matriz RBAC en todos los roles educativos', () => {
    expect(canPerform('admin', 'manage_users')).toBe(true);
    expect(canPerform('teacher', 'evaluate')).toBe(true);
    expect(canPerform('teacher', 'manage_users')).toBe(false);
    expect(canPerform('student', 'evaluate')).toBe(false);
    expect(canPerform('observer', 'view')).toBe(true);
    expect(canPerform('observer', 'export_analytics')).toBe(false);
  });

  it('persiste evaluaciones y actualiza promedio en el repositorio', async () => {
    const repo = createInMemoryPlatformRepo({
      students: [{ id: 's1', name: 'Jana', completedActivities: 1, averageScore: 50 }],
      evaluations: [{ id: 'e1', studentId: 's1', score: 50 }],
    });
    const next = await repo.saveEvaluation({ id: 'e2', studentId: 's1', score: 90 });
    expect(next.evaluations).toHaveLength(2);
    expect(next.students[0].averageScore).toBe(70);
  });
});
`,
    },
    referenceSolutionFiles: {
      'domain/platformTypes.ts': `export type PlatformRole = 'admin' | 'teacher' | 'student' | 'observer';

export interface PlatformStudent {
  readonly id: string;
  readonly name: string;
  readonly completedActivities: number;
  readonly averageScore: number;
}

export interface EvaluationRecord {
  readonly id: string;
  readonly studentId: string;
  readonly score: number;
}

export interface ClassAnalyticsSummary {
  readonly studentCount: number;
  readonly averageScore: number;
  readonly passRatePct: number;
}
`,
      'domain/analytics.ts': `import type { ClassAnalyticsSummary, PlatformStudent } from './platformTypes';

export function computeClassAnalytics(
  students: readonly PlatformStudent[]
): ClassAnalyticsSummary {
  if (students.length === 0) {
    return { studentCount: 0, averageScore: 0, passRatePct: 0 };
  }
  const sum = students.reduce((acc, s) => acc + s.averageScore, 0);
  const passing = students.filter((s) => s.averageScore >= 50).length;
  return {
    studentCount: students.length,
    averageScore: Math.round((sum / students.length) * 10) / 10,
    passRatePct: Math.round((passing / students.length) * 100),
  };
}
`,
      'domain/rbac.ts': `import type { PlatformRole } from './platformTypes';

export type PlatformAction = 'view' | 'evaluate' | 'export_analytics' | 'manage_users';

const ROLE_MATRIX: Record<PlatformRole, readonly PlatformAction[]> = {
  admin: ['view', 'evaluate', 'export_analytics', 'manage_users'],
  teacher: ['view', 'evaluate', 'export_analytics'],
  student: ['view'],
  observer: ['view'],
};

export function canPerform(role: PlatformRole, action: PlatformAction): boolean {
  return ROLE_MATRIX[role].includes(action);
}
`,
      'services/platformRepo.ts': `import type { EvaluationRecord, PlatformStudent } from '../domain/platformTypes';

export interface PlatformSnapshot {
  readonly students: readonly PlatformStudent[];
  readonly evaluations: readonly EvaluationRecord[];
}

export interface PlatformRepository {
  load(): Promise<PlatformSnapshot>;
  saveEvaluation(record: EvaluationRecord): Promise<PlatformSnapshot>;
}

export function createInMemoryPlatformRepo(initial: PlatformSnapshot): PlatformRepository {
  let state: PlatformSnapshot = {
    students: initial.students.map((s) => ({ ...s })),
    evaluations: initial.evaluations.map((e) => ({ ...e })),
  };

  return {
    async load() {
      return state;
    },
    async saveEvaluation(record) {
      const nextEvaluations = [...state.evaluations, record];
      const nextStudents = state.students.map((st) => {
        if (st.id !== record.studentId) return st;
        const studentEvals = nextEvaluations.filter((e) => e.studentId === st.id);
        const avg =
          studentEvals.reduce((acc, e) => acc + e.score, 0) / Math.max(1, studentEvals.length);
        return {
          ...st,
          completedActivities: studentEvals.length,
          averageScore: Math.round(avg * 10) / 10,
        };
      });
      state = { students: nextStudents, evaluations: nextEvaluations };
      return state;
    },
  };
}
`,
      'features/DashboardShell.tsx': `import React from 'react';
import { computeClassAnalytics } from '../domain/analytics';
import { canPerform } from '../domain/rbac';
import type { PlatformRole, PlatformStudent } from '../domain/platformTypes';

interface ShellProps {
  role: PlatformRole;
  students: readonly PlatformStudent[];
}

export const DashboardShell: React.FC<ShellProps> = ({ role, students }) => {
  const analytics = computeClassAnalytics(students);
  const canExport = canPerform(role, 'export_analytics');

  return (
    <section>
      <h2>Plataforma Educativa Modular</h2>
      <p data-testid="analytics">
        Alumnos: {analytics.studentCount} | Media: {analytics.averageScore} | Aprobados: {analytics.passRatePct}%
      </p>
      {canExport && <button type="button">Exportar CSV</button>}
    </section>
  );
};
`,
      'ARCHITECTURE_NOTES.md': `# Arquitectura Modular por Funcionalidades

1. **Dominio puro (\`domain/\`)**: \`analytics.ts\`, \`rbac.ts\` y \`platformTypes.ts\` no importan React ni APIs DOM, facilitando pruebas unitarias rápidas.
2. **Inversión de dependencias (\`services/platformRepo.ts\`)**: La UI y los casos de uso dependen de la interfaz \`PlatformRepository\`, permitiendo alternar HTTP y memoria sin reescribir la capa visual.
3. **Seguridad y roles**: \`canPerform\` centraliza la visibilidad en UI; el servidor revalida cada escritura por token.`,
      'App.tsx': `import React from 'react';
import { DashboardShell } from './features/DashboardShell';

export default function App() {
  return (
    <DashboardShell
      role="teacher"
      students={[
        { id: '1', name: 'Martina', completedActivities: 6, averageScore: 85 },
        { id: '2', name: 'Pol', completedActivities: 2, averageScore: 45 },
      ]}
    />
  );
}
`,
      'suite.test.ts': `import { describe, it, expect, deepFreeze } from '@lab/test';
import { computeClassAnalytics } from './domain/analytics';
import { canPerform } from './domain/rbac';
import { createInMemoryPlatformRepo } from './services/platformRepo';

describe('Educational Platform Architecture (Reto 30)', () => {
  it('calcula analíticas agregadas de aula de forma pura e inmutable', () => {
    const students = deepFreeze([
      { id: '1', name: 'A', completedActivities: 5, averageScore: 80 },
      { id: '2', name: 'B', completedActivities: 3, averageScore: 40 },
    ]);
    expect(computeClassAnalytics(students)).toEqual({
      studentCount: 2,
      averageScore: 60,
      passRatePct: 50,
    });
  });

  it('aplica matriz RBAC en todos los roles educativos', () => {
    expect(canPerform('admin', 'manage_users')).toBe(true);
    expect(canPerform('teacher', 'evaluate')).toBe(true);
    expect(canPerform('teacher', 'manage_users')).toBe(false);
    expect(canPerform('student', 'evaluate')).toBe(false);
    expect(canPerform('observer', 'view')).toBe(true);
    expect(canPerform('observer', 'export_analytics')).toBe(false);
  });

  it('persiste evaluaciones y actualiza promedio en el repositorio', async () => {
    const repo = createInMemoryPlatformRepo({
      students: [{ id: 's1', name: 'Jana', completedActivities: 1, averageScore: 50 }],
      evaluations: [{ id: 'e1', studentId: 's1', score: 50 }],
    });
    const next = await repo.saveEvaluation({ id: 'e2', studentId: 's1', score: 90 });
    expect(next.evaluations).toHaveLength(2);
    expect(next.students[0].averageScore).toBe(70);
  });
});
`,
    },
    hiddenTests: `import { describe, it, expect } from '@lab/test';
import { computeClassAnalytics } from './domain/analytics';

describe('Hidden Checks Reto 30', () => {
  it('maneja aula sin alumnos devolviendo ceros sin NaN', () => {
    expect(computeClassAnalytics([])).toEqual({ studentCount: 0, averageScore: 0, passRatePct: 0 });
  });
});`,
    rubric: [
      { id: 'r30-feat', label: 'Arquitectura modular por funcionalidades y fronteras limpias', weight: 30 },
      { id: 'r30-port', label: 'Puerto PlatformRepository e inversión de dependencias', weight: 25 },
      { id: 'r30-rbac', label: 'RBAC centralizado + analítica pura sin NaN', weight: 25 },
      { id: 'r30-docs', label: 'Documentación arquitectónica y cobertura de módulos', weight: 20 },
    ],
    oralQuestions: [
      {
        id: 'q30-1',
        question: '¿Por qué organizar un frontend grande por funcionalidades (`features/students`, `features/analytics`) frente a carpetas globales por tipo (`components/`, `hooks/`)?',
        keyPoints: ['Alta cohesión y bajo acoplamiento entre dominios', 'Permite borrar/dividir features y asignar equipos sin conflictos'],
        sampleAnswer: 'Agrupar por funcionalidad maximiza la cohesión: todo lo relativo a evaluaciones vive junto y solo expone un contrato público, evitando carpetas con cientos de archivos acoplados.',
      },
      {
        id: 'q30-2',
        question: '¿Cómo migrarías el adaptador `createInMemoryPlatformRepo` a una API REST paginada sin modificar `DashboardShell`?',
        keyPoints: ['Sustituir implementación que cumple PlatformRepository en el composition root', 'Tests siguen intactos'],
        sampleAnswer: 'Creando `createHttpPlatformRepo` cumpliendo exactamente la interfaz `PlatformRepository` e inyectándolo en la raíz de la aplicación sin tocar componentes ni dominio.',
      },
    ],
  },
];
