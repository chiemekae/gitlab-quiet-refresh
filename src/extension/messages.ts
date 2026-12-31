import type { Fingerprint } from '../core/fingerprint';

// The one question a page asks the background. The background works out the
// GitLab resource itself, so a page can only ask for one of the four kinds.
export interface ReadRequest {
  pathname: string;
  search: string;
  fresh: boolean; // skip a read another tab just made
}

export type ReadReply =
  | { kind: 'read'; fingerprint: Fingerprint }
  | { kind: 'failed'; retryAfterMs: number }
  | { kind: 'off' }; // this site is not turned on: stop

export type Read = (request: ReadRequest) => Promise<ReadReply>;

export const FAILED: ReadReply = { kind: 'failed', retryAfterMs: 0 };
