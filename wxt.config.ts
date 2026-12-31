import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  imports: false,
  modules: ['@wxt-dev/auto-icons'],
  autoIcons: { baseIconPath: 'assets/icon.svg' },
  zip: { zipSources: false },
  manifest: ({ browser }) => ({
    name: 'Quiet Refresh for GitLab',
    description:
      'Refreshes stale GitLab merge request, pipeline and job pages by itself, silently, and never over your work.',
    permissions: ['scripting', 'activeTab'],
    optional_host_permissions: ['https://*/*'],
    action: { default_title: 'Quiet Refresh for GitLab' },
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          id: 'gitlab-quiet-refresh@chiemekae.github.io',
          // the first Firefox that reads data_collection_permissions, an ESR
          strict_min_version: '140.0',
          data_collection_permissions: { required: ['none'] },
        },
      },
    }),
  }),
});
