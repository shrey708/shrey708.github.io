import { defineConfig } from 'astro/config';

// For a user site (repo named shrey708.github.io) the base is "/".
// For a project site (any other repo name) set SITE_BASE to "/<repo-name>".
export default defineConfig({
  site: process.env.SITE_URL || 'https://shrey708.github.io',
  base: process.env.SITE_BASE || '/',
  build: { inlineStylesheets: 'always' },
});
