// @ts-check
/**
 * Limitless's public tournament API, called politely — see docs/api-policy.md's
 * Limitless section before changing what this calls, how often, or when.
 *
 * Only a monthly refresh of Standard decklists is approved (repo owner,
 * 2026-12-29); the running app never calls Limitless. The API's RateLimit
 * headers allow 50 requests per 5 minutes, so:
 *
 *   - one request at a time, at least 7 seconds apart (about 43 per 5 minutes);
 *   - any failed request ends the run: no retry, and later calls are refused;
 *   - a run makes at most MAX_REQUESTS requests.
 *
 * Standings name every player, with their country. Neither leaves this file:
 * `getDecklists` returns the deck's archetype and cards, nothing else.
 */

export const DEFAULT_API_BASE = 'https://play.limitlesstcg.com/api';
export const DEFAULT_MIN_INTERVAL_MS = 7000;
const DEFAULT_TIMEOUT_MS = 30_000;
/** One listing and up to 20 events, with a little room. */
export const MAX_REQUESTS = 25;

export class LimitlessError extends Error {
  /** @param {string} message @param {number} [status] */
  constructor(message, status) {
    super(message);
    this.name = 'LimitlessError';
    this.status = status;
  }
}

/** @typedef {{ id: string, date: string, players: number }} Tournament */
/** @typedef {{ count: number, set: string, number: string, name: string }} ListedCard */
/** @typedef {{ archetype: { id: string, name: string }, pokemon: ListedCard[], trainer: ListedCard[], energy: ListedCard[] }} Decklist */

/** @param {unknown} cards @returns {ListedCard[]} */
function readCards(cards) {
  if (!Array.isArray(cards)) return [];
  return cards.map((c) => ({
    count: Number(c.count),
    set: String(c.set ?? ''),
    number: String(c.number ?? ''),
    name: String(c.name ?? ''),
  }));
}

/**
 * @param {object} options
 * @param {string} options.userAgent
 * @param {string} [options.baseUrl]
 * @param {number} [options.minIntervalMs]
 * @param {number} [options.timeoutMs]
 */
export function createLimitlessClient({
  userAgent,
  baseUrl = DEFAULT_API_BASE,
  minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  let lastRequestAt = 0;
  let requestCount = 0;
  let stopped = false;
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();

  /** @param {string} path @returns {Promise<unknown>} */
  async function request(path) {
    if (stopped) throw new LimitlessError(`Not asking for ${path}: an earlier request failed.`);
    if (requestCount >= MAX_REQUESTS) {
      throw new LimitlessError(
        `Not asking for ${path}: this run has made ${MAX_REQUESTS} requests.`,
      );
    }
    const wait = lastRequestAt + minIntervalMs - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    requestCount += 1;

    // Cleared only once the whole answer has been read.
    stopped = true;
    let res;
    let body;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) body = await res.json();
    } catch (err) {
      throw new LimitlessError(`GET ${path} failed: ${err}`);
    }
    if (!res.ok) {
      const retryAfter = res.headers.get('retry-after');
      throw new LimitlessError(
        `Limitless answered ${res.status} for ${path}` +
          (retryAfter ? ` (Retry-After: ${retryAfter})` : '') +
          '. Stopping without retrying.',
        res.status,
      );
    }
    if (!Array.isArray(body)) throw new LimitlessError(`GET ${path} didn't return a list.`);
    stopped = false;
    return body;
  }

  /** Runs requests strictly one after another, even if a caller doesn't wait. @param {string} path */
  function get(path) {
    const result = queue.then(() => request(path));
    queue = result.catch(() => undefined);
    return /** @type {Promise<any[]>} */ (result);
  }

  return {
    get requestCount() {
      return requestCount;
    },

    /** The newest Standard events, one page. @param {number} limit @returns {Promise<Tournament[]>} */
    async listStandardTournaments(limit) {
      const events = await get(`/tournaments?game=PTCG&format=STANDARD&limit=${limit}`);
      return events
        .filter((e) => e.game === 'PTCG' && e.format === 'STANDARD')
        .map((e) => ({ id: String(e.id), date: String(e.date), players: Number(e.players) }));
    },

    /**
     * Every shared decklist from one event. Players who didn't share theirs,
     * or whose deck Limitless couldn't name, are left out.
     * @param {string} tournamentId
     * @returns {Promise<Decklist[]>}
     */
    async getDecklists(tournamentId) {
      const standings = await get(`/tournaments/${encodeURIComponent(tournamentId)}/standings`);
      return standings
        .filter((entry) => entry.decklist && entry.deck?.id && entry.deck.name)
        .map(({ deck, decklist }) => ({
          archetype: { id: String(deck.id), name: String(deck.name) },
          pokemon: readCards(decklist.pokemon),
          trainer: readCards(decklist.trainer),
          energy: readCards(decklist.energy),
        }));
    },
  };
}
