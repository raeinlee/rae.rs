// Steps for features/verification/verify-document.feature and verify-site.feature (R-CRY-12,
// R-CRY-17, R-CNT-09, R-CRY-03), on the served site. Every sentence is site.yml's. Expected hashes are worked
// out here with node:crypto or read from what the site serves, not with the site's own code.

import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import type { OrdinaryHeader } from '../../../src/lib/chain/header.ts';
import { jcs } from '../../../src/lib/chain/jcs.ts';
import { blockHash, mine } from '../../../src/lib/chain/mine.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { After, Given, Then, type Visitor, When } from './fixtures.ts';

const { verify: copy, chain: chainCopy } = loadSite();
const PATH = 'posts/cjk-and-emoji.md';
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

interface Listed {
  blocks: { record: { header: OrdinaryHeader; sig: string } }[];
}
interface World {
  document: Buffer;
  /** What the site answers instead of its own files, by address; null when it can't answer. */
  altered: Map<string, Buffer | null>;
  kept: { height: number; hash: string };
}
const fresh = (): World => ({
  document: Buffer.of(),
  altered: new Map(),
  kept: { height: 0, hash: '' },
});

/** Each scenario starts with nothing downloaded, altered or kept. */
let world = fresh();
After(() => {
  world = fresh();
});

async function download(request: APIRequestContext, path: string): Promise<Buffer> {
  const response = await request.get(path);
  expect(response.status(), path).toBe(200);
  return response.body();
}

/** The bytes with their last letter changed, so exactly one byte differs. */
function oneByteChanged(bytes: Buffer): Buffer {
  const changed = Buffer.from(bytes);
  const at = changed.findLastIndex((byte) => byte >= 0x61 && byte <= 0x79);
  changed[at] = (changed[at] as number) + 1;
  return changed;
}

async function tip(request: APIRequestContext) {
  const list = JSON.parse(String(await download(request, '/chain.json'))) as Listed;
  const block = list.blocks.at(-1) as Listed['blocks'][number];
  const { header } = block.record;
  return { list, block, header, hash: sha256(Buffer.from(jcs(header))) };
}

/** Serves the chain with its newest block's root changed and mined again, signed by `signer`. */
async function alterTip(
  request: APIRequestContext,
  signer?: (hash: Uint8Array) => string,
): Promise<void> {
  const { list, block, header } = await tip(request);
  const { nonce: _, ...fields } = { ...header, root: 'ab'.repeat(32) };
  const mined = mine(fields) as OrdinaryHeader;
  block.record = { header: mined, sig: signer?.(blockHash(mined)) ?? block.record.sig };
  world.altered.set('/chain.json', Buffer.from(jcs(list)));
}

/** The verification page, on a site that answers as the scenario says. */
const openVerify = (visitor: Visitor): Promise<Page> =>
  visitor.open('/verify/', {
    prepare: async (context) => {
      for (const [path, body] of world.altered) {
        await context.route(`**${path}`, (route) =>
          body ? route.fulfill({ body }) : route.abort(),
        );
      }
    },
  });

const result = (visitor: Visitor) => visitor.page.getByRole('status');

/** The verdict and its reason are on the visitor's screen, wherever on the page the check began. */
async function expectVerdict(visitor: Visitor, verdict: string, reason?: string): Promise<void> {
  const shown = result(visitor);
  await expect(shown.getByText(verdict, { exact: true })).toBeInViewport({ ratio: 1 });
  if (reason) {
    await expect(shown.getByText(reason, { exact: true })).toBeInViewport({ ratio: 1 });
  }
  const others = [...Object.values(copy.accepted), copy.rejected, copy.unchecked];
  for (const other of others.filter((sentence) => sentence !== verdict)) {
    await expect(shown.getByText(other, { exact: true })).toHaveCount(0);
  }
}

Given("I downloaded a post's published document", async ({ request }) => {
  world.document = await download(request, `/${PATH}`);
});

Given('one byte of it changed', () => {
  world.document = oneByteChanged(world.document);
});

Given(
  'the site serves a newest block that was changed and mined again under its old signature',
  ({ request }) => alterTip(request),
);

Given('the site serves a newest block that someone else mined and signed', ({ request }) => {
  const { privateKey } = generateKeyPairSync('ed25519');
  const message = (hash: Uint8Array) => Buffer.concat([Buffer.from('vpw-block-v1\n'), hash]);
  return alterTip(request, (hash) => sign(null, message(hash), privateKey).toString('hex'));
});

Given("the site's chain can't be fetched", () => {
  world.altered.set('/chain.json', null);
});

When('I drop it on the verification page', async ({ visitor }) => {
  const page = await openVerify(visitor);
  const dataTransfer = await page.evaluateHandle(
    ([bytes, name]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(bytes)], name));
      return transfer;
    },
    [[...world.document], PATH.split('/').at(-1) as string] as const,
  );
  await page.dispatchEvent('main', 'drop', { dataTransfer });
});

When('I paste its text on the verification page', async ({ visitor }) => {
  const page = await openVerify(visitor);
  await page.getByLabel(copy.document.text).fill(world.document.toString('utf8'));
  await page.getByRole('button', { name: copy.document.check }).click();
});

Then('the page says the document is accepted', ({ visitor }) =>
  expectVerdict(visitor, copy.accepted.document),
);

