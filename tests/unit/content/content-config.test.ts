// src/content.config.ts hands the schemas and folders to Astro (R-CNT-01, ADR-0032). Astro's
// `astro:content` module exists only inside a build, so this test stands in for it and for the
// glob loader, and checks what the config passes them.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONTENT_ROOT_VARIABLE,
  SITE_ENV_VARIABLE,
  sources,
} from '../../../src/lib/content/collections.ts';

vi.mock('astro:content', () => ({ defineCollection: (config: unknown) => config }));
vi.mock('astro/loaders', () => ({ glob: (options: unknown) => ({ options }) }));

interface Loaded {
  loader: {
    options: {
      base: URL;
      pattern: string[];
      generateId: (options: { entry: string }) => string;
    };
  };
  schema: { safeParse: (value: unknown) => { success: boolean } };
}

async function loadConfig(root?: string, siteEnv?: string): Promise<Record<string, Loaded>> {
  vi.resetModules();
  vi.stubEnv(CONTENT_ROOT_VARIABLE, root);
  vi.stubEnv(SITE_ENV_VARIABLE, siteEnv);
  const config = await import('../../../src/content.config.ts');
  return config.collections as unknown as Record<string, Loaded>;
}

const post = (mock: boolean) => ({ title: 'T', summary: 'S', date: '2026-01-01', mock });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('content config', () => {
  it('gives each collection its schema and its folders', async () => {
    const collections = await loadConfig();
    // The config's own copy of the schemas: loadConfig reloads every module.
    const { postSchema, workSchema, logSchema } = await import(
      '../../../src/lib/content/collections.ts'
    );
    expect(Object.keys(collections)).toEqual(['posts', 'work', 'log']);
    expect(collections.posts?.schema).toBe(postSchema);
    expect(collections.work?.schema).toBe(workSchema);
    expect(collections.log?.schema).toBe(logSchema);
  });

  it('reads the mock folders in a preview of a repository with no real entries (R-CNT-10)', async () => {
    const collections = await loadConfig();
    expect(collections.log?.loader.options.pattern).toEqual(sources('log', 'mock'));
    expect(collections.posts?.schema.safeParse(post(true)).success).toBe(true);
  });

  it('reads only the real folders, and rejects mock entries, in production (R-CNT-10)', async () => {
    const collections = await loadConfig(undefined, 'production');
    expect(collections.posts?.loader.options.pattern).toEqual(sources('posts', 'real'));
    expect(collections.posts?.schema.safeParse(post(true)).success).toBe(false);
    expect(collections.posts?.schema.safeParse(post(false)).success).toBe(true);
  });

  it('reads src/content by default, and CONTENT_ROOT when set', async () => {
    const byDefault = await loadConfig();
    expect(byDefault.posts?.loader.options.base.pathname).toMatch(/\/src\/content\/$/);
    const moved = await loadConfig('/elsewhere/content');
    expect(moved.work?.loader.options.base.href).toBe('file:///elsewhere/content/');
  });

  it('names entries after their files', async () => {
    const collections = await loadConfig();
    expect(collections.posts?.loader.options.generateId({ entry: '_mock/posts/a-b.md' })).toBe(
      'a-b',
    );
  });
});
