// Astro's content collections (R-CNT-01, ADR-0032). The schemas and folders live in
// src/lib/content/collections.ts, where they are tested; this file only hands them to Astro.
// Each collection reads the owner's folder or the mock one, and a production build rejects any
// entry marked mock (R-CNT-10, ADR-0033). Dates reach the schema as the files write them, so a
// day the calendar lacks stops the build (R-CNT-01, ADR-0096).

import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import {
  type Collection,
  collectionSource,
  contentRoot,
  entryId,
  forbidMock,
  isProduction,
  keepWrittenDates,
  logSchema,
  postSchema,
  sources,
  workSchema,
} from './lib/content/collections.ts';

const env = process.env;
const cwd = process.cwd();
const base = contentRoot(env, cwd);
const production = isProduction(env);

const collection = <T extends Parameters<typeof forbidMock>[0]>(name: Collection, schema: T) =>
  defineCollection({
    loader: keepWrittenDates(
      glob({
        base,
        pattern: sources(name, collectionSource(name, env, cwd)),
        generateId: ({ entry }) => entryId(entry),
      }),
    ),
    schema: production ? forbidMock(schema) : schema,
  });

export const collections = {
  posts: collection('posts', postSchema),
  work: collection('work', workSchema),
  log: collection('log', logSchema),
};
