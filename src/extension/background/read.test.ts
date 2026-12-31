import { describe, expect, it, vi } from 'vitest';
import { GitLabError } from '../../core/gitlab';
import type { ReadRequest } from '../messages';
import { createReader } from './read';

const ORIGIN = 'https://gitlab.example.com';
const PAGE = `${ORIGIN}/g/p/-/jobs/3`;
const job: ReadRequest = {
  pathname: '/g/p/-/jobs/3',
  search: '',
  fresh: false,
};

function setup() {
  const source = {
    get: vi.fn(() => Promise.resolve({ status: 'running' as const })),
  };
  const isOn = vi.fn(() => Promise.resolve(true));
  const read = createReader({ source, isOn, sharedReadMs: 10_000 });
  return { source, isOn, read };
}

describe('createReader', () => {
  it('reads the resource from the GitLab the page came from', async () => {
    const { read, source } = setup();

    await expect(read(PAGE, job)).resolves.toEqual({
      kind: 'read',
      fingerprint: { status: 'running' },
    });
    expect(source.get).toHaveBeenCalledWith(
      ORIGIN,
      expect.objectContaining({ type: 'job', project: 'g/p', id: '3' }),
      10_000,
    );
  });

  it('skips the shared read for a fresh one', async () => {
    const { read, source } = setup();

    await read(PAGE, { ...job, fresh: true });
    expect(source.get).toHaveBeenCalledWith(ORIGIN, expect.anything(), 0);
  });

  it('asks GitLab nothing for a site that is off, or another kind of page', async () => {
    const { read, isOn, source } = setup();
    await expect(
      read(PAGE, { ...job, pathname: '/dashboard/todos' }),
    ).resolves.toEqual({ kind: 'off' });

    isOn.mockResolvedValue(false);
    await expect(read(PAGE, job)).resolves.toEqual({ kind: 'off' });
    expect(isOn).toHaveBeenCalledWith(ORIGIN);
    expect(source.get).not.toHaveBeenCalled();
  });

  it('drops the answer when the site is turned off meanwhile', async () => {
    const { read, isOn } = setup();
    isOn.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(read(PAGE, job)).resolves.toEqual({ kind: 'off' });
  });

  it('says when a read failed, and how long GitLab wants to be left alone', async () => {
    const { read, source } = setup();
    source.get.mockRejectedValueOnce(new GitLabError(429, 30_000));
    await expect(read(PAGE, job)).resolves.toEqual({
      kind: 'failed',
      retryAfterMs: 30_000,
    });

    source.get.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(read(PAGE, job)).resolves.toEqual({
      kind: 'failed',
      retryAfterMs: 0,
    });
  });
});
