// Astro's content collections (R-CNT-01, ADR-0032). The schemas and folders live in
// src/lib/content/collections.ts, where they are tested; this file only hands them to Astro.
// Every collection reads the published documents, which the content step has projected from the
// build's one content root before Astro runs (§4.3, ADR-0142), so a page shows the text its hash
// covers (R-CRY-01). Dates reach the schema as the files write them, so a day the calendar lacks
// stops the build (R-CNT-01, ADR-0096).

import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import type { z } from 'astro/zod';
import {
  type Collection,
  documentFiles,
  documentsRoot,
  entryId,
  keepWrittenDates,
  logSchema,
  postSchema,
  workDocumentSchema,
} from './lib/content/collections.ts';

const base = documentsRoot(process.cwd());

const collection = <T extends z.ZodType>(name: Collection, schema: T) =>
  defineCollection({
    loader: keepWrittenDates(
      glob({ base, pattern: documentFiles(name), generateId: ({ entry }) => entryId(entry) }),
    ),
    schema,
  });

export const collections = {
  posts: collection('posts', postSchema),
  work: collection('work', workDocumentSchema),
  log: collection('log', logSchema),
};
