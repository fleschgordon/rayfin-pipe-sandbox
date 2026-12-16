import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { history, query, registration } = vi.hoisted(() => {
  const query = {
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    first: vi.fn().mockReturnThis(),
    after: vi.fn().mockReturnThis(),
    executePaginated: vi.fn(),
  };
  const history = {
    create: vi.fn(),
    update: vi.fn(),
    findById: vi.fn(),
    select: vi.fn(() => query),
  };
  return { history, query,
  registration: {
    handler: undefined as
      | ((subject: string, body: string, userEmail: string, ctx: { Tokens: { Fabric: string } }) => Promise<string>)
      | undefined,
    approvalHandler: undefined as
      | ((ctx: { Tokens: { Fabric: string }; getDataClient: () => { Pipeline_run_History: typeof history } }) => Promise<{
          message: string;
          pipelineId: string;
          jobInstanceId: string;
          pipelineUrl: string;
        }>)
      | undefined,
    approvalStatusHandler: undefined as
      | ((jobInstanceId: string, ctx: { Tokens: { Fabric: string } }) => Promise<string>)
      | undefined,
    syncHandler: undefined as
      | ((ctx: { Tokens: { Fabric: string }; getDataClient: () => { Pipeline_run_History: typeof history } }) => Promise<{ synced: number; failed: number }>)
      | undefined,
  },
  };
});

const ctx = { Tokens: { Fabric: 'token' }, getDataClient: () => ({ Pipeline_run_History: history }) };

vi.mock('@microsoft/fabric-user-data-functions', () => ({
  AudienceType: { Fabric: 'Fabric' },
  UserDataFunctions: class {
    func(
      name: string,
      handler:
        | typeof registration.handler
        | typeof registration.approvalHandler
        | typeof registration.approvalStatusHandler
        | typeof registration.syncHandler
    ) {
      if (name === 'startPipeline') registration.handler = handler as typeof registration.handler;
      if (name === 'startApproval') registration.approvalHandler = handler as typeof registration.approvalHandler;
      if (name === 'getApprovalStatus') registration.approvalStatusHandler = handler as typeof registration.approvalStatusHandler;
      if (name === 'syncApprovalRuns') registration.syncHandler = handler as typeof registration.syncHandler;
    }
  },
}));

import '@rayfin-app/functions';

function handler() {
  if (!registration.handler) throw new Error('Function was not registered');
  return registration.handler;
}

function approvalHandler() {
  if (!registration.approvalHandler) throw new Error('Approval function was not registered');
  return registration.approvalHandler;
}

function approvalStatusHandler() {
  if (!registration.approvalStatusHandler) throw new Error('Approval status function was not registered');
  return registration.approvalStatusHandler;
}

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.clearAllMocks();
  history.create.mockReset().mockResolvedValue({});
  history.update.mockReset().mockResolvedValue({});
  history.findById.mockReset().mockResolvedValue({ isTerminal: false });
  query.executePaginated.mockReset().mockResolvedValue({ items: [], hasNextPage: false });
});

describe('startPipeline', () => {
  it('sends the pipeline-specific parameter payload to Fabric', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(handler()('Subject text', 'Body text', 'user@example.test', { Tokens: { Fabric: 'token' } }))
      .resolves.toContain('angenommen');
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain('/jobs/Execute/instances');
    expect(JSON.parse(options.body)).toEqual({
      executionData: { parameters: { pSubject: 'Subject text', pBody: 'Body text', pUser: 'user@example.test' } },
    });

  });

  it('rejects invalid input without calling Fabric', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(handler()(' ', 'Body', 'user@example.test', { Tokens: { Fabric: 'token' } })).rejects.toThrow();
    await expect(handler()('Subject', 'Body', 'unknown', { Tokens: { Fabric: 'token' } })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not report success when Fabric rejects the request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 403 }));
    await expect(handler()('Subject', 'Body', 'user@example.test', { Tokens: { Fabric: 'token' } }))
      .rejects.toThrow('HTTP 403');
  });
});

