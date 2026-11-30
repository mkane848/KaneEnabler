import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
);

export default defineConfig({
  plugins: [react()],
  // The footer shows the version, without shipping package.json to the client.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
