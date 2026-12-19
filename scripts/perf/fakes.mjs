// Stand-ins for the network, shared by the performance scenarios and the UI checks (tests/ui), so a
// test can show a signed-in page or recommender results without any request leaving the machine
// (hard rule 1). Each takes a Playwright BrowserContext and answers chosen requests from fixtures.

/* Runs in the page before the app, to start it from a saved state. */
export function seedStorage([key, value]) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* about:blank has no storage */
  }
}

/** The Supabase address build.mjs gives the perf build: a closed local port. */
export const SUPABASE_ORIGIN = 'http://127.0.0.1:9';

/**
 * Answers the perf build's Supabase address with a profile's rows (fixtures.mjs signedInProfile),
 * and the recommender's /api/cards with the cards they name. The session comes from localStorage,
 * as it does for a returning visitor, so no auth call is made. Only reads are answered; a write
 * gets 404. `cards` replaces the profile's resolved cards, and the /api/cards reply waits for
 * `beforeCards()` when given, so a test can look at the page while card details are loading.
 */
export async function fakeSupabase(context, profile, { cards = profile.cards, beforeCards } = {}) {
  await context.route(`${SUPABASE_ORIGIN}/**`, (route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      // A wildcard doesn't cover Authorization, so echo what the preflight asks for.
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const table = new URL(request.url()).pathname.replace('/rest/v1/', '');
    const rows = request.method() === 'GET' ? profile.tables[table] : undefined;
    return route.fulfill({
      status: rows ? 200 : 404,
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(rows ?? {}),
    });
  });
  const body = JSON.stringify({ cards });
  await context.route('**/api/cards?*', async (route) => {
    await beforeCards?.();
    return route.fulfill({ status: 200, contentType: 'application/json', body });
  });
}

/**
 * Answers the recommender's /api/recommend with `reply` (fixtures.mjs recommenderResponse), in
 * place of the server, which needs the Scryfall database. Everything else under /api still gets 503.
 */
export function serveRecommendations(context, reply) {
  const body = JSON.stringify(reply);
  return context.route('**/api/recommend', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body }),
  );
}
