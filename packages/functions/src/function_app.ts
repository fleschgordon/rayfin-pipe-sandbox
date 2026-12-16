import { randomInt, randomUUID } from 'node:crypto';
import type { UniversalAppSchema } from '@rayfin-app/shared';
import {
  AudienceType,
  UserDataFunctions,
  type RayfinContext,
} from '@microsoft/fabric-user-data-functions';

const udf = new UserDataFunctions();

const workspaceId = '1678fbc7-ce98-474a-8ac4-40b8cd95340f';
const messagePipelineId = 'e915876b-9782-4b79-a644-b08f7cd8363e';
const approvalPipelineId = '5460608e-b6f3-4224-91e9-649878db584c';
const pipelineUrl =
  `https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/items/${messagePipelineId}/jobs/Execute/instances`;
const approvalPipelineUrl =
  `https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/items/${approvalPipelineId}/jobs/Execute/instances`;
const approvalStatusUrl =
  `https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/items/${approvalPipelineId}/jobs/instances`;
const acceptedMessage =
  'Fabric hat den Pipeline-Start angenommen. Das Ergebnis findest du im Pipeline-Verlauf.';

type ApprovalRun = {
  message: string;
  pipelineId: string;
  jobInstanceId: string;
  pipelineUrl: string;
};

class PipelineStartError extends Error {
  constructor(message: string, readonly rejected: boolean) {
    super(message);
  }
}

async function invokePipeline(
  ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>,
  url: string,
  parameters?: { pSubject: string; pBody: string; pUser: string } | { pApprovaltext: string }
): Promise<Response> {
  let token: string;
  try {
    token = ctx.Tokens.Fabric;
  } catch {
    throw new PipelineStartError('Das Fabric-Token für die App-Identität ist nicht verfügbar.', true);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(parameters ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(parameters ? { body: JSON.stringify({ executionData: { parameters } }) } : {}),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new PipelineStartError('Fabric ist nicht erreichbar oder die Anfrage hat das Zeitlimit überschritten. Prüfe den Pipeline-Verlauf vor einem erneuten Versuch.', false);
  }

  if (response.status !== 202) {
    throw new PipelineStartError(`Fabric hat den Pipeline-Start nicht bestätigt (HTTP ${response.status}). Prüfe die Berechtigungen und den Pipeline-Verlauf.`, response.status >= 400 && response.status < 500 && response.status !== 408);
  }

  return response;
}

function getApprovalRun(response: Response): ApprovalRun {
  const location = response.headers.get('Location');
  if (!location) {
    throw new Error('Fabric hat keine Run-ID für den gestarteten Pipeline-Lauf zurückgegeben.');
  }

  let url: URL;
  try {
    url = new URL(location);
  } catch {
    throw new Error('Fabric hat keine gültige Run-ID für den gestarteten Pipeline-Lauf zurückgegeben.');
  }

  const prefix =
    `/v1/workspaces/${workspaceId}/items/${approvalPipelineId}/jobs/instances/`;
  const jobInstanceId = url.pathname.startsWith(prefix)
    ? url.pathname.slice(prefix.length)
    : '';
  if (
    url.origin !== 'https://api.fabric.microsoft.com' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobInstanceId)
  ) {
    throw new Error('Fabric hat keine gültige Run-ID für den gestarteten Pipeline-Lauf zurückgegeben.');
  }

  return {
    message: acceptedMessage,
    pipelineId: approvalPipelineId,
    jobInstanceId,
    pipelineUrl:
      `https://app.fabric.microsoft.com/workloads/data-pipeline/monitoring/workspaces/${workspaceId}` +
      `/pipelines/${approvalPipelineId}/${jobInstanceId}?experience=fabric-developer`,
  };
}

udf.func(
  'startPipeline',
  async (
    subject: string,
    body: string,
    userEmail: string,
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>
  ): Promise<string> => {
    if (
      typeof subject !== 'string' ||
      typeof body !== 'string' ||
      typeof userEmail !== 'string' ||
      !subject.trim() ||
      !body.trim() ||
      !userEmail.trim() ||
      userEmail.trim().toLowerCase() === 'unknown' ||
      subject.length > 1000 ||
      body.length > 8000 ||
      userEmail.length > 320
    ) {
      throw new Error('Eine Benutzer-E-Mail-Adresse sowie Subject und Body sind erforderlich.');
    }

    await invokePipeline(ctx, pipelineUrl, {
      pSubject: subject, pBody: body, pUser: userEmail,
    });
    return acceptedMessage;
  },
  []
);

