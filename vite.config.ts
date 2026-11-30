/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { COPY, SITE_URL } from './src/config.ts';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * One source of truth for the document head. `index.html` carries a marker so
 * the canonical, Open Graph and Twitter URLs are always built from SITE_URL
 * instead of being copied by hand.
 */
function wayfinderMeta(): Plugin {
  const title = `${COPY.title} — Haptic Navigation Playground`;
  const image = `${SITE_URL}/og.png`;
  const url = `${SITE_URL}/`;
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(COPY.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta name="theme-color" content="#f6f5f0" media="(prefers-color-scheme: light)" />`,
    `<meta name="theme-color" content="#10100f" media="(prefers-color-scheme: dark)" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Wayfinder Haptic Playground" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(COPY.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtml(COPY.ogAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(COPY.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(COPY.ogAlt)}" />`,
  ].join('\n    ');

  return {
    name: 'wayfinder-meta',
    transformIndexHtml(html) {
      return html
        .replace(/<title>.*?<\/title>\s*/i, '')
        .replace('<!-- wayfinder:meta -->', tags);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), wayfinderMeta()],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    environment: 'node',
  },
});
