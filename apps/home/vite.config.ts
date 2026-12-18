import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { supabasePreload } from '@mtg/profile/vite';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
);

export default defineConfig({
  // supabasePreload starts the sign-in library's download while the page loads (see
  // packages/profile/src/vitePlugin.ts).
  plugins: [react(), supabasePreload()],
  // The footer shows the version, without shipping package.json to the client.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
