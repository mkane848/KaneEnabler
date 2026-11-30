/**
 * The whole app through its real router, with fetch serving the committed
 * snapshot from disk — the same data path as production.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { act, configure, render } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { router } from '../router';

const DATA = path.resolve(__dirname, '../../public/data');

/** Every URL the app fetched during the current test. */
export const requested: string[] = [];

function serveSnapshot(input: RequestInfo | URL) {
  const url = String(input);
  requested.push(url);
  const rel = url.replace(/^.*\/data\//, '');
  try {
    return Promise.resolve(
      new Response(readFileSync(path.join(DATA, rel), 'utf8'), { status: 200 }),
    );
  } catch {
    return Promise.resolve(new Response('not found', { status: 404 }));
  }
}

/** Call once at the top of a test file: serves the snapshot through fetch. */
export function serveSnapshotEachTest() {
  beforeEach(() => {
    requested.length = 0;
    vi.stubGlobal('fetch', vi.fn(serveSnapshot));
  });
  afterEach(() => vi.unstubAllGlobals());
}

export async function renderAt(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  // The router is a module singleton: navigating it once it's mounted is what
  // makes a later test start on a different route.
  await act(() => router.navigate({ href: url }));
  return view;
}

// These run the real engine over the real snapshot: about a second locally,
// but the first test also pays for parsing the series files, and in CI it
// shares a 2-core runner with every other package's suite (it hit 5.7s once
// against Vitest's 5s default).
export const APP_TEST = { timeout: 20_000 };

// The same wait applies inside a test: findBy*/waitFor give up after Testing
// Library's 1s default, and on that runner the snapshot alone once took longer
// to load (the Find decks button still disabled at 1.9s). Only files that
// render the whole app import this module, so the component tests keep 1s.
configure({ asyncUtilTimeout: 10_000 });
