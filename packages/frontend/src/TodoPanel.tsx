import {
  CalendarDays,
  Check,
  Circle,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { TodoRecord } from '@rayfin-app/shared';

import {
  ConfirmDelete,
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/states';
import { useCrud } from '@/components/useCrud';
import { useAuth } from '@/hooks/auth.context';
import { getRayfinClient } from '@/lib/rayfin-client';

type TodoStatus = TodoRecord['status'];
type TodoPriority = TodoRecord['priority'];

interface TodoDraft {
  title: string;
  description: string;
  status: TodoStatus;
  priority: TodoPriority;
  dueDate: string;
}

const emptyDraft: TodoDraft = {
  title: '',
  description: '',
  status: 'open',
  priority: 'medium',
  dueDate: '',
};

const fields = [
  'id',
  'title',
  'description',
  'status',
  'priority',
  'dueDate',
  'completed',
  'completedAt',
  'createdAt',
  'updatedAt',
  'owner_id',
] as const;

const statusLabel: Record<TodoStatus, string> = {
  open: 'Offen',
  'in-progress': 'In Arbeit',
  done: 'Erledigt',
};

const priorityLabel: Record<TodoPriority, string> = {
  low: 'Niedrig',
  medium: 'Mittel',
  high: 'Hoch',
};

export function TodoPanel() {
  const { session } = useAuth();
  const [draft, setDraft] = useState<TodoDraft>(emptyDraft);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const crud = useCrud<TodoRecord>({
    list: async () => {
      try {
        const client = await getRayfinClient();
        const items: TodoRecord[] = [];
        let cursor: string | undefined;
        do {
          const query = client.data.Todo.select(fields)
            .orderBy({ createdAt: 'desc', id: 'desc' })
            .first(100);
          const page = await (cursor ? query.after(cursor) : query).executePaginated();
          items.push(...page.items);
          cursor = page.hasNextPage ? page.endCursor : undefined;
          if (page.hasNextPage && !cursor) {
            throw new Error('Todo-Seite konnte nicht vollständig geladen werden.');
          }
        } while (cursor);
        return items.map(normalizeTodo);
      } catch {
        throw new Error('Todos konnten nicht geladen werden. Prüfe die App-Berechtigungen und versuche es erneut.');
      }
    },
    create: async (input) => {
      try {
        const saved = await (await getRayfinClient()).data.Todo.create(input);
        return normalizeTodo(saved);
      } catch {
        throw new Error('Das Todo konnte nicht gespeichert werden. Bitte versuche es erneut.');
      }
    },
    update: async (id, patch) => {
      try {
        const saved = await (await getRayfinClient()).data.Todo.update({ id }, patch);
        return normalizeTodo(saved);
      } catch {
        throw new Error('Das Todo konnte nicht aktualisiert werden. Bitte versuche es erneut.');
      }
    },
    remove: async (id) => {
      try {
        await (await getRayfinClient()).data.Todo.delete({ id });
      } catch {
        throw new Error('Das Todo konnte nicht gelöscht werden. Bitte versuche es erneut.');
      }
    },
  });

  const ownerId = session?.user?.id;
  const title = draft.title.trim();
  const canSubmit = Boolean(ownerId && title && !crud.pending);

  function startEdit(todo: TodoRecord) {
    setEditing(todo.id);
    setDeleting(null);
    setDraft({
      title: todo.title,
      description: todo.description ?? '',
      status: todo.status,
      priority: todo.priority,
      dueDate: todo.dueDate ?? '',
    });
  }

  function resetForm() {
    setEditing(null);
    setDraft(emptyDraft);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ownerId || !title || crud.pending) return;

    const now = new Date();
    if (editing) {
      const saved = await crud.update(editing, {
        title,
        description: draft.description.trim() || null,
        status: draft.status,
        priority: draft.priority,
        dueDate: draft.dueDate || null,
        completed: draft.status === 'done',
        completedAt: draft.status === 'done' ? now : null,
        updatedAt: now,
      });
      if (saved) resetForm();
      return;
    }

    const saved = await crud.create({
      title,
      description: draft.description.trim() || null,
      status: draft.status,
      priority: draft.priority,
      dueDate: draft.dueDate || null,
      completed: draft.status === 'done',
      completedAt: draft.status === 'done' ? now : null,
      createdAt: now,
      updatedAt: now,
      owner_id: ownerId,
    });
    if (saved) resetForm();
  }

  async function toggleCompleted(todo: TodoRecord) {
    const completed = !todo.completed;
    const now = new Date();
    await crud.update(todo.id, {
      completed,
      status: completed ? 'done' : 'open',
      completedAt: completed ? now : null,
      updatedAt: now,
    });
  }

  const completedCount = crud.items.filter((todo) => todo.completed).length;

  if (crud.status === 'loading') return <LoadingState rows={4} />;
  if (crud.status === 'error') {
    return <ErrorState message={crud.error ?? 'Todos konnten nicht geladen werden.'} onRetry={() => void crud.refresh()} />;
  }

  return (
    <div className="space-y-600">
      <div className="flex flex-col gap-300 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-200 font-semibold uppercase tracking-widest text-primary">
            Persönliche Aufgaben
          </p>
          <h2 className="mt-100 text-500 font-semibold">Todo-Übersicht</h2>
          <p className="mt-200 text-300 text-muted-foreground">
            {crud.items.length} Todos · {completedCount} erledigt
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            document.getElementById('todo-title')?.focus();
          }}
          className="inline-flex items-center justify-center gap-200 rounded-md bg-primary px-400 py-300 text-300 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Plus className="icon-size-200" aria-hidden="true" />
          Neues Todo
        </button>
      </div>

      <form onSubmit={submit} className="grid gap-400 rounded-xl border border-border bg-muted p-400 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="todo-title" className="mb-200 block text-300 font-semibold">
            Titel
          </label>
          <input
            id="todo-title"
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            maxLength={200}
            required
            placeholder="Was ist zu tun?"
            className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="todo-description" className="mb-200 block text-300 font-semibold">
            Beschreibung
          </label>
          <textarea
            id="todo-description"
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            maxLength={2000}
            rows={3}
            placeholder="Optionale Details"
            className="w-full resize-y rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>
        <div>
          <label htmlFor="todo-status" className="mb-200 block text-300 font-semibold">
            Status
          </label>
          <select
            id="todo-status"
            value={draft.status}
            onChange={(event) => setDraft({ ...draft, status: event.target.value as TodoStatus })}
            className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="open">Offen</option>
            <option value="in-progress">In Arbeit</option>
            <option value="done">Erledigt</option>
          </select>
        </div>
        <div>
          <label htmlFor="todo-priority" className="mb-200 block text-300 font-semibold">
            Priorität
          </label>
          <select
            id="todo-priority"
            value={draft.priority}
            onChange={(event) => setDraft({ ...draft, priority: event.target.value as TodoPriority })}
            className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="low">Niedrig</option>
            <option value="medium">Mittel</option>
            <option value="high">Hoch</option>
          </select>
        </div>
        <div>
          <label htmlFor="todo-due-date" className="mb-200 block text-300 font-semibold">
            Fällig am
          </label>
          <input
            id="todo-due-date"
            type="date"
            value={draft.dueDate}
            onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })}
            className="w-full rounded-md border border-input bg-background px-300 py-200 text-400 focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>
        <div className="flex items-end justify-end gap-200">
          {editing ? (
            <button
              type="button"
              onClick={resetForm}
              disabled={crud.pending}
              className="rounded-md border border-border px-400 py-300 text-300 font-semibold focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            >
              Abbrechen
            </button>
          ) : null}
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center gap-200 rounded-md bg-primary px-400 py-300 text-300 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          >
            <Plus className="icon-size-200" aria-hidden="true" />
            {editing ? 'Änderungen speichern' : 'Todo anlegen'}
          </button>
        </div>
      </form>

      {crud.error ? (
        <ErrorState message={crud.error} onRetry={crud.clearError} />
      ) : null}

      {crud.items.length === 0 ? (
        <EmptyState
          title="Noch keine Todos"
          hint="Lege dein erstes Todo mit dem Formular oben an."
          action={(
            <button
              type="button"
              onClick={() => document.getElementById('todo-title')?.focus()}
              className="rounded-md border border-border px-400 py-200 text-300 font-semibold"
            >
              Erstes Todo erfassen
            </button>
          )}
        />
      ) : (
        <ul className="space-y-300">
          {crud.items.map((todo) => (
            <li key={todo.id} className="rounded-xl border border-border bg-card p-400 shadow-sm">
              {deleting === todo.id ? (
                <ConfirmDelete
                  label={todo.title}
                  pending={crud.pending}
                  onCancel={() => setDeleting(null)}
                  onConfirm={() => {
                    void crud.remove(todo.id).then((removed) => {
                      if (removed) setDeleting(null);
                    });
                  }}
                />
              ) : (
                <div className="flex items-start gap-300">
                  <button
                    type="button"
                    onClick={() => void toggleCompleted(todo)}
                    disabled={crud.pending}
                    aria-label={todo.completed ? `${todo.title} wieder öffnen` : `${todo.title} erledigen`}
                    className="mt-100 flex icon-size-300 items-center justify-center rounded-full border border-border text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                  >
                    {todo.completed ? <Check className="icon-size-200" aria-hidden="true" /> : <Circle className="icon-size-200" aria-hidden="true" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-200">
                      <h3 className={`text-400 font-semibold ${todo.completed ? 'text-muted-foreground line-through' : ''}`}>
                        {todo.title}
                      </h3>
                      <span className="rounded-full bg-muted px-200 py-100 text-200 font-semibold text-muted-foreground">
                        {statusLabel[todo.status]}
                      </span>
                      <span className={`rounded-full px-200 py-100 text-200 font-semibold ${todo.priority === 'high' ? 'bg-destructive text-destructive-foreground' : 'bg-accent text-accent-foreground'}`}>
                        {priorityLabel[todo.priority]}
                      </span>
                    </div>
                    {todo.description ? (
                      <p className="mt-200 whitespace-pre-wrap text-300 text-muted-foreground">
                        {todo.description}
                      </p>
                    ) : null}
                    {todo.dueDate ? (
                      <p className="mt-300 flex items-center gap-100 text-200 text-muted-foreground">
                        <CalendarDays className="icon-size-100" aria-hidden="true" />
                        Fällig {formatDateOnly(todo.dueDate)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-100">
                    <button
                      type="button"
                      onClick={() => startEdit(todo)}
                      disabled={crud.pending}
                      aria-label={`${todo.title} bearbeiten`}
                      className="rounded-md p-200 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                    >
                      <Pencil className="icon-size-200" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(todo.id)}
                      disabled={crud.pending}
                      aria-label={`${todo.title} löschen`}
                      className="rounded-md p-200 text-muted-foreground hover:bg-destructive hover:text-destructive-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                    >
                      <Trash2 className="icon-size-200" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatDateOnly(value: string): string {
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(parsed);
}

function normalizeTodo(todo: TodoRecord): TodoRecord {
  return {
    id: text(todo.id),
    title: text(todo.title),
    description: optionalText(todo.description),
    status: todo.status === 'in-progress' || todo.status === 'done'
      ? todo.status
      : 'open',
    priority: todo.priority === 'low' || todo.priority === 'high'
      ? todo.priority
      : 'medium',
    dueDate: optionalDateOnly(todo.dueDate),
    completed: todo.completed === true,
    completedAt: normalizeDate(todo.completedAt),
    createdAt: normalizeDate(todo.createdAt) ?? text(todo.createdAt),
    updatedAt: normalizeDate(todo.updatedAt) ?? text(todo.updatedAt),
    owner_id: text(todo.owner_id),
  };
}

function normalizeDate(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  return typeof value === 'string' && value.trim() ? value : null;
}

function optionalDateOnly(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  if (typeof value !== 'string') return null;
  return value.slice(0, 10).match(/^\d{4}-\d{2}-\d{2}$/u)?.[0] ?? null;
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
