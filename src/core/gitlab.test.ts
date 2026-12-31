import { describe, expect, it, vi } from 'vitest';
import { createGitLabClient, GitLabError, retryAfterMs } from './gitlab';

function clientAnswering(...responses: (Response | Error)[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetch.mockRejectedValueOnce(response);
    else fetch.mockResolvedValueOnce(response);
  }
  const client = createGitLabClient({
    origin: 'https://gitlab.example.com',
    fetch,
    timeoutMs: 1_000,
  });
  return { client, fetch };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

describe('createGitLabClient', () => {
  it('reads the REST API with the session cookie', async () => {
    const { client, fetch } = clientAnswering(json({ state: 'opened' }));

    await expect(client.rest('/projects/1')).resolves.toEqual({
      state: 'opened',
    });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://gitlab.example.com/api/v4/projects/1');
    expect(init).toMatchObject({
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('never follows a redirect off the API', async () => {
    const { client, fetch } = clientAnswering(json({}));

    await client.rest('/projects/1');
    expect(fetch.mock.calls[0]![1]).toMatchObject({ redirect: 'error' });
  });

  it('carries how long GitLab asks to be left alone', async () => {
    const { client } = clientAnswering(
      new Response('', { status: 429, headers: { 'Retry-After': '30' } }),
    );

    await expect(client.rest('/projects/1')).rejects.toMatchObject({
      status: 429,
      retryAfterMs: 30_000,
    });
  });

  it('turns an error status into a GitLabError carrying it', async () => {
    const { client } = clientAnswering(json({}, 404));

    const error = await client.rest('/projects/1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitLabError);
    expect(error).toMatchObject({
      status: 404,
      name: 'GitLabError',
      message: 'GitLab answered 404', // no path: messages end up in logs
      retryAfterMs: 0,
    });
  });

  it('sends GraphQL queries as GET, with the variables as JSON', async () => {
    const { client, fetch } = clientAnswering(json({ data: { ok: true } }));

    await expect(
      client.graphql('query { ok }', { path: 'g/p' }),
    ).resolves.toEqual({ ok: true });
    const url = new URL(fetch.mock.calls[0]![0] as string);
    expect(url.pathname).toBe('/api/graphql');
    expect(url.searchParams.get('query')).toBe('query { ok }');
    expect(url.searchParams.get('variables')).toBe('{"path":"g/p"}');
  });

  it('raises a GraphQL error', async () => {
    const { client } = clientAnswering(
      json({ data: null, errors: [{ message: 'no field' }] }),
    );

    await expect(client.graphql('query { x }', {})).rejects.toThrow(
      'GraphQL error',
    );
  });
});

describe('retryAfterMs', () => {
  it.each([
    [null, 0],
    ['60', 60_000],
    ['Thu, 01 Jan 1970 00:01:30 GMT', 60_000],
    ['Thu, 01 Jan 1970 00:00:10 GMT', 0],
    ['soon', 0],
  ])('reads %s as %i ms', (header, ms) => {
    expect(retryAfterMs(header, 30_000)).toBe(ms);
  });
});
