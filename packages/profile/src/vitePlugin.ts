/**
 * A Vite build plugin for every app that uses this package: it adds a small inline script to
 * the built index.html that preloads the supabase-js chunk, but only for a visitor with a
 * saved Supabase session in localStorage.
 *
 * client.ts loads supabase-js with a dynamic import so its ~55 kB stays off the first-paint
 * path. That import only starts once the main bundle has downloaded and run, so on a slow
 * phone a signed-in visitor waited ~460 ms longer for their account and saved cards than
 * before the split. Preloading the chunk for everyone fixed that but gave the whole first-paint
 * gain back, because the two downloads share the connection. A signed-out visitor has nothing
 * for the chunk to do before they choose to sign in, so only a signed-in one gets the preload:
 * signed out, the page paints sooner; signed in, it loads as it did before the split.
 *
 * Typed structurally rather than against vite's own types, so this package needn't depend on
 * vite; each app's vite.config.ts passes the result to `plugins`.
 */

interface BundleChunk {
  type: 'chunk';
  fileName: string;
  isDynamicEntry: boolean;
  moduleIds: readonly string[];
  imports: readonly string[];
}

interface BundleAsset {
  type: 'asset';
  fileName: string;
}

interface HtmlContext {
  bundle?: Record<string, BundleChunk | BundleAsset>;
  chunk?: BundleChunk;
}

interface HtmlTag {
  tag: 'script';
  children: string;
  injectTo: 'head';
}

const SUPABASE = '/@supabase/supabase-js/';

/** The chunk's file plus every chunk it statically imports, in import order. */
function withImports(
  fileName: string,
  chunks: Map<string, BundleChunk>,
  into: Set<string>,
): Set<string> {
  if (into.has(fileName)) return into;
  into.add(fileName);
  for (const name of chunks.get(fileName)?.imports ?? []) withImports(name, chunks, into);
  return into;
}

/**
 * Plain ES5, as it runs inline before any bundle: when localStorage holds a Supabase session
 * (supabase-js's default key, `sb-<project>-auth-token`), add a modulepreload link per file.
 */
export function supabasePreloadScript(hrefs: readonly string[]): string {
  return (
    '(function(){try{for(var i=0;i<localStorage.length;i++){' +
    "if(/^sb-.+-auth-token$/.test(localStorage.key(i)||'')){" +
    JSON.stringify(hrefs) +
    ".forEach(function(h){var l=document.createElement('link');" +
    "l.rel='modulepreload';l.href=h;document.head.appendChild(l)});return}}}catch(e){}})()"
  );
}

/** The supabase-js chunk and its imports, minus what the page already loads, under `base`. */
export function supabaseChunkHrefs(base: string, context: HtmlContext): string[] {
  const chunks = new Map<string, BundleChunk>();
  for (const output of Object.values(context.bundle ?? {})) {
    if (output.type === 'chunk') chunks.set(output.fileName, output);
  }
  const supabase = [...chunks.values()].find(
    (chunk) =>
      chunk.isDynamicEntry &&
      chunk.moduleIds.some((id) => id.replace(/\\/g, '/').includes(SUPABASE)),
  );
  if (!supabase) return [];

  const loaded = context.chunk
    ? withImports(context.chunk.fileName, chunks, new Set())
    : new Set<string>();
  return [...withImports(supabase.fileName, chunks, new Set())]
    .filter((fileName) => !loaded.has(fileName))
    .map((fileName) => `${base}${fileName}`);
}

/** The inline preload script, or nothing when supabase-js isn't split out. */
export function supabasePreloadTags(base: string, context: HtmlContext): HtmlTag[] {
  const hrefs = supabaseChunkHrefs(base, context);
  if (hrefs.length === 0) return [];
  return [{ tag: 'script', children: supabasePreloadScript(hrefs), injectTo: 'head' }];
}

export function supabasePreload() {
  let base = '/';
  return {
    name: 'mtg-supabase-preload',
    apply: 'build' as const,
    configResolved(config: { base: string }) {
      base = config.base;
    },
    transformIndexHtml: {
      order: 'post' as const,
      handler: (_html: string, context: HtmlContext) => supabasePreloadTags(base, context),
    },
  };
}
