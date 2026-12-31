import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectPage } from '../../core/page';
import { fingerprintSource } from './source';

afterEach(() => {
  vi.useRealTimers();
});

describe('fingerprintSource', () => {
  const page = detectPage({
    pathname: '/g/p/-/jobs/3',
    search: '',
  })!;

  function setup() {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(new Response('{"status":"running"}')),
    );
    return { fetch, source: fingerprintSource(fetch, 1_000) };
  }

  it('reads the page from its GitLab instance', async () => {
    const { fetch, source } = setup();

    await expect(
      source.get('https://gitlab.example.com', page, 0),
    ).resolves.toEqual({ status: 'running' });
    expect(fetch.mock.calls[0]![0]).toBe(
      'https://gitlab.example.com/api/v4/projects/g%2Fp/jobs/3',
    );
  });

  it('shares a fresh read between tabs on the same page', async () => {
    vi.useFakeTimers({ now: 0 });
    const { fetch, source } = setup();

    await source.get('https://gitlab.example.com', page, 10_000);
    vi.setSystemTime(5_000);
    await source.get('https://gitlab.example.com', page, 10_000);
    expect(fetch).toHaveBeenCalledOnce();

    await source.get('https://gitlab.example.com', page, 0);
    await source.get('https://other.example.com', page, 10_000);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('does not keep a failed read', async () => {
    const { fetch, source } = setup();
    fetch.mockResolvedValueOnce(new Response('{}', { status: 502 }));

    await expect(
      source.get('https://gitlab.example.com', page, 10_000),
    ).rejects.toThrow('502');
    await expect(
      source.get('https://gitlab.example.com', page, 10_000),
    ).resolves.toEqual({ status: 'running' });
  });

  it('keeps a newer read when an older one fails', async () => {
    const { fetch, source } = setup();
    let fail: (response: Response) => void = () => undefined;
    fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        fail = resolve;
      }),
    );

    const older = source.get('https://gitlab.example.com', page, 10_000);
    await source.get('https://gitlab.example.com', page, 0);
    fail(new Response('{}', { status: 502 }));
    await expect(older).rejects.toThrow();

    await source.get('https://gitlab.example.com', page, 10_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('forgets reads older than a minute', async () => {
    vi.useFakeTimers({ now: 0 });
    const { fetch, source } = setup();

    await source.get('https://gitlab.example.com', page, 120_000);
    vi.setSystemTime(61_000);
    await source.get('https://gitlab.example.com', page, 120_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
