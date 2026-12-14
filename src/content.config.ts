// Astro's content collections (R-CNT-01, ADR-0032). The schemas and folders live in
// src/lib/content/collections.ts, where they are tested; this file only hands them to Astro.
// Every collection reads the build's one content root, which the content step has filled for the
// build's mode before Astro runs (§4.6.1, ADR-0109). Dates reach the schema as the files write
// them, so a day the calendar lacks stops the build (R-CNT-01, ADR-0096).

import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import type { z } from 'astro/zod';
import {
  type Collection,
  entryId,
  keepWrittenDates,
  logSchema,
  postSchema,
  preparedRoot,
  sources,
  workSchema,
} from './lib/content/collections.ts';

const base = preparedRoot(process.cwd());

const collection = <T extends z.ZodType>(name: Collection, schema: T) =>
  defineCollection({
    loader: keepWrittenDates(
      glob({ base, pattern: sources(name), generateId: ({ entry }) => entryId(entry) }),
    ),
    schema,
  });

export const collections = {
  posts: collection('posts', postSchema),
  work: collection('work', workSchema),
  log: collection('log', logSchema),
};