describe('startApproval', () => {
  it('logs the attempt before starting the configured pipeline with a random approval text', async () => {
    const jobInstanceId = 'a7afba21-c212-4bef-962f-7a2cac955160';
    const fetchMock = vi.fn().mockImplementation(async () => {
      expect(history.create).toHaveBeenCalledOnce();
      return new Response(null, {
      status: 202,
      headers: {
        Location: `https://api.fabric.microsoft.com/v1/workspaces/1678fbc7-ce98-474a-8ac4-40b8cd95340f/items/5460608e-b6f3-4224-91e9-649878db584c/jobs/instances/${jobInstanceId}`,
      },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(approvalHandler()(ctx)).resolves.toEqual({
      message: 'Fabric hat den Pipeline-Start angenommen. Das Ergebnis findest du im Pipeline-Verlauf.',
      pipelineId: '5460608e-b6f3-4224-91e9-649878db584c',
      jobInstanceId,
      pipelineUrl: `https://app.fabric.microsoft.com/workloads/data-pipeline/monitoring/workspaces/1678fbc7-ce98-474a-8ac4-40b8cd95340f/pipelines/5460608e-b6f3-4224-91e9-649878db584c/${jobInstanceId}?experience=fabric-developer`,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.fabric.microsoft.com/v1/workspaces/1678fbc7-ce98-474a-8ac4-40b8cd95340f/items/5460608e-b6f3-4224-91e9-649878db584c/jobs/Execute/instances');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer token');
    const payload = JSON.parse(options.body);
    expect(payload.executionData.parameters.pApprovaltext).toMatch(/^Approval for ID [1-9]\d{0,5}$/);
    expect(history.create).toHaveBeenCalledWith(expect.objectContaining({
      approvalText: payload.executionData.parameters.pApprovaltext,
      status: 'Starting',
      isTerminal: false,
    }));
    expect(history.update).toHaveBeenCalledWith(
      { id: expect.any(String) }, { jobInstanceId, status: 'NotStarted' },
    );
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects a missing or unexpected run location', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 202 })));
    await expect(approvalHandler()(ctx)).rejects.toThrow('keine Run-ID');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, {
      status: 202,
      headers: { Location: 'https://example.test/run/123' },
    })));
    await expect(approvalHandler()(ctx)).rejects.toThrow('keine gültige Run-ID');
  });

  it.each([200, 403, 500])('does not report acceptance for HTTP %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status }));
    await expect(approvalHandler()(ctx)).rejects.toThrow(`HTTP ${status}`);
    expect(history.update).toHaveBeenCalledWith({ id: expect.any(String) }, expect.objectContaining({
      status: status === 403 ? 'StartRejected' : 'StartUnconfirmed', isTerminal: true,
    }));
  });

  it('warns to check history if the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    await expect(approvalHandler()(ctx)).rejects.toThrow('Pipeline-Verlauf');
    expect(history.update).toHaveBeenCalledWith({ id: expect.any(String) }, expect.objectContaining({
      status: 'StartUnconfirmed', isTerminal: true,
    }));
  });

  it('reports an unavailable Fabric token without making a request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const unavailable = { ...ctx, Tokens: { get Fabric(): string { throw new Error('unavailable'); } } };
    await expect(approvalHandler()(unavailable)).rejects.toThrow('Fabric-Token');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never starts Fabric if SQL cannot persist the attempt', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    history.create.mockRejectedValue(new Error('database unavailable'));
    await expect(approvalHandler()(ctx)).rejects.toThrow('database unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('syncApprovalRuns', () => {
  const openRun = {
    id: 'b3e90f83-855b-4ce8-918c-dcc3ebbb2614',
    pipelineId: '5460608e-b6f3-4224-91e9-649878db584c',
    jobInstanceId: 'a7afba21-c212-4bef-962f-7a2cac955160',
    startedAt: new Date().toISOString(),
  };

  function sync() {
    if (!registration.syncHandler) throw new Error('Sync function was not registered');
    return registration.syncHandler(ctx);
  }

  it('pages all open runs and persists terminal results, not just the latest run', async () => {
    query.executePaginated
      .mockResolvedValueOnce({ items: [openRun], hasNextPage: true, endCursor: 'page2' })
      .mockResolvedValueOnce({ items: [{ ...openRun, id: 'another-row' }], hasNextPage: false });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'Completed' }))));
    await expect(sync()).resolves.toEqual({ synced: 2, failed: 0 });
    expect(query.where).toHaveBeenCalledWith({ isTerminal: { eq: false } });
    expect(query.after).toHaveBeenCalledWith('page2');
    expect(history.update).toHaveBeenCalledTimes(2);
    expect(history.update).toHaveBeenCalledWith({ id: openRun.id }, {
      status: 'Completed', isTerminal: true, lastSyncedAt: expect.any(String), syncError: '',
    });
  });

  it('retains the last known status on provider failure and records a retryable sync error', async () => {
    query.executePaginated.mockResolvedValue({ items: [openRun], hasNextPage: false });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 403 })));
    await expect(sync()).resolves.toEqual({ synced: 0, failed: 1 });
    expect(history.update).toHaveBeenCalledWith({ id: openRun.id }, {
      syncError: expect.stringContaining('30 Sekunden'),
    });
  });

  it('does not overwrite a terminal status persisted by another browser', async () => {
    query.executePaginated.mockResolvedValue({ items: [openRun], hasNextPage: false });
    history.findById.mockResolvedValue({ isTerminal: true });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'InProgress' }))));
    await sync();
    expect(history.update).not.toHaveBeenCalled();
  });

  it('marks stranded starts without a Run-ID unconfirmed without retrying the pipeline', async () => {
    query.executePaginated.mockResolvedValue({
      items: [{ ...openRun, jobInstanceId: null, startedAt: new Date(Date.now() - 180_000).toISOString() }],
      hasNextPage: false,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await sync();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(history.update).toHaveBeenCalledWith({ id: openRun.id }, expect.objectContaining({
      status: 'StartUnconfirmed', isTerminal: true,
    }));
  });
});

describe('getApprovalStatus', () => {
  it('reads the status of the configured approval pipeline job', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ status: 'InProgress' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    await expect(approvalStatusHandler()(
      'a7afba21-c212-4bef-962f-7a2cac955160',
      { Tokens: { Fabric: 'token' } },
    )).resolves.toBe('InProgress');
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.fabric.microsoft.com/v1/workspaces/1678fbc7-ce98-474a-8ac4-40b8cd95340f/items/5460608e-b6f3-4224-91e9-649878db584c/jobs/instances/a7afba21-c212-4bef-962f-7a2cac955160');
    expect(options.headers.Authorization).toBe('Bearer token');
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects invalid run IDs without calling Fabric', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(approvalStatusHandler()('invalid', { Tokens: { Fabric: 'token' } }))
      .rejects.toThrow('Run-ID ist ungültig');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
