import { useCallback, useEffect, useRef, useState } from 'react';
import type { PipelineRunRecord } from '@rayfin-app/shared';

import { getRayfinClient } from '@/lib/rayfin-client';

const statuses = [
  'Starting', 'NotStarted', 'InProgress', 'Completed', 'Failed', 'Cancelled',
  'Deduped', 'Succeeded', 'Canceled', 'StartRejected', 'StartUnconfirmed',
];
const columns = [
  { key: 'startedAt', label: 'Pipeline-Start' },
  { key: 'approvalText', label: 'Approval-Text' },
  { key: 'status', label: 'Status' },
  { key: 'lastSyncedAt', label: 'Zuletzt synchronisiert' },
  { key: 'jobInstanceId', label: 'Run-ID' },
  { key: 'syncError', label: 'Hinweis' },
] as const;
type SortKey = (typeof columns)[number]['key'];
const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'medium' });
function formatDate(value: string | Date | null | undefined) {
  return value ? dateFormat.format(new Date(value)) : '–';
}

function runUrl(run: PipelineRunRecord) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!run.jobInstanceId || !uuid.test(run.jobInstanceId) || !uuid.test(run.pipelineId)) return undefined;
  return `https://app.fabric.microsoft.com/workloads/data-pipeline/monitoring/workspaces/48bf2aeb-43e2-4940-befa-ea6904740b90/pipelines/${run.pipelineId}/${run.jobInstanceId}?experience=fabric-developer`;
}

