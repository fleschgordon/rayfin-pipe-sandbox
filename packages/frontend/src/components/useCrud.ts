import { useCallback, useEffect, useRef, useState } from 'react';

export interface Identified {
  id: string;
}

export interface CrudApi<T extends Identified> {
  list(): Promise<T[]>;
  create(input: Omit<T, 'id'>): Promise<T>;
  update(id: string, patch: Partial<Omit<T, 'id'>>): Promise<T>;
  remove(id: string): Promise<void>;
}

export type CrudStatus = 'loading' | 'ready' | 'error';

export interface UseCrudResult<T extends Identified> {
  readonly items: readonly T[];
  readonly status: CrudStatus;
  readonly error: string | null;
  readonly pending: boolean;
  create(input: Omit<T, 'id'>): Promise<boolean>;
  update(id: string, patch: Partial<Omit<T, 'id'>>): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  refresh(): Promise<void>;
  clearError(): void;
}

export function useCrud<T extends Identified>(api: CrudApi<T>): UseCrudResult<T> {
  const [items, setItems] = useState<readonly T[]>([]);
  const [status, setStatus] = useState<CrudStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const alive = useRef(true);

  useEffect(() => () => {
    alive.current = false;
  }, []);

  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  const refresh = useCallback(async () => {
    setStatus('loading');
    try {
      const next = await apiRef.current.list();
      if (!alive.current) return;
      setItems(next);
      setStatus('ready');
      setError(null);
    } catch (cause) {
      if (!alive.current) return;
      setStatus('error');
      setError(message(cause));
    }
  }, []);

  useEffect(() => {
    // The stable callback performs the initial fetch exactly once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const create = useCallback(async (input: Omit<T, 'id'>) => {
    const optimistic = { ...input, id: `pending-${crypto.randomUUID()}` } as T;
    setItems((previous) => [optimistic, ...previous]);
    setPending(true);
    try {
      const saved = await apiRef.current.create(input);
      if (!alive.current) return false;
      setItems((previous) =>
        previous.map((item) => (item.id === optimistic.id ? saved : item))
      );
      setError(null);
      return true;
    } catch (cause) {
      if (!alive.current) return false;
      setItems((previous) =>
        previous.filter((item) => item.id !== optimistic.id)
      );
      setError(message(cause));
      return false;
    } finally {
      if (alive.current) setPending(false);
    }
  }, []);

  const update = useCallback(
    async (id: string, patch: Partial<Omit<T, 'id'>>) => {
      let previous: T | undefined;
      setItems((itemsBeforeUpdate) =>
        itemsBeforeUpdate.map((item) => {
          if (item.id !== id) return item;
          previous = item;
          return { ...item, ...patch };
        })
      );
      setPending(true);
      try {
        const saved = await apiRef.current.update(id, patch);
        if (!alive.current) return false;
        setItems((itemsAfterUpdate) =>
          itemsAfterUpdate.map((item) => (item.id === id ? saved : item))
        );
        setError(null);
        return true;
      } catch (cause) {
        if (!alive.current) return false;
        if (previous) {
          setItems((itemsAfterUpdate) =>
            itemsAfterUpdate.map((item) => (item.id === id ? previous! : item))
          );
        }
        setError(message(cause));
        return false;
      } finally {
        if (alive.current) setPending(false);
      }
    },
    []
  );

  const remove = useCallback(async (id: string) => {
    let previous: readonly T[] = [];
    setItems((itemsBeforeDelete) => {
      previous = itemsBeforeDelete;
      return itemsBeforeDelete.filter((item) => item.id !== id);
    });
    setPending(true);
    try {
      await apiRef.current.remove(id);
      if (alive.current) setError(null);
      return true;
    } catch (cause) {
      if (!alive.current) return false;
      setItems(previous);
      setError(message(cause));
      return false;
    } finally {
      if (alive.current) setPending(false);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    items,
    status,
    error,
    pending,
    create,
    update,
    remove,
    refresh,
    clearError,
  };
}

function message(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return 'Der Vorgang konnte nicht abgeschlossen werden. Bitte erneut versuchen.';
}
