/** @vitest-environment node */
/**
 * The Limitless client against a local stand-in server, never the real service.
 * Pins what docs/api-policy.md promises: an identified, spaced, one-at-a-time
 * run that stops at the first failure and drops every player detail. The
 * answers are made up, in the shape the API returned on 2026-12-30.
 */
import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createLimitlessClient,
  DEFAULT_MIN_INTERVAL_MS,
  MAX_REQUESTS,
} from './limitlessClient.mjs';

let seen = [];
let open = 0;
let mostOpen = 0;
let handler = () => {};

const server = http.createServer((req, res) => {
  open += 1;
  mostOpen = Math.max(mostOpen, open);
  res.on('close', () => (open -= 1));
  seen.push({ url: req.url, headers: req.headers, at: Date.now() });
  handler(req, res);
});
const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
};

let baseUrl = '';
const client = (minIntervalMs = 0, timeoutMs = 5000) =>
  createLimitlessClient({ userAgent: 'TestAgent/1.0 (test)', baseUrl, minIntervalMs, timeoutMs });

beforeAll(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;
});
afterAll(() => {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
});
beforeEach(() => {
  seen = [];
  mostOpen = 0;
});

const entry = {
  player: 'made-up-handle',
  name: 'Made Up Player',
  country: 'XX',
  placing: 1,
  record: { wins: 5, losses: 0, ties: 0 },
  drop: null,
  deck: { id: 'test-deck', name: 'Test Deck', icons: ['test'] },
  decklist: {
    pokemon: [{ count: 4, set: 'DLR', number: '1', name: 'Testmon' }],
    trainer: [{ count: 3, set: 'DLR', number: '94', name: 'Legendary Pyroduct' }],
    energy: [{ count: 8, set: 'MEE', number: '2', name: 'Fire Energy' }],
  },
};

describe('createLimitlessClient', () => {
  it('asks for Standard events only, and identifies itself', async () => {
    handler = (_req, res) =>
      json(res, 200, [
        {
          game: 'PTCG',
          name: 'A',
          format: 'STANDARD',
          id: 'a',
          date: '2026-12-20T18:00:00.000Z',
          players: 64,
          organizerId: 7,
        },
        {
          game: 'PTCG',
          name: 'B',
          format: 'GLC',
          id: 'b',
          date: '2026-12-20T18:00:00.000Z',
          players: 20,
          organizerId: 7,
        },
      ]);

    await expect(client().listStandardTournaments(100)).resolves.toEqual([
      { id: 'a', date: '2026-12-20T18:00:00.000Z', players: 64 },
    ]);
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('/api/tournaments?game=PTCG&format=STANDARD&limit=100');
    expect(seen[0].headers['user-agent']).toBe('TestAgent/1.0 (test)');
    expect(seen[0].headers.accept).toBe('application/json');
  });

  it('returns decks without any player detail', async () => {
    handler = (_req, res) =>
      json(res, 200, [entry, { ...entry, decklist: null }, { ...entry, deck: null }]);

    const decks = await client().getDecklists('event 1');

    expect(seen[0].url).toBe('/api/tournaments/event%201/standings');
    // Exactly these keys: a new field can't slip through.
    expect(decks).toEqual([
      { archetype: { id: 'test-deck', name: 'Test Deck' }, ...entry.decklist },
    ]);
    expect(JSON.stringify(decks)).not.toMatch(/made.up|XX|placing|wins/i);
  });

  it('keeps under the 50 requests per 5 minutes the API allows', () => {
    expect((5 * 60_000) / DEFAULT_MIN_INTERVAL_MS).toBeLessThan(50);
  });

  it('sends one request at a time, spaced, even when asked for several at once', async () => {
    handler = (_req, res) => setTimeout(() => json(res, 200, []), 30);
    const c = client(120);
    // The first request also opens the connection, so it isn't measured.
    await Promise.all(['w', 'x', 'y', 'z'].map((id) => c.getDecklists(id)));

    expect(mostOpen).toBe(1);
    expect(c.requestCount).toBe(4);
    // A few ms of slack for timers on a loaded CI runner.
    expect(seen[2].at - seen[1].at).toBeGreaterThanOrEqual(110);
    expect(seen[3].at - seen[2].at).toBeGreaterThanOrEqual(110);
  });

  it.each([429, 500, 503])('stops for good on a %i, without retrying', async (status) => {
    handler = (_req, res) => json(res, status, {}, { 'Retry-After': '60' });
    const c = client();

    await expect(c.getDecklists('a')).rejects.toMatchObject({ status });
    await expect(c.getDecklists('b')).rejects.toThrow(/earlier request failed/);
    expect(seen).toHaveLength(1);
  });

  it('stops on a timeout and on an answer that is not a list', async () => {
    handler = () => {}; // never answers
    const slow = client(0, 50);
    await expect(slow.getDecklists('a')).rejects.toThrow(/failed/);
    await expect(slow.getDecklists('b')).rejects.toThrow(/earlier request failed/);
    expect(seen).toHaveLength(1);

    handler = (_req, res) => json(res, 200, { error: 'no such event' });
    await expect(client().getDecklists('a')).rejects.toThrow(/didn't return a list/);
  });

  it(`never makes more than ${MAX_REQUESTS} requests`, async () => {
    handler = (_req, res) => json(res, 200, []);
    const c = client();
    for (let i = 0; i < MAX_REQUESTS; i += 1) await c.getDecklists(String(i));
    await expect(c.getDecklists('one more')).rejects.toThrow(/has made/);
    expect(seen).toHaveLength(MAX_REQUESTS);
  });
});
