import { describe, expect, it } from 'vitest';
import { supabasePreload, supabasePreloadTags } from './vitePlugin';

const SUPABASE_ID =
  '/repo/node_modules/.pnpm/@supabase+supabase-js@2.120.0/node_modules/@supabase/supabase-js/dist/index.mjs';

interface ChunkOptions {
  isDynamicEntry?: boolean;
  moduleIds?: string[];
  imports?: string[];
}

function chunk(fileName: string, extra: ChunkOptions = {}) {
  return {
    type: 'chunk' as const,
    fileName,
    isDynamicEntry: extra.isDynamicEntry ?? false,
    moduleIds: extra.moduleIds ?? [],
    imports: extra.imports ?? [],
  };
}

const entry = chunk('assets/index-a1.js', { imports: ['assets/react-b2.js'] });
const react = chunk('assets/react-b2.js');
const supabase = chunk('assets/supabase-c3.js', {
  isDynamicEntry: true,
  moduleIds: [SUPABASE_ID],
  imports: ['assets/react-b2.js', 'assets/tslib-d4.js'],
});
const tslib = chunk('assets/tslib-d4.js');
const bundle = {
  [entry.fileName]: entry,
  [react.fileName]: react,
  [supabase.fileName]: supabase,
  [tslib.fileName]: tslib,
  'assets/index.css': { type: 'asset' as const, fileName: 'assets/index.css' },
};

describe('supabasePreloadTags', () => {
  it('preloads the supabase chunk and its imports at low priority, under the base path', () => {
    expect(supabasePreloadTags('/recommender/', { bundle, chunk: entry })).toEqual([
      {
        tag: 'link',
        attrs: {
          rel: 'modulepreload',
          href: '/recommender/assets/supabase-c3.js',
          fetchpriority: 'low',
        },
        injectTo: 'head',
      },
      {
        tag: 'link',
        attrs: {
          rel: 'modulepreload',
          href: '/recommender/assets/tslib-d4.js',
          fetchpriority: 'low',
        },
        injectTo: 'head',
      },
    ]);
  });

  it('leaves out chunks the page loads anyway', () => {
    const hrefs = supabasePreloadTags('/', { bundle, chunk: entry }).map((tag) => tag.attrs.href);
    expect(hrefs).not.toContain('/assets/react-b2.js');
  });

  it('matches Windows module paths too', () => {
    const windows = { ...supabase, moduleIds: [SUPABASE_ID.split('/').join('\\')] };
    const withWindows = { ...bundle, [windows.fileName]: windows };
    const tags = supabasePreloadTags('/', { bundle: withWindows, chunk: entry });
    expect(tags[0]?.attrs.href).toBe('/assets/supabase-c3.js');
  });

  it('adds nothing when supabase-js is not split out, or outside a build', () => {
    const inline = { ...supabase, isDynamicEntry: false };
    const withInline = { ...bundle, [inline.fileName]: inline };
    expect(supabasePreloadTags('/', { bundle: withInline, chunk: entry })).toEqual([]);
    expect(supabasePreloadTags('/', {})).toEqual([]);
  });
});

describe('supabasePreload', () => {
  it('runs on builds only and uses the resolved base path', () => {
    const plugin = supabasePreload();
    expect(plugin.apply).toBe('build');
    plugin.configResolved({ base: '/pokemon/' });
    const tags = plugin.transformIndexHtml.handler('<html></html>', { bundle, chunk: entry });
    expect(tags[0]?.attrs.href).toBe('/pokemon/assets/supabase-c3.js');
  });
});
