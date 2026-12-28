// Steps for features/verification/chain.feature (R-CRY-03, R-CRY-05, R-CRY-10, R-CNT-02), on the
// served site. Expected hashes are worked out here with node:crypto from the records the site
// serves, and the drawings are read by asking the browser which cells are filled. Words come from
// site.yml (§2.3).

import { createHash } from 'node:crypto';
import { expect, type Locator } from '@playwright/test';
import { fingerprintSvg } from '../../../src/lib/chain/fingerprint.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { Given, Then, When } from './fixtures.ts';
import { servedRecords } from './published-documents.steps.ts';

const { chain: copy, key: keyCopy } = loadSite();
const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest();

interface Served {
  header: { height: number; time: number; code?: string; msg?: string; key?: string };
  hash: Buffer;
}

/** Each record the site serves with its block hash, newest first (§4.4.2). */
const newestFirst = (): Served[] =>
  servedRecords()
    .map((bytes) => {
      const text = bytes.toString();
      const header = text.slice('{"header":'.length, text.lastIndexOf(',"sig":'));
      return { header: JSON.parse(header), hash: sha256(header) };
    })
    .reverse();

const genesis = () => newestFirst().at(-1) as Served;
const fill = (text: string, height: number, hash = '') =>
  text.replaceAll('{height}', String(height)).replaceAll('{hash}', hash);
const bitsOf = (hash: Buffer) =>
  [...hash].map((byte) => byte.toString(2).padStart(8, '0')).join('');

/** Which of the 256 cells the drawing fills at their centre, row by row, as the browser sees it. */
const cells = (svg: Locator) =>
  svg.evaluate((el: SVGSVGElement) => {
    const path = el.querySelector('path') as SVGPathElement;
    return Array.from({ length: 256 }, (_, i) => {
      const centre = el.createSVGPoint();
      centre.x = (i % 16) + 0.5;
      centre.y = Math.floor(i / 16) + 0.5;
      return path.isPointInFill(centre) ? '1' : '0';
    }).join('');
  });

When('I open the chain page', async ({ visitor }) => {
  await visitor.open('/chain/');
});

Then(
  'it lists every block, newest first, each with its hash, time and code version',
  async ({ visitor }) => {
    const served = newestFirst();
    const items = visitor.page.getByRole('main').getByRole('listitem');
    await expect(items).toHaveCount(served.length);
    for (const [i, { header, hash }] of served.entries()) {
      const item = items.nth(i);
      await expect(item).toHaveAttribute('id', `block-${header.height}`);
      await expect(item.getByRole('heading')).toHaveText(fill(copy.block, header.height));
      await expect(item.getByText(hash.toString('hex'), { exact: true })).toBeVisible();
      const time = new Date(header.time * 1000).toISOString().replace('.000', '');
      await expect(item.getByRole('time')).toHaveText(time);
      if (header.code) await expect(item.getByText(header.code, { exact: true })).toBeVisible();
    }
  },
);

Then(
  "each block shows a 16 by 16 drawing of its hash's bits, labelled with its height and hash",
  async ({ visitor }) => {
    for (const { header, hash } of newestFirst()) {
      const label = fill(copy.fingerprint, header.height, hash.toString('hex').slice(0, 16));
      const drawing = visitor.page.getByRole('img', { name: label, exact: true });
      await expect(drawing).toBeVisible();
      expect(await cells(drawing), `block ${header.height}`).toBe(bitsOf(hash));
    }
  },
);

Then(
  "each fingerprint's first row is empty because the block was mined at 16 bits",
  async ({ visitor }) => {
    const drawings = await visitor.page.getByRole('main').getByRole('img').all();
    expect(drawings).toHaveLength(newestFirst().length);
    for (const drawing of drawings) {
      expect((await cells(drawing)).slice(0, 16)).toBe('0'.repeat(16));
    }
    await expect(visitor.page.getByText(copy.fingerprintNote, { exact: true })).toBeVisible();
  },
);

let blockHash: Buffer;
let drawn: string[] = [];

Given('a block hash', () => {
  blockHash = sha256('TEST block');
});

When('the fingerprint is rendered twice', () => {
  drawn = [0, 1].map(() => fingerprintSvg(Uint8Array.from(blockHash), 'TEST'));
});

Then('both SVGs are byte-identical', () => {
  expect(drawn[0]).toContain('<path d="M');
  expect(drawn[1]).toBe(drawn[0]);
});

Then(
  "its last block is genesis, shown as the chain's identity with its message and no code version",
  async ({ visitor }) => {
    const { header } = genesis();
    expect(header.height).toBe(0);
    const last = visitor.page.getByRole('main').getByRole('listitem').last();
    await expect(last.getByText(copy.genesis, { exact: true })).toBeVisible();
    await expect(last.getByText(header.msg as string, { exact: true })).toBeVisible();
    await expect(last.getByText(copy.codeLabel, { exact: true })).toHaveCount(0);
  },
);

When("I follow genesis's key", async ({ visitor }) => {
  await visitor.page.getByRole('link', { name: genesis().header.key as string }).click();
  await expect(visitor.page).toHaveURL(/\/key\/$/);
});

Then(
  'the key page shows the key genesis names, and the SHA-256 of its bytes',
  async ({ visitor }) => {
    const main = visitor.page.getByRole('main');
    const key = genesis().header.key as string;
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(keyCopy.heading);
    await expect(main.getByText(key, { exact: true })).toBeVisible();
    const fingerprint = sha256(Buffer.from(key, 'hex')).toString('hex');
    await expect(main.getByText(fingerprint, { exact: true })).toBeVisible();
  },
);

When('I open {string} on the TEST chain', async ({ visitor }, path: string) => {
  await visitor.open(path);
});

Then(
  'the TEST-chain label is on screen without scrolling, above every hash and key',
  async ({ visitor }) => {
    const main = visitor.page.getByRole('main');
    const label = main.getByText(copy.testLabel, { exact: true });
    await expect(label).toBeVisible();
    await expect(label).toBeInViewport({ ratio: 1 });
    const bottom = await label.evaluate((el) => el.getBoundingClientRect().bottom);
    const values = main.getByText(/^[0-9a-f]{40,}$/);
    expect(await values.count()).toBeGreaterThan(1);
    const tops = await values.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
    expect(Math.min(...tops)).toBeGreaterThan(bottom);
  },
);
