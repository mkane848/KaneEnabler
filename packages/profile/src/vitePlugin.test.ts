import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  supabaseChunkHrefs,
  supabasePreload,
  supabasePreloadScript,
  supabasePreloadTags,
} from './vitePlugin';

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

function runScript(script: string) {
  (new Function(script) as () => void)();
  return [...document.head.querySelectorAll('link[rel="modulepreload"]')].map((link) =>
    link.getAttribute('href'),
  );
}

describe('supabaseChunkHrefs', () => {
  it('lists the supabase chunk and its own imports under the base path', () => {
    expect(supabaseChunkHrefs('/recommender/', { bundle, chunk: entry })).toEqual([
      '/recommender/assets/supabase-c3.js',
      '/recommender/assets/tslib-d4.js',
    ]);
  });

  it('leaves out chunks the page loads anyway', () => {
    expect(supabaseChunkHrefs('/', { bundle, chunk: entry })).not.toContain('/assets/react-b2.js');
  });

  it('keeps every import when it is not told what the page loads', () => {
    expect(supabaseChunkHrefs('/', { bundle })).toContain('/assets/react-b2.js');
  });

  it('matches Windows module paths too', () => {
    const windows = { ...supabase, moduleIds: [SUPABASE_ID.split('/').join('\\')] };
    const withWindows = { ...bundle, [windows.fileName]: windows };
    expect(supabaseChunkHrefs('/', { bundle: withWindows, chunk: entry })[0]).toBe(
      '/assets/supabase-c3.js',
    );
  });

  it('finds nothing when supabase-js is not split out, or outside a build', () => {
    const inline = { ...supabase, isDynamicEntry: false };
    const withInline = { ...bundle, [inline.fileName]: inline };
    expect(supabaseChunkHrefs('/', { bundle: withInline, chunk: entry })).toEqual([]);
    expect(supabaseChunkHrefs('/', {})).toEqual([]);
  });
});

describe('supabasePreloadScript', () => {
  const hrefs = ['/assets/supabase-c3.js', '/assets/tslib-d4.js'];

  afterEach(() => {
    localStorage.clear();
    document.head.innerHTML = '';
  });

  it('preloads the chunk for a visitor with a saved session', () => {
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('sb-abcdefgh-auth-token', '{}');
    expect(runScript(supabasePreloadScript(hrefs))).toEqual(hrefs);
  });

  it('adds nothing for a signed-out visitor', () => {
    localStorage.setItem('theme', 'dark');
    expect(runScript(supabasePreloadScript(hrefs))).toEqual([]);
  });

  it('adds nothing, and throws nothing, when localStorage is off limits', () => {
    const spy = vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('blocked');
    });
    localStorage.setItem('sb-abcdefgh-auth-token', '{}');
    expect(runScript(supabasePreloadScript(hrefs))).toEqual([]);
    spy.mockRestore();
  });
});

describe('supabasePreload', () => {
  it('runs on builds only and puts one inline script in the head', () => {
    const plugin = supabasePreload();
    expect(plugin.apply).toBe('build');
    plugin.configResolved({ base: '/pokemon/' });
    const tags = plugin.transformIndexHtml.handler('<html></html>', { bundle, chunk: entry });
    expect(tags).toHaveLength(1);
    expect(tags[0]).toMatchObject({ tag: 'script', injectTo: 'head' });
    expect(tags[0]?.children).toContain('"/pokemon/assets/supabase-c3.js"');
  });

  it('adds no script when supabase-js is not split out', () => {
    expect(supabasePreloadTags('/', {})).toEqual([]);
  });
});
