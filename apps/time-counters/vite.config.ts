import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
);

export default defineConfig({
  plugins: [
    react(),
    // React Compiler, first app in the monorepo to get it (smallest, no
    // backend, and `npx react-compiler-healthcheck` compiles all 20 of its
    // components plus the 33 in @mtg/ui and @mtg/profile, which Vite resolves
    // to source and so compiles here too). Existing useMemo/useCallback stay:
    // the compiler keeps their guarantees, and removing them is a separate
    // change worth measuring. Tests run through it as well, since
    // vitest.config.ts merges this config. REACT_COMPILER=off leaves it out,
    // only so the performance tests can measure what it buys (docs/performance.md).
    ...(process.env.REACT_COMPILER === 'off' ? [] : [babel({ presets: [reactCompilerPreset()] })]),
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
