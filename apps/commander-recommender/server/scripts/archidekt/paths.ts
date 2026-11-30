import path from 'node:path';

// __dirname, not import.meta.url: this app compiles as CommonJS — see
// fetch-scryfall.ts's note on the same choice.
export const BASELINE_DIR = path.join(__dirname, '..', '..', 'baseline', 'archidekt');
export const DECKS_DIR = path.join(BASELINE_DIR, 'decks');
export const CONFIG_PATH = path.join(BASELINE_DIR, 'config.json');
export const CATEGORY_MAP_PATH = path.join(BASELINE_DIR, 'category-map.json');
export const REPORT_PATH = path.join(BASELINE_DIR, 'REPORT.md');
