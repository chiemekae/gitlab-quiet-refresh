export const CONTENT_SCRIPT_ID = 'gitlab-quiet-refresh';

export interface SitesApi {
  permissions: { getAll(): Promise<{ origins?: string[] }> };
  scripting: {
    getRegisteredContentScripts(filter: {
      ids: string[];
    }): Promise<{ id: string }[]>;
    unregisterContentScripts(filter: { ids: string[] }): Promise<void>;
    registerContentScripts(
      scripts: {
        id: string;
        matches: string[];
        js: string[];
        runAt: 'document_idle';
        persistAcrossSessions: boolean;
      }[],
    ): Promise<void>;
  };
}

export const siteOf = (origin: string) => `${origin}/*`;

// The pages detectPage() knows, as match patterns.
const ROUTES = ['/*/-/merge_requests/*', '/*/-/pipelines*', '/*/-/jobs/*'];

export const routesOf = (sites: readonly string[]) =>
  sites.flatMap((site) =>
    ROUTES.map((route) => site.replace(/\/\*$/, '') + route),
  );

// It runs on the sites you turned on: the host permissions you granted are the
// list, and the content script follows it.
export async function syncContentScripts(
  api: SitesApi,
  file: string,
): Promise<string[]> {
  const { origins = [] } = await api.permissions.getAll();
  const ids = [CONTENT_SCRIPT_ID];
  if ((await api.scripting.getRegisteredContentScripts({ ids })).length > 0) {
    await api.scripting.unregisterContentScripts({ ids });
  }
  if (origins.length > 0) {
    await api.scripting.registerContentScripts([
      {
        id: CONTENT_SCRIPT_ID,
        matches: routesOf(origins),
        js: [file],
        runAt: 'document_idle',
        // Without this, turning the extension off and on again leaves it dead
        // until the browser restarts.
        persistAcrossSessions: true,
      },
    ]);
  }
  return origins;
}
