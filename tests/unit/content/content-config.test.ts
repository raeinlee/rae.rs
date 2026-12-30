// src/content.config.ts hands the schemas and folders to Astro (R-CNT-01, ADR-0032, ADR-0109). Astro's
// `astro:content` module exists only inside a build, so this test stands in for it and for the
// glob loader, and checks what the config passes them.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CONTENT_ROOT_VARIABLE,
  documentFiles,
  documentsRoot,
  SITE_ENV_VARIABLE,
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

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('content config', () => {
  it('gives each collection its schema and its folders', async () => {
    const collections = await loadConfig();
    // The config's own copy of the schemas: loadConfig reloads every module.
    const { postSchema, workDocumentSchema, logSchema } = await import(
      '../../../src/lib/content/collections.ts'
    );
    expect(Object.keys(collections)).toEqual(['posts', 'work', 'log']);
    expect(collections.posts?.schema).toBe(postSchema);
    expect(collections.work?.schema).toBe(workDocumentSchema);
    expect(collections.log?.schema).toBe(logSchema);
    expect(collections.log?.loader.options.pattern).toEqual(documentFiles('log'));
  });

  it('reads the published documents in every mode, whatever CONTENT_ROOT says (ADR-0142)', async () => {
    for (const collections of [
      await loadConfig(),
      await loadConfig('/elsewhere/content', 'production'),
    ]) {
      expect(collections.posts?.loader.options.base.href).toBe(documentsRoot(process.cwd()).href);
      expect(collections.posts?.loader.options.pattern).toEqual(documentFiles('posts'));
    }
  });

  it('names entries after their files', async () => {
    const collections = await loadConfig();
    expect(collections.posts?.loader.options.generateId({ entry: 'posts/a-b.md' })).toBe('a-b');
  });
});
