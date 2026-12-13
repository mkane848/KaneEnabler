/**
 * The Archidekt client against a local stand-in server — never the real
 * service. Pins the etiquette docs/api-policy.md promises: identifying
 * headers on every request, spacing, stop-on-429 without retrying, and
 * pagination that cannot wander off-host or run unbounded.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ArchidektError, MAX_PAGES, createArchidektClient } from './client';

interface Seen {
  url: string;
  userAgent?: string;
  accept?: string;
  at: number;
}

let seen: Seen[] = [];
let handler: (req: http.IncomingMessage, res: http.ServerResponse) => void = () => {};

const server = http.createServer((req, res) => {
  seen.push({
    url: req.url ?? '',
    userAgent: req.headers['user-agent'],
    accept: req.headers.accept,
    at: Date.now(),
  });
  handler(req, res);
});

function json(res: http.ServerResponse, status: number, body: unknown, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

let base = '';
const client = (minIntervalMs = 0) =>
  createArchidektClient({ userAgent: 'TestAgent/1.0 (test)', baseUrl: base, minIntervalMs });

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  seen = [];
});

describe('createArchidektClient', () => {
  it('lists by owner and Commander format, follows next, and identifies itself every time', async () => {
    handler = (req, res) => {
      const page = new URL(req.url ?? '', 'http://x').searchParams.get('page');
      if (page === '2') return json(res, 200, { count: 2, next: null, results: [{ id: 2 }] });
      // An absolute link whose scheme and port differ from the page it came
      // from — re-rooted onto our base rather than followed literally.
      return json(res, 200, {
        count: 2,
        next: `https://127.0.0.1/api/decks/v3/?ownerUsername=KeMiX&deckFormat=3&page=2`,
        results: [{ id: 1 }],
      });
    };
    const decks = await client().listDecks('KeMiX');

    expect(decks.map((d) => d.id)).toEqual([1, 2]);
    expect(seen).toHaveLength(2);
    expect(seen[0]?.url).toBe('/api/decks/v3/?ownerUsername=KeMiX&deckFormat=3');
    expect(seen[1]?.url).toContain('page=2');
    for (const r of seen) {
      expect(r.userAgent).toBe('TestAgent/1.0 (test)');
      expect(r.accept).toBe('application/json');
    }
  });

  it('spaces requests at least minIntervalMs apart', async () => {
    handler = (_req, res) => json(res, 200, { id: 1 });
    const c = client(120);
    // The spacing is timed from when the client sends, but measured here on
    // arrival. The first fetch() also pays for undici's lazy load and a new
    // connection, so it arrives late and shrinks the first gap (down to ~100ms
    // on a loaded CI runner). Warm up first and measure only the requests
    // that share the warm connection.
    await c.getDeck(0);
    await c.getDeck(1);
    await c.getDeck(2);
    await c.getDeck(3);
    expect(seen).toHaveLength(4);
    // A few ms of slack for timer granularity on a loaded CI runner.
    expect(seen[2]!.at - seen[1]!.at).toBeGreaterThanOrEqual(110); // four requests seen above
    expect(seen[3]!.at - seen[2]!.at).toBeGreaterThanOrEqual(110);
    expect(c.requestCount).toBe(4);
  });

  it('stops on 429 with Retry-After and does not retry', async () => {
    handler = (_req, res) => json(res, 429, { detail: 'slow down' }, { 'Retry-After': '30' });
    const c = client();
    const err = await c.getDeck(1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ArchidektError);
    expect((err as ArchidektError).status).toBe(429);
    expect((err as ArchidektError).retryAfterSeconds).toBe(30);
    expect(seen).toHaveLength(1);
  });

  it('treats 503 the same way', async () => {
    handler = (_req, res) => json(res, 503, {});
    await expect(client().getDeck(1)).rejects.toMatchObject({ status: 503 });
    expect(seen).toHaveLength(1);
  });

  it('refuses a pagination link to another host', async () => {
    handler = (_req, res) =>
      json(res, 200, { next: 'https://evil.example/api/decks/v3/?page=2', results: [] });
    await expect(client().listDecks('KeMiX')).rejects.toThrow(/another host/);
    expect(seen).toHaveLength(1);
  });

  it(`gives up after ${MAX_PAGES} pages rather than paging forever`, async () => {
    handler = (_req, res) =>
      json(res, 200, { next: `${base}/decks/v3/?page=${seen.length + 1}`, results: [{ id: 1 }] });
    await expect(client().listDecks('KeMiX')).rejects.toThrow(/MAX_PAGES/);
    expect(seen).toHaveLength(MAX_PAGES);
  });
});
