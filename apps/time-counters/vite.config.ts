import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { supabasePreload } from '@mtg/profile/vite';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
);

export default defineConfig({
  plugins: [
    // No React Compiler: it was on here (December 2026) until the performance tests
    // (docs/performance.md) showed it adding 6.9 kB of JS and about 40 ms to
    // first paint on a slow phone, with no measurable gain on any interaction.
    react(),
    // Starts the sign-in library's download while the page loads (see
    // packages/profile/src/vitePlugin.ts).
    supabasePreload(),
  ],
  // Unset (the default '/') for this app's own standalone deploy; the
  // combined-platform build (scripts/build-platform.mjs at the repo root)
  // sets this to '/time-counters/' so the app's assets and its own
  // `${import.meta.env.BASE_URL}cards.json` fetch resolve correctly when
  // served from a subpath alongside the other tools.
  base: process.env.VITE_BASE_PATH || '/',
  // Baked in at build time so the About modal can show a version without
  // shipping the rest of package.json (scripts, devDependencies) to the client.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
