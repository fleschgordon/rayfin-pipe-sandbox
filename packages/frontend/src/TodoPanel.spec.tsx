import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TodoPanel } from './TodoPanel';

const { create, update, remove, query } = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  query: {
    select: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    first: vi.fn().mockReturnThis(),
    after: vi.fn().mockReturnThis(),
    executePaginated: vi.fn(),
  },
}));

vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: async () => ({
    data: {
      Todo: {
        select: vi.fn(() => query),
        create,
        update,
        delete: remove,
      },
    },
  }),
}));

vi.mock('@/hooks/auth.context', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-123', email: 'user@example.test' } },
  }),
}));

describe('TodoPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.executePaginated.mockResolvedValue({ items: [], hasNextPage: false });
  });

  it('creates a Todo with owner and editable common fields', async () => {
    create.mockResolvedValue({
      id: 'todo-1',
      title: 'Release prüfen',
      description: 'Smoke-Test ausführen',
      status: 'in-progress',
      priority: 'high',
      dueDate: new Date('2026-12-20T00:00:00Z'),
      completed: false,
      completedAt: null,
      createdAt: new Date('2026-12-16T10:00:00Z'),
      updatedAt: new Date('2026-12-16T10:00:00Z'),
      owner_id: 'user-123',
    });
    render(<TodoPanel />);
    expect(await screen.findByText('Noch keine Todos')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Release prüfen' } });
    fireEvent.change(screen.getByLabelText('Beschreibung'), { target: { value: 'Smoke-Test ausführen' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'in-progress' } });
    fireEvent.change(screen.getByLabelText('Priorität'), { target: { value: 'high' } });
    fireEvent.change(screen.getByLabelText('Fällig am'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Todo anlegen' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Release prüfen',
      description: 'Smoke-Test ausführen',
      status: 'in-progress',
      priority: 'high',
      dueDate: '2026-12-20',
      completed: false,
      owner_id: 'user-123',
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    })));
    expect(await screen.findByText('Release prüfen')).toBeVisible();
    expect(screen.getAllByText('In Arbeit')).toHaveLength(2);
    expect(screen.getByText(/Fällig 20.12.2026/)).toBeVisible();
  });

  it('edits and deletes an existing Todo', async () => {
    const todo = {
      id: 'todo-1',
      title: 'Alt',
      description: null,
      status: 'open' as const,
      priority: 'medium' as const,
      dueDate: null,
      completed: false,
      completedAt: null,
      createdAt: '2026-12-16T10:00:00Z',
      updatedAt: '2026-12-16T10:00:00Z',
      owner_id: 'user-123',
    };
    query.executePaginated.mockResolvedValue({ items: [todo], hasNextPage: false });
    update.mockResolvedValue({ ...todo, title: 'Neu', updatedAt: new Date() });
    remove.mockResolvedValue(undefined);
    render(<TodoPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Alt bearbeiten' }));
    fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Neu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(
      { id: 'todo-1' },
      expect.objectContaining({ title: 'Neu', updatedAt: expect.any(Date) }),
    ));
    expect(await screen.findByText('Neu')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Neu löschen' }));
    expect(screen.getByRole('alertdialog', { name: 'Neu löschen' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith({ id: 'todo-1' }));
  });

  it('shows an actionable load error', async () => {
    query.executePaginated.mockRejectedValue(new Error('backend unavailable'));
    render(<TodoPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Todos konnten nicht geladen werden',
    );
    expect(screen.getByRole('button', { name: 'Erneut versuchen' })).toBeVisible();
  });
});
