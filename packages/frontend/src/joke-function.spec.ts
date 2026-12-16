import { afterEach, describe, expect, it, vi } from 'vitest';

const { registration } = vi.hoisted(() => ({
  registration: {
    handler: undefined as
      | ((language: string, category: string) => Promise<{ ok: boolean; text: string; error: string }>)
      | undefined,
  },
}));

vi.mock('@microsoft/fabric-user-data-functions', () => ({
  AudienceType: { Fabric: 'Fabric' },
  UserDataFunctions: class {
    func(name: string, handler: typeof registration.handler) {
      if (name === 'getJoke') registration.handler = handler;
    }
  },
}));

import '@rayfin-app/functions';

function handler() {
  if (!registration.handler) throw new Error('Function was not registered');
  return registration.handler;
}

afterEach(() => vi.unstubAllGlobals());

describe('getJoke', () => {
  it('requests a safe German joke in the selected category', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: false, safe: true, lang: 'de', category: 'Programming', type: 'single', joke: 'Example',
    })));
    vi.stubGlobal('fetch', fetchMock);
    await expect(handler()('de', 'Programming')).resolves.toEqual({ ok: true, text: 'Example', error: '' });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url.toString()).toBe('https://v2.jokeapi.dev/joke/Programming?lang=de&safe-mode=');
    expect(options.redirect).toBe('error');
  });

  it('formats a two-part English joke', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: false, safe: true, lang: 'en', category: 'Misc', type: 'twopart',
      setup: 'Question?', delivery: 'Answer.',
    }))));
    await expect(handler()('en', 'Any')).resolves.toEqual({
      ok: true, text: 'Question?\n\nAnswer.', error: '',
    });
  });

  it('rejects invalid input without making an external request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await handler()('de', '../other')).ok).toBe(false);
    expect((await handler()('fr', 'Any')).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports unavailable categories and does not leak provider bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('provider detail', { status: 404 })));
    const result = await handler()('de', 'Dark');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('kein Witz');
    expect(result.error).not.toContain('provider detail');
  });

  it('rejects unsafe and oversized responses', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: false, safe: false, lang: 'de', category: 'Misc', type: 'single', joke: 'Example',
      })))
      .mockResolvedValueOnce(new Response('x'.repeat(16385)));
    vi.stubGlobal('fetch', fetchMock);
    expect((await handler()('de', 'Any')).ok).toBe(false);
    expect((await handler()('de', 'Any')).ok).toBe(false);
  });

  it('surfaces network failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    const result = await handler()('en', 'Any');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('nicht erreichbar');
  });
});
