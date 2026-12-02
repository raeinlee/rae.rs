// Astro's content collections (R-CNT-01, ADR-0032). The schemas and folders live in
// src/lib/content/collections.ts, where they are tested; this file only hands them to Astro.

import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import {
  type Collection,
  contentRoot,
  entryId,
  logSchema,
  postSchema,
  sources,
  workSchema,
} from './lib/content/collections.ts';

const base = contentRoot(process.env, process.cwd());
const loader = (collection: Collection) =>
  glob({ base, pattern: sources(collection), generateId: ({ entry }) => entryId(entry) });

export const collections = {
  posts: defineCollection({ loader: loader('posts'), schema: postSchema }),
  work: defineCollection({ loader: loader('work'), schema: workSchema }),
  log: defineCollection({ loader: loader('log'), schema: logSchema }),
};
