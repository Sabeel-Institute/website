// @ts-check
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { builtSiteProblems } from './scripts/site-checks.mjs';

/**
 * Fails the build on problems in the built site as a whole (scripts/site-checks.mjs).
 * @type {import('astro').AstroIntegration}
 */
const siteChecks = {
  name: 'site-checks',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const problems = builtSiteProblems(fileURLToPath(dir));
      if (problems.length) throw new Error(`The built site has problems:\n- ${problems.join('\n- ')}`);
    },
  },
};

export default defineConfig({
  // Canonical origin, used for canonical links, absolute Open Graph URLs
  // (link previews in WhatsApp, Instagram, email), the sitemap, and
  // robots.txt. Change this when the site moves domains.
  site: 'https://oursabeel.com',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  image: { layout: 'constrained' },
  // The staff guide (src/pages/course-guide-*.astro) is unlisted.
  integrations: [sitemap({ filter: (page) => !/\/course-guide-[a-z0-9]+\/$/.test(page) }), siteChecks],
  vite: { plugins: [tailwindcss()] },
});
