/**
 * A Vite build plugin for every app that uses this package: it adds a low-priority
 * `<link rel="modulepreload">` for the supabase-js chunk to the built index.html.
 *
 * client.ts loads supabase-js with a dynamic import so its ~55 kB stays off the first-paint
 * path. On its own, that import only starts once the main bundle has downloaded and run, so
 * on a slow phone a signed-in visitor waited ~460 ms longer for their account and saved
 * cards than before the split (docs/performance.md). With the hint, the browser fetches the
 * chunk while the page is still loading, behind the main bundle (fetchpriority="low"), and
 * the dynamic import finds it ready.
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
  tag: 'link';
  attrs: Record<string, string>;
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

/** The modulepreload links for the supabase-js chunk, minus what the page already loads. */
export function supabasePreloadTags(base: string, context: HtmlContext): HtmlTag[] {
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
    .map(
      (fileName): HtmlTag => ({
        tag: 'link',
        attrs: { rel: 'modulepreload', href: `${base}${fileName}`, fetchpriority: 'low' },
        injectTo: 'head',
      }),
    );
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