udf.func(
  'startApproval',
  async (
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>
  ): Promise<ApprovalRun> => {
    const history = ctx.getDataClient().Pipeline_run_History;
    const id = randomUUID();
    const approvalText = `Approval for ID ${randomInt(1, 1_000_000)}`;
    // Persist the attempt before calling Fabric so a database outage cannot create an unlogged job.
    await history.create({
      id,
      pipelineId: approvalPipelineId,
      approvalText,
      status: 'Starting',
      isTerminal: false,
      startedAt: new Date().toISOString(),
    });

    let run: ApprovalRun;
    try {
      const response = await invokePipeline(ctx, approvalPipelineUrl, { pApprovaltext: approvalText });
      run = getApprovalRun(response);
    } catch (error) {
      const rejected = error instanceof PipelineStartError && error.rejected;
      await history.update({ id }, {
        status: rejected ? 'StartRejected' : 'StartUnconfirmed',
        isTerminal: true,
        syncError: rejected
          ? 'Fabric hat den Start abgelehnt. Berechtigungen und Pipeline-Verlauf prüfen.'
          : 'Start nicht bestätigt. Vor erneutem Start den Fabric-Pipeline-Verlauf prüfen.',
      });
      throw error;
    }

    try {
      await history.update({ id }, { jobInstanceId: run.jobInstanceId, status: 'NotStarted' });
    } catch {
      throw new Error(`Pipeline gestartet, aber Run-ID nicht gespeichert: ${run.jobInstanceId}. Vor erneutem Start den Fabric-Pipeline-Verlauf prüfen.`);
    }
    return run;
  },
  []
);

