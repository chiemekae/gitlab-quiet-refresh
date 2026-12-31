export class GitLabError extends Error {
  readonly status: number;
  readonly retryAfterMs: number;

  constructor(status: number, retryAfterMs: number) {
    super(`GitLab answered ${String(status)}`);
    this.name = 'GitLabError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface GitLabClient {
  rest<T>(path: string): Promise<T>;
  // GraphQL over GET: read-only, and needs no CSRF token.
  graphql<T>(query: string, variables: Record<string, unknown>): Promise<T>;
}

export interface ClientOptions {
  origin: string;
  fetch: typeof fetch;
  timeoutMs: number;
}

interface GraphQLBody<T> {
  data: T;
  errors?: { message: string }[];
}

// Retry-After is a number of seconds or a date.
export function retryAfterMs(header: string | null, now: number): number {
  if (header === null) return 0;
  const seconds = Number(header);
  const ms = Number.isNaN(seconds) ? Date.parse(header) - now : seconds * 1_000;
  return Math.max(0, ms || 0);
}

export function createGitLabClient(options: ClientOptions): GitLabClient {
  async function get<T>(path: string): Promise<T> {
    const response = await options.fetch(`${options.origin}${path}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
      // The API answers in place. A redirect is a sign-in page, maybe on
      // another host: following it would take the read off this GitLab.
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs),
    });
    if (!response.ok) {
      throw new GitLabError(
        response.status,
        retryAfterMs(response.headers.get('Retry-After'), Date.now()),
      );
    }
    return (await response.json()) as T;
  }

  return {
    rest: (path) => get(`/api/v4${path}`),

    async graphql<T>(query: string, variables: Record<string, unknown>) {
      const params = new URLSearchParams({
        query,
        variables: JSON.stringify(variables),
      });
      const body = await get<GraphQLBody<T>>(`/api/graphql?${params}`);
      if (body.errors?.length) throw new Error('GraphQL error');
      return body.data;
    },
  };
}
