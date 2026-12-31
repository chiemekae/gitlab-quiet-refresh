import { GitLabError } from '../../core/gitlab';
import { detectPage } from '../../core/page';
import { FAILED, type ReadReply, type ReadRequest } from '../messages';
import type { FingerprintSource } from './source';

export interface ReaderOptions {
  source: FingerprintSource;
  isOn: (origin: string) => Promise<boolean>;
  sharedReadMs: number;
}

// The background's whole job: answer what a resource looks like now. It knows
// no tabs and keeps no page state, so it has nothing to refresh by mistake.
export function createReader({ source, isOn, sharedReadMs }: ReaderOptions) {
  return async (
    senderUrl: string,
    { pathname, search, fresh }: ReadRequest,
  ): Promise<ReadReply> => {
    const { origin } = new URL(senderUrl);
    const page = detectPage({ pathname, search });
    if (!page || !(await isOn(origin))) return { kind: 'off' };

    const reply = await source.get(origin, page, fresh ? 0 : sharedReadMs).then(
      (fingerprint): ReadReply => ({ kind: 'read', fingerprint }),
      (error: unknown): ReadReply =>
        error instanceof GitLabError
          ? { kind: 'failed', retryAfterMs: error.retryAfterMs }
          : FAILED,
    );
    // You may have turned the site off while GitLab was answering.
    return (await isOn(origin)) ? reply : { kind: 'off' };
  };
}
