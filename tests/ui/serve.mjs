// The UI checks' web server: the performance tests' static server (scripts/perf/serve.mjs) on a
// fixed port, so playwright.config.mjs can wait for it and point baseURL at it.
import { serveDir } from '../../scripts/perf/serve.mjs';

const [dir = 'dist-perf', port = '4173'] = process.argv.slice(2);
const { url } = await serveDir(dir, Number(port));
console.log(`Serving ${dir} at ${url}`);
