import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import App from '@/App';

const { invoke, invokeApproval, invokeSync, query, invokeJoke, session } = vi.hoisted(() => ({
  invoke: vi.fn(),
  invokeApproval: vi.fn(),
  invokeSync: vi.fn(),
  query: {
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    first: vi.fn().mockReturnThis(),
    after: vi.fn().mockReturnThis(),
    executePaginated: vi.fn(),
  },
  invokeJoke: vi.fn(),
  session: { user: { id: 'user-123', email: 'user@example.test' } },
}));
vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: async () => ({
    functions: {
      startPipeline: { invoke },
      startApproval: { invoke: invokeApproval },
      syncApprovalRuns: { invoke: invokeSync },
      getJoke: { invoke: invokeJoke },
    },
    data: { Pipeline_run_History: query },
  }),
}));
vi.mock('@/hooks/auth.context', () => ({
  useAuth: () => ({ session }),
}));

describe('App', () => {
  beforeEach(() => {
    invoke.mockReset();
    invokeApproval.mockReset();
    invokeSync.mockReset().mockResolvedValue({ synced: 0, failed: 0 });
    Object.values(query).forEach((mock) => mock.mockClear());
    query.executePaginated.mockReset().mockResolvedValue({ items: [], hasNextPage: false });
    invokeJoke.mockReset();
    session.user = { id: 'user-123', email: 'user@example.test' };
  });

  it('shows the signed-in user and passes the email with both inputs', async () => {
    invoke.mockResolvedValue('Fabric hat den Pipeline-Start angenommen.');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Rayfin Orchestrator' })).toBeVisible();
    const environment = screen.getByText(
      `Environment: ${import.meta.env.VITE_APP_ENVIRONMENT?.trim() || 'Nicht gesetzt'}`,
    );
    const headerVersion = environment.nextElementSibling;
    const themeButton = screen.getByRole('button', { name: /Design/ });
    expect(environment.parentElement?.children).toHaveLength(2);
    expect(headerVersion).toHaveTextContent('Version 0.9.9.3');
    expect(environment.nextElementSibling).toBe(headerVersion);
    expect(environment.parentElement?.nextElementSibling).toBe(themeButton);
    expect(screen.getByText('user@example.test')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Hello' } });
    fireEvent.change(screen.getByLabelText('Body'), { target: { value: 'Message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start pipeline' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith({
      subject: 'Hello', body: 'Message', userEmail: 'user@example.test',
    }));
    expect(await screen.findByRole('status')).toHaveTextContent('angenommen');
  });

  it('shows an actionable error when the invocation fails', async () => {
    invoke.mockRejectedValue(new Error('backend failure'));
    render(<App />);
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Hello' } });
    fireEvent.change(screen.getByLabelText('Body'), { target: { value: 'Message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start pipeline' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pipeline-Verlauf');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('prevents another submission while the request is pending', async () => {
    invoke.mockReturnValue(new Promise(() => {}));
    render(<App />);
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Hello' } });
    fireEvent.change(screen.getByLabelText('Body'), { target: { value: 'Message' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start pipeline' }));
    expect(await screen.findByRole('button', { name: 'Pipeline wird gestartet…' })).toBeDisabled();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('blocks starting when Rayfin cannot identify the user', () => {
    session.user.email = 'unknown';
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent('E-Mail-Adresse ist nicht verfügbar');
    expect(screen.getByRole('button', { name: 'Start pipeline' })).toBeDisabled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('switches tabs using the keyboard and preserves pipeline inputs', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Draft' } });
    const first = screen.getByRole('tab', { name: 'Pipeline Invoke' });
    const approval = screen.getByRole('tab', { name: 'Pipeline Approval' });
    const external = screen.getByRole('tab', { name: 'External Functions' });
    const todo = screen.getByRole('tab', { name: 'Todo' });
    const version = screen.getByRole('tab', { name: 'Version' });
    expect(screen.getAllByRole('tab')).toEqual([first, approval, external, todo, version]);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(approval).toHaveFocus();
    fireEvent.keyDown(approval, { key: 'ArrowRight' });
    expect(external).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Sprache' })).toHaveValue('de');
    fireEvent.keyDown(external, { key: 'ArrowRight' });
    expect(todo).toHaveFocus();
    fireEvent.keyDown(todo, { key: 'ArrowRight' });
    expect(version).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Version 0.9.9.3' })).toBeVisible();
    fireEvent.keyDown(version, { key: 'ArrowRight' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(version).toHaveFocus();
    fireEvent.keyDown(version, { key: 'Home' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'End' });
    expect(version).toHaveFocus();
    fireEvent.keyDown(version, { key: 'Home' });
    expect(screen.getByLabelText('Subject')).toHaveValue('Draft');
  });

  it('shows the version release notes and provides the hidden YouTube link', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Version' }));
    const panel = screen.getByRole('tabpanel', { name: 'Version' });
    expect(panel).toHaveTextContent('Version 0.9.9.3');
    expect(panel).toHaveTextContent('persönliche Todo-Verwaltung');
    expect(panel).toHaveTextContent('Environment wird als Text im Header angezeigt');
    expect(panel).toHaveTextContent('Offene Läufe werden alle 30 Sekunden synchronisiert');
    expect(panel).not.toHaveTextContent('MANAMANA');
    const link = screen.getByRole('link', { name: '?' });
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=9ytei6bu7kQ');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('starts the approval pipeline and only reports acceptance', async () => {
    invokeApproval.mockResolvedValue({
      message: 'Fabric hat den Pipeline-Start angenommen. Das Ergebnis findest du im Pipeline-Verlauf.',
      pipelineId: '5460608e-b6f3-4224-91e9-649878db584c',
      jobInstanceId: 'a7afba21-c212-4bef-962f-7a2cac955160',
      pipelineUrl: 'https://app.fabric.microsoft.com/workloads/data-pipeline/monitoring/workspaces/1678fbc7-ce98-474a-8ac4-40b8cd95340f/pipelines/5460608e-b6f3-4224-91e9-649878db584c/a7afba21-c212-4bef-962f-7a2cac955160?experience=fabric-developer',
    });
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Pipeline Approval' }));
    expect(screen.getByText(/Genehmigung erfolgt in Teams/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Start Pipeline' }));
    await waitFor(() => expect(invokeApproval).toHaveBeenCalledWith());
    expect(await screen.findByRole('status')).toHaveTextContent('angenommen');
    expect(screen.getByRole('table', { name: 'Pipeline-Aufrufe aus der SQL-Datenbank' })).toBeVisible();
    expect(query.orderBy).toHaveBeenCalledWith({ startedAt: 'desc', id: 'desc' });
  });

  it('syncs stored open runs every 30 seconds without requiring a new start or the approval tab', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval');
    const { unmount } = render(<App />);
    await waitFor(() => expect(invokeSync).toHaveBeenCalledOnce());
    expect(invokeApproval).not.toHaveBeenCalled();
    const intervalIndex = setIntervalSpy.mock.calls.findIndex(([, delay]) => delay === 30_000);
    expect(intervalIndex).toBeGreaterThanOrEqual(0);
    const intervalId = setIntervalSpy.mock.results[intervalIndex]?.value;
    const refresh = setIntervalSpy.mock.calls[intervalIndex]?.[0];
    if (typeof refresh === 'function') {
      await act(async () => {
        refresh();
      });
    }

    expect(invokeSync).toHaveBeenCalledTimes(2);
    unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(intervalId);
    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it('reads SQL rows and applies sorting, cursor paging, page size and status filters on the server', async () => {
    query.executePaginated.mockResolvedValue({
      items: [{
        id: 'row1', pipelineId: '5460608e-b6f3-4224-91e9-649878db584c',
        jobInstanceId: 'a7afba21-c212-4bef-962f-7a2cac955160',
        approvalText: 'Approval for ID 42', status: 'Completed',
        startedAt: '2026-11-17T07:00:00Z', lastSyncedAt: '2026-11-17T07:01:00Z',
      }],
      hasNextPage: true, endCursor: 'next-page',
    });
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Pipeline Approval' }));
    expect(await screen.findByText('Approval for ID 42')).toBeVisible();
    expect(query.first).toHaveBeenCalledWith(25);
    fireEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    await waitFor(() => expect(query.after).toHaveBeenCalledWith('next-page'));
    expect(screen.getByText(/Seite 2/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Approval-Text' }));
    await waitFor(() => expect(query.orderBy).toHaveBeenCalledWith({ approvalText: 'asc', id: 'desc' }));
    expect(screen.getByText(/Seite 1/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Statusfilter'), { target: { value: 'Completed' } });
    await waitFor(() => expect(query.where).toHaveBeenCalledWith({ status: { eq: 'Completed' } }));
    fireEvent.change(screen.getByLabelText('Zeilen pro Seite'), { target: { value: '10' } });
    await waitFor(() => expect(query.first).toHaveBeenCalledWith(10));
  });

  it('prevents a duplicate approval start while pending, even after switching tabs', async () => {
    invokeApproval.mockReturnValue(new Promise(() => {}));
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Pipeline Approval' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Pipeline' }));
    expect(await screen.findByRole('button', { name: 'Pipeline wird gestartet…' })).toBeDisabled();
    fireEvent.click(screen.getByRole('tab', { name: 'External Functions' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Pipeline Approval' }));
    expect(screen.getByRole('button', { name: 'Pipeline wird gestartet…' })).toBeDisabled();
    expect(invokeApproval).toHaveBeenCalledTimes(1);
  });

  it('warns to check the pipeline history after an unconfirmed approval start', async () => {
    invokeApproval.mockRejectedValue(new Error('backend failure'));
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Pipeline Approval' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Pipeline' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pipeline-Verlauf');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start Pipeline' })).toBeEnabled();
  });

  it('calls Rayfin with default and selected language and category', async () => {
    invokeJoke.mockResolvedValue({ ok: true, text: 'Example joke', error: '' });
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'External Functions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Get Joke' }));
    await waitFor(() => expect(invokeJoke).toHaveBeenCalledWith({ language: 'de', category: 'Any' }));
    expect(await screen.findByText('Example joke')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Sprache'), { target: { value: 'en' } });
    fireEvent.change(screen.getByLabelText('Kategorie'), { target: { value: 'Programming' } });
    fireEvent.click(screen.getByRole('button', { name: 'Get Joke' }));
    await waitFor(() => expect(invokeJoke).toHaveBeenCalledWith({ language: 'en', category: 'Programming' }));
  });

  it('shows provider errors without showing a stale joke', async () => {
    invokeJoke.mockResolvedValueOnce({ ok: true, text: 'Example joke', error: '' })
      .mockResolvedValueOnce({ ok: false, text: '', error: 'Kein Witz gefunden.' });
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'External Functions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Get Joke' }));
    expect(await screen.findByText('Example joke')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Get Joke' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kein Witz gefunden.');
    expect(screen.queryByText('Example joke')).toBeNull();
  });
});