Then(
  "it shows the document's hash, the newest block's hash and the root the proof leads to",
  async ({ visitor, request }) => {
    const { header, hash } = await tip(request);
    const shown = result(visitor);
    for (const name of ['document', 'chain', 'proof'] as const) {
      const step = shown.getByRole('listitem').filter({ hasText: copy.steps[name] });
      await expect(step.getByText(copy.passed, { exact: true })).toBeVisible();
      await expect(step.getByText(copy.input, { exact: true })).toBeVisible();
      const value = { document: sha256(world.document), chain: hash, proof: header.root }[name];
      await expect(step.getByText(value).first()).toBeVisible();
    }
  },
);

Then('every request the page sent went to the site itself', ({ visitor }) => {
  const { origin } = new URL(visitor.page.url());
  const sent = visitor.requested.map((request) => request.url());
  expect(sent).toContain(`${origin}/chain.json`);
  expect(sent.filter((url) => new URL(url).origin !== origin)).toEqual([]);
});

Then(
  'the page says it is rejected, because the newest block commits to other bytes',
  ({ visitor }) => expectVerdict(visitor, copy.rejected, copy.reasons.proof),
);

Then('no step after the one that failed is shown', async ({ visitor }) => {
  const steps = result(visitor).getByRole('listitem');
  await expect(steps.last().getByText(copy.failed, { exact: true })).toBeVisible();
  await expect(steps.getByText(copy.failed, { exact: true })).toHaveCount(1);
});

Then(
  "the page says it is rejected, because a block's signature is not the chain's",
  ({ visitor }) => expectVerdict(visitor, copy.rejected, copy.reasons.signature),
);

Then('the page says nothing was checked, because a file could not be read', ({ visitor }) =>
  expectVerdict(visitor, copy.unchecked, copy.reasons.load),
);

When('I open the verification page', async ({ visitor }) => {
  await visitor.open('/verify/');
});

Then(
  'the TEST-chain label is on screen without scrolling, above every control',
  async ({ visitor }) => {
    const main = visitor.page.getByRole('main');
    const label = main.getByText(chainCopy.testLabel, { exact: true });
    await expect(label).toBeInViewport({ ratio: 1 });
    const bottom = await label.evaluate((el) => el.getBoundingClientRect().bottom);
    const tops = await main
      .locator('input, textarea, button')
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
    expect(tops.length).toBeGreaterThan(0);
    expect(Math.min(...tops)).toBeGreaterThan(bottom);
  },
);

Then(
  'it shows the commands that check a document, its proof and the chain, with their instructions',
  async ({ visitor }) => {
    const main = visitor.page.getByRole('main');
    for (const sentence of Object.values(copy.commands)) {
      await expect(main.getByText(sentence, { exact: true })).toBeVisible();
    }
    for (const command of ['sha256sum', '.proof[]', 'openssl pkeyutl -verify']) {
      await expect(main.locator('pre').filter({ hasText: command }).first()).toBeVisible();
    }
  },
);

Then('it shows none of the controls that need JavaScript', async ({ visitor }) => {
  const controls = visitor.page.getByRole('main').locator('input, textarea, button');
  expect(await controls.count()).toBeGreaterThan(0);
  await expect(controls.filter({ visible: true })).toHaveCount(0);
});

// The whole website, and a kept block

Given("the site serves a post's published document with one byte changed", async ({ request }) => {
  world.altered.set(`/${PATH}`, oneByteChanged(await download(request, `/${PATH}`)));
});

When('I check the whole website on the verification page', async ({ visitor }) => {
  const page = await openVerify(visitor);
  await page.getByRole('button', { name: copy.website.check }).click();
});

Then('the page says the website is accepted', ({ visitor }) =>
  expectVerdict(visitor, copy.accepted.website),
);

Then('it shows every document the manifest lists, with its hash', async ({ visitor, request }) => {
  const { documents } = JSON.parse(String(await download(request, '/manifest.json'))) as {
    documents: { path: string; hash: string }[];
  };
  expect(documents.length).toBeGreaterThan(1);
  const step = result(visitor).getByRole('listitem').filter({ hasText: copy.steps.documents });
  const lines = await step.locator('dt, dd').allInnerTexts();
  for (const { path, hash } of documents) expect(lines[lines.indexOf(path) + 1], path).toBe(hash);
});

Then('the page says it is rejected, and names the document that changed', async ({ visitor }) => {
  await expectVerdict(visitor, copy.rejected, copy.reasons.document);
  await expect(result(visitor).getByText(PATH, { exact: true })).toBeVisible();
});

Given("I kept the newest block's height and hash", async ({ request }) => {
  const { header, hash } = await tip(request);
  world.kept = { height: header.height, hash };
});

Given('I kept a block that the chain does not hold', async ({ request }) => {
  const { header } = await tip(request);
  world.kept = { height: header.height, hash: '0000'.padEnd(64, 'c') };
});

When('I check it on the verification page', async ({ visitor }) => {
  const page = await openVerify(visitor);
  await page.getByLabel(copy.checkpoint.height).fill(String(world.kept.height));
  await page.getByLabel(copy.checkpoint.hash).fill(world.kept.hash);
  await page.getByRole('button', { name: copy.checkpoint.check }).click();
});

Then('the page says the kept block is accepted', ({ visitor }) =>
  expectVerdict(visitor, copy.accepted.checkpoint),
);

Then('the page says it is rejected, because the chain does not hold the block', ({ visitor }) =>
  expectVerdict(visitor, copy.rejected, copy.reasons.checkpoint),
);