async function readApprovalStatus(
    jobInstanceId: string,
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>
  ): Promise<string> {
    if (
      typeof jobInstanceId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobInstanceId)
    ) {
      throw new Error('Die Run-ID ist ungültig.');
    }

    let token: string;
    try {
      token = ctx.Tokens.Fabric;
    } catch {
      throw new Error('Das Fabric-Token für die App-Identität ist nicht verfügbar.');
    }

    let response: Response;
    try {
      response = await fetch(`${approvalStatusUrl}/${jobInstanceId}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error('Der Pipeline-Status konnte nicht von Fabric abgerufen werden.');
    }

    if (response.status !== 200) {
      throw new Error(`Der Pipeline-Status konnte nicht abgerufen werden (HTTP ${response.status}).`);
    }

    let data: unknown;
    try {
      data = await readJsonResponse(response);
    } catch {
      throw new Error('Fabric hat einen ungültigen Pipeline-Status zurückgegeben.');
    }
    if (
      !data ||
      typeof data !== 'object' ||
      !('status' in data) ||
      typeof data.status !== 'string' ||
      !data.status.trim() ||
      data.status.length > 64
    ) {
      throw new Error('Fabric hat einen ungültigen Pipeline-Status zurückgegeben.');
    }

    return data.status;
}

udf.func(
  'getApprovalStatus',
  async (
    jobInstanceId: string,
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>
  ): Promise<string> => readApprovalStatus(jobInstanceId, ctx),
  []
);

const terminalStatuses = new Set([
  'Completed', 'Failed', 'Succeeded', 'Cancelled', 'Canceled', 'Deduped',
]);

udf.func(
  'syncApprovalRuns',
  async (
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>
  ): Promise<{ synced: number; failed: number }> => {
    const history = ctx.getDataClient().Pipeline_run_History;
    let cursor: string | undefined;
    let synced = 0;
    let failed = 0;
    do {
      const query = history.select([
        'id', 'pipelineId', 'jobInstanceId', 'startedAt',
      ]).where({ isTerminal: { eq: false } }).orderBy({ id: 'asc' }).first(100);
      const page = await (cursor ? query.after(cursor) : query).executePaginated();
      for (let offset = 0; offset < page.items.length; offset += 5) {
        await Promise.all(page.items.slice(offset, offset + 5).map(async (run) => {
          if (run.pipelineId !== approvalPipelineId) {
            failed++;
            await history.update({ id: run.id }, { syncError: 'Unbekannte Pipeline-ID. Konfiguration prüfen.' });
            return;
          }
          if (!run.jobInstanceId) {
            if (Date.now() - new Date(run.startedAt).getTime() > 120_000) {
              await history.update({ id: run.id }, {
                status: 'StartUnconfirmed',
                isTerminal: true,
                syncError: 'Keine Run-ID gespeichert. Vor erneutem Start den Fabric-Pipeline-Verlauf prüfen.',
              });
            }
            return;
          }
          try {
            const status = await readApprovalStatus(run.jobInstanceId, ctx);
            // Another open browser may already have persisted the terminal result.
            const current = await history.findById(run.id);
            if (!current) throw new Error('Pipeline history row missing');
            if (!current.isTerminal) {
              await history.update({ id: run.id }, {
                status,
                isTerminal: terminalStatuses.has(status),
                lastSyncedAt: new Date().toISOString(),
                syncError: '',
              });
            }
            synced++;
          } catch {
            failed++;
            await history.update({ id: run.id }, {
              syncError: 'Status nicht aktualisiert. Berechtigungen und Fabric-Verlauf prüfen; erneuter Versuch in 30 Sekunden.',
            });
          }
        }));
      }
      if (page.hasNextPage && !page.endCursor) throw new Error('Die Datenbank hat keinen Paging-Cursor geliefert.');
      cursor = page.hasNextPage ? page.endCursor : undefined;
    } while (cursor);
    return { synced, failed };
  },
  []
);

const jokeCategories = ['Any', 'Misc', 'Programming', 'Dark', 'Pun', 'Spooky', 'Christmas'];

async function readJsonResponse(response: Response): Promise<unknown> {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16384) throw new Error('Response too large');
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    await reader.cancel();
  }
}

udf.func(
  'getJoke',
  async (
    language: string,
    category: string
  ): Promise<{ ok: boolean; text: string; error: string }> => {
    if (!['de', 'en'].includes(language) || !jokeCategories.includes(category)) {
      return { ok: false, text: '', error: 'Ungültige Sprache oder Kategorie.' };
    }

    const url = new URL(`https://v2.jokeapi.dev/joke/${category}`);
    url.searchParams.set('lang', language);
    url.searchParams.set('safe-mode', '');

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
      });
    } catch {
      return { ok: false, text: '', error: 'Die JokeAPI ist nicht erreichbar oder die Anfrage hat zu lange gedauert.' };
    }

    if (response.status === 404) {
      return { ok: false, text: '', error: 'Für diese Sprache und Kategorie wurde kein Witz gefunden.' };
    }
    if (!response.ok) {
      return { ok: false, text: '', error: `Die JokeAPI hat die Anfrage abgelehnt (HTTP ${response.status}).` };
    }

    let data: unknown;
    try {
      data = await readJsonResponse(response);
    } catch {
      return { ok: false, text: '', error: 'Die Antwort der JokeAPI konnte nicht gelesen werden.' };
    }
    if (!data || typeof data !== 'object') {
      return { ok: false, text: '', error: 'Die JokeAPI hat eine ungültige Antwort geliefert.' };
    }
    const joke = data as Record<string, unknown>;
    if (joke.error !== false || joke.safe !== true || joke.lang !== language ||
        (category !== 'Any' && joke.category !== category)) {
      return { ok: false, text: '', error: 'Für diese Auswahl wurde kein passender Witz geliefert.' };
    }
    let text: string;
    if (joke.type === 'single' && typeof joke.joke === 'string') {
      text = joke.joke;
    } else if (joke.type === 'twopart' && typeof joke.setup === 'string' && typeof joke.delivery === 'string') {
      text = `${joke.setup}\n\n${joke.delivery}`;
    } else {
      return { ok: false, text: '', error: 'Die JokeAPI hat eine ungültige Antwort geliefert.' };
    }
    if (!text.trim() || text.length > 4000) {
      return { ok: false, text: '', error: 'Die JokeAPI hat eine ungültige Antwort geliefert.' };
    }
    return { ok: true, text, error: '' };
  },
  []
);
