/**
 * Archidekt's public JSON API, called politely — see docs/api-policy.md's
 * Archidekt section before changing what this calls, how often, or when.
 *
 * Only ever driven by the `import:archidekt` dev script and its
 * manual-dispatch workflow (confirmed with the repo owner 2026-11-30); the
 * running app never calls Archidekt. Archidekt publishes no rate limit for
 * this API, so the bounds here are our own:
 *
 *   - one request at a time, at least `minIntervalMs` apart;
 *   - a 429 or 503 stops the whole run, surfacing Retry-After — no retry;
 *   - pagination is capped, and every `next` link is re-rooted on the
 *     configured base so a surprising link can never send us elsewhere.
 */

export const DEFAULT_API_BASE = 'https://archidekt.com/api';
const DEFAULT_MIN_INTERVAL_MS = 1000;
const DEFAULT_TIMEOUT_MS = 15_000;
export const MAX_PAGES = 10;
export const MAX_DECKS = 300;
/** Archidekt's `deckFormat` enum value for Commander / EDH. */
export const COMMANDER_FORMAT = 3;

export class ArchidektError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ArchidektError';
  }
}

/** One row of the owner-filtered deck listing — only the fields we read. */
export interface ListedDeck {
  id: number;
  name: string;
  updatedAt: string;
  deckFormat: number;
  size?: number;
  private: boolean;
  unlisted?: boolean;
  owner?: { username?: string };
}

interface ListingPage {
  count?: number;
  next?: string | null;
  results?: ListedDeck[];
}

export interface ArchidektClientOptions {
  userAgent: string;
  baseUrl?: string;
  minIntervalMs?: number;
  timeoutMs?: number;
  /** Progress lines; defaults to silence so tests stay quiet. */
  log?: (line: string) => void;
}

export interface ArchidektClient {
  listDecks(username: string): Promise<ListedDeck[]>;
  getDeck(id: number): Promise<unknown>;
  /** How many HTTP requests this client has issued — the importer reports it. */
  readonly requestCount: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createArchidektClient(options: ArchidektClientOptions): ArchidektClient {
  const base = new URL((options.baseUrl ?? DEFAULT_API_BASE).replace(/\/+$/, '') + '/');
  const minInterval = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const log = options.log ?? (() => {});
  let lastRequestAt = 0;
  let requestCount = 0;

  async function getJson(url: URL): Promise<unknown> {
    const wait = lastRequestAt + minInterval - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
    requestCount++;

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': options.userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const reason =
        err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : String(err);
      throw new ArchidektError(`GET ${url.pathname} failed: ${reason}`, 504);
    }

    if (res.status === 429 || res.status === 503) {
      const header = Number(res.headers.get('retry-after'));
      const retryAfter = Number.isFinite(header) && header > 0 ? header : undefined;
      throw new ArchidektError(
        `Archidekt answered ${res.status} for ${url.pathname}` +
          (retryAfter ? ` (Retry-After ${retryAfter}s)` : '') +
          '. Stopping without retrying — run the import again later.',
        res.status,
        retryAfter,
      );
    }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 200);
      throw new ArchidektError(
        `Archidekt answered ${res.status} for ${url.pathname}: ${body}`,
        res.status,
      );
    }
    return res.json();
  }

  /**
   * Their `next` link is absolute and its scheme has not always matched the
   * page it came from, so we keep only its path and query and put them back
   * on our own base — and refuse it outright if it names another host.
   */
  function followNext(next: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(next, base);
    } catch {
      throw new ArchidektError(`Refusing malformed pagination link: ${next.slice(0, 100)}`, 502);
    }
    const allowed = new Set([base.hostname, `www.${base.hostname}`]);
    if (!allowed.has(parsed.hostname)) {
      throw new ArchidektError(`Refusing pagination link to another host: ${parsed.hostname}`, 502);
    }
    return new URL(parsed.pathname + parsed.search, base.origin);
  }

  return {
    get requestCount() {
      return requestCount;
    },

    async listDecks(username) {
      const first = new URL('decks/v3/', base);
      first.searchParams.set('ownerUsername', username);
      first.searchParams.set('deckFormat', String(COMMANDER_FORMAT));

      const decks: ListedDeck[] = [];
      let url: URL | null = first;
      for (let page = 1; url; page++) {
        if (page > MAX_PAGES) {
          throw new ArchidektError(
            `Deck listing ran past ${MAX_PAGES} pages — raise MAX_PAGES deliberately if that is real.`,
            502,
          );
        }
        const body = (await getJson(url)) as ListingPage;
        const results = Array.isArray(body.results) ? body.results : [];
        log(`  listing page ${page}: ${results.length} decks`);
        decks.push(...results);
        if (decks.length > MAX_DECKS) {
          throw new ArchidektError(
            `Deck listing exceeded ${MAX_DECKS} decks — raise MAX_DECKS deliberately if that is real.`,
            502,
          );
        }
        url = body.next ? followNext(body.next) : null;
      }
      return decks;
    },

    async getDeck(id) {
      return getJson(new URL(`decks/${encodeURIComponent(String(id))}/`, base));
    },
  };
}