export function ApprovalPanel() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [listError, setListError] = useState('');
  const [rows, setRows] = useState<PipelineRunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [pageSize, setPageSize] = useState(25);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [nextCursor, setNextCursor] = useState<string>();
  const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({
    key: 'startedAt', direction: 'desc',
  });
  const startInFlight = useRef(false);
  const syncInFlight = useRef(false);
  const cursor = cursors[cursors.length - 1];

  const sync = useCallback(async () => {
    if (syncInFlight.current) return;
    syncInFlight.current = true;
    try {
      const client = await getRayfinClient();
      setRefreshing(true);
      const result = await client.functions.syncApprovalRuns.invoke();
      setSyncError(result.failed
        ? `${result.failed} Pipeline-Status konnten nicht aktualisiert werden. Details stehen in der Historie; erneuter Versuch in 30 Sekunden.`
        : '');
    } catch {
      setSyncError('Die Status-Synchronisierung ist fehlgeschlagen. Prüfe Verbindung und Berechtigungen. Erneuter Versuch in 30 Sekunden.');
    } finally {
      syncInFlight.current = false;
      setRefreshing(false);
      setRevision((value) => value + 1);
    }
  }, []);

  // The panel stays mounted when tabs change, so all stored open jobs keep syncing.
  useEffect(() => {
    const initial = window.setTimeout(() => { void sync(); }, 0);
    const interval = window.setInterval(() => { void sync(); }, 30_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [sync]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setListError('');
      try {
        const client = await getRayfinClient();
        let query = client.data.Pipeline_run_History.select([
          'id', 'pipelineId', 'jobInstanceId', 'approvalText', 'status',
          'isTerminal', 'startedAt', 'lastSyncedAt', 'syncError',
        ]).orderBy({ [sort.key]: sort.direction, id: 'desc' }).first(pageSize);
        if (statusFilter) query = query.where({ status: { eq: statusFilter } });
        if (cursor) query = query.after(cursor);
        const page = await query.executePaginated();
        if (page.hasNextPage && !page.endCursor) throw new Error('Missing paging cursor');
        if (active) {
          setRows(page.items);
          setNextCursor(page.hasNextPage ? page.endCursor : undefined);
        }
      } catch {
        if (active) setListError('Die SQL-Historie konnte nicht geladen werden. Prüfe Verbindung und Datenbank-Berechtigungen und aktualisiere erneut.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [cursor, pageSize, sort, statusFilter, revision]);

  function changeSort(key: SortKey) {
    setSort((current) => ({
      key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
    setCursors([undefined]);
  }

  async function startApproval() {
    if (startInFlight.current) return;
    startInFlight.current = true;
    setPending(true);
    setMessage('');
    setError('');
    try {
      const client = await getRayfinClient();
      const result = await client.functions.startApproval.invoke();
      setMessage(result.message);
    } catch {
      setError('Der Pipeline-Start konnte nicht bestätigt werden. Prüfe die SQL-Historie, die Berechtigungen der App-Identität und den Fabric-Pipeline-Verlauf, bevor du es erneut versuchst.');
    } finally {
      startInFlight.current = false;
      setPending(false);
      setCursors([undefined]);
      setRevision((value) => value + 1);
    }
  }

  const controlClass = 'rounded-md border border-input bg-background px-300 py-200 text-300 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';

  return (
    <>
      <h2 className="text-500 font-semibold">Pipeline Approval</h2>
      <p className="mt-200 text-300 text-muted-foreground">
        Die Pipeline pApproval startet eine Approval-Anfrage in Teams. Die Genehmigung
        erfolgt in Teams, nicht in dieser App.
      </p>
      <p className="mt-200 text-300 text-muted-foreground">
        Der Start erfolgt mit den Berechtigungen des App-Besitzers. Für diesen Funktionstest
        wird pApprovaltext mit „Approval for ID …“ und einer Zufallszahl befüllt.
      </p>
      <div className="mt-600 space-y-500">
        <button type="button" onClick={startApproval} disabled={pending}
          className="rounded-md bg-primary px-500 py-300 text-300 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
          {pending ? 'Pipeline wird gestartet…' : 'Start Pipeline'}
        </button>
        {message && <p role="status" className="text-300">{message}</p>}
        {error && <p role="alert" className="text-300 text-destructive">{error}</p>}
        <div className="flex flex-wrap items-end gap-400">
          <label className="flex flex-col gap-200 text-300">
            Statusfilter
            <select className={controlClass} value={statusFilter} onChange={(event) => {
              setStatusFilter(event.target.value); setCursors([undefined]);
            }}>
              <option value="">Alle Status</option>
              {statuses.map((status) => <option key={status}>{status}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-200 text-300">
            Zeilen pro Seite
            <select className={controlClass} value={pageSize} onChange={(event) => {
              setPageSize(Number(event.target.value)); setCursors([undefined]);
            }}>
              {[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <button type="button" className={controlClass} disabled={refreshing} onClick={() => { void sync(); }}>
            {refreshing ? 'Synchronisiert…' : 'Aktualisieren'}
          </button>
        </div>
        <p className="text-300 text-muted-foreground">
          Gemeinsame SQL-Historie · Offene Läufe werden in allen Tabs alle 30 Sekunden synchronisiert.
          Der Pipeline-Endstatus ist keine separate Bestätigung der Approval-Entscheidung.
        </p>
        {syncError && <p role="alert" className="text-300 text-destructive">{syncError}</p>}
        {listError && <p role="alert" className="text-300 text-destructive">{listError}</p>}
        <div className="overflow-x-auto rounded-lg border border-border">
          <table aria-label="Pipeline-Aufrufe aus der SQL-Datenbank" aria-busy={loading} className="w-full text-left text-300">
            <thead className="bg-secondary">
              <tr>{columns.map(({ key, label }) => (
                <th key={key} scope="col" className="whitespace-nowrap p-300"
                  aria-sort={sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" onClick={() => changeSort(key)} className="font-semibold focus-visible:outline-2 focus-visible:outline-ring">
                    {label}{sort.key === key ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}</tr>
            </thead>
            <tbody>
              {!listError && rows.map((run) => (
                <tr key={run.id} className="border-t border-border">
                  <td className="whitespace-nowrap p-300">{formatDate(run.startedAt)}</td>
                  <td className="p-300">{run.approvalText}</td>
                  <td className="p-300 font-semibold">{run.status}</td>
                  <td className="whitespace-nowrap p-300">{formatDate(run.lastSyncedAt)}</td>
                  <td className="p-300 font-mono">
                    {runUrl(run) ? (
                      <a href={runUrl(run)} target="_blank" rel="noreferrer" className="text-primary underline focus-visible:outline-2 focus-visible:outline-ring">
                        {run.jobInstanceId}
                      </a>
                    ) : (run.jobInstanceId || '–')}
                  </td>
                  <td className="p-300">{run.syncError || '–'}</td>
                </tr>
              ))}
              {(!rows.length || listError) && (
                <tr><td colSpan={columns.length} className="p-500 text-muted-foreground">
                  {loading ? 'Historie wird geladen…' : listError ? 'Historie nicht verfügbar.' : 'Keine Pipeline-Aufrufe für diese Auswahl.'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-300">
          <button type="button" className={controlClass} disabled={cursors.length === 1 || loading || !!listError}
            onClick={() => setCursors((value) => value.slice(0, -1))}>Zurück</button>
          <span className="text-300">Seite {cursors.length} · {rows.length} Einträge</span>
          <button type="button" className={controlClass} disabled={!nextCursor || loading || !!listError}
            onClick={() => setCursors((value) => [...value, nextCursor])}>Weiter</button>
        </div>
      </div>
    </>
  );
}
