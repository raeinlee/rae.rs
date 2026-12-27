// /verify/'s wiring (R-CRY-12): what each control starts, what is fetched and how, and that only
// the last check a visitor started is shown.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mirrorFiles } from '../../../src/lib/chain/mirrors.ts';
import { loadSite } from '../../../src/lib/content/site.ts';
import { manifestBytes } from '../../../src/lib/snapshot/manifest.ts';
import { startVerify } from '../../../src/lib/verify/island.ts';
import {
  DOCUMENTS,
  GENESIS,
  hashOf,
  MANIFEST,
  ONE,
  OTHER_ONE,
  seal,
  TWO,
} from '../chain/test-chain.ts';
import { FakeDocument, FakeElement } from '../islands/fake-page.ts';

const { verify: copy } = loadSite();
const files = new Map<string, Uint8Array>([
  ...mirrorFiles([GENESIS, ONE, TWO].map(seal), 250),
  ['manifest.json', manifestBytes(MANIFEST)],
  ...DOCUMENTS.map(({ path, bytes }) => [path, bytes] as const),
]);

const NAMES = ['file', 'text', 'paste', 'website', 'height', 'hash', 'checkpoint'] as const;
type Control = FakeElement & { value: string; files: File[] };
let controls: Record<(typeof NAMES)[number], Control>;
let result: FakeElement & { scrollIntoView: () => void };
/** What the result held each time it was brought into view. */
let brought: string[];
let page: EventTarget;
let asked: { address: string; options: RequestInit | undefined }[];
/** Answers one address in its own way, when a test sets it. */
let answer: (address: string) => Promise<Response> | undefined;

beforeEach(() => {
  const control = () => Object.assign(new FakeElement(), { value: '', files: [] as File[] });
  controls = Object.fromEntries(NAMES.map((name) => [name, control()])) as typeof controls;
  brought = [];
  result = Object.assign(new FakeElement(), {
    scrollIntoView: () => void brought.push(verdict() ?? ''),
  });
  const tool = Object.assign(new FakeElement(), { dataset: { copy: JSON.stringify(copy) } });
  tool.parts = {
    '[role="status"]': result,
    ...Object.fromEntries(NAMES.map((name) => [`[name="${name}"]`, controls[name]])),
  };
  asked = [];
  answer = () => undefined;
  page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', new FakeDocument());
  vi.stubGlobal('location', { href: 'https://site.example/base/verify/' });
  vi.stubGlobal('fetch', (url: URL, options?: RequestInit) => {
    asked.push({ address: url.href, options });
    const bytes = files.get(url.href.replace('https://site.example/base/', ''));
    const served = bytes ? new Response(Uint8Array.from(bytes)) : new Response('', { status: 404 });
    return answer(url.href) ?? Promise.resolve(served);
  });
  startVerify(tool as unknown as HTMLElement);
});
afterEach(() => vi.unstubAllGlobals());

const verdict = () => (result.children[0] as FakeElement | undefined)?.textContent;
const settled = (text: string) => vi.waitFor(() => expect(verdict()).toBe(text));
const B = new File(['TEST b'], 'b.md');
const click = (name: (typeof NAMES)[number]) => controls[name].dispatchEvent(new Event('click'));

function drop(...dropped: File[]) {
  const over = new Event('dragover', { cancelable: true });
  page.dispatchEvent(over);
  const event = Object.assign(new Event('drop', { cancelable: true }), {
    dataTransfer: { files: dropped },
  });
  page.dispatchEvent(event);
  return [over, event].map((e) => e.defaultPrevented);
}

it('checks nothing and fetches nothing until asked', () => {
  expect(asked).toEqual([]);
  expect(result.children).toEqual([]);
});

it('checks a file dropped anywhere on the page, and keeps the browser from opening it', async () => {
  expect(drop(B)).toEqual([true, true]);
  expect(verdict()).toBe(copy.working);
  await settled(copy.accepted.document);
  expect(result.textContent).toContain(copy.keep);
  expect(brought).toEqual([copy.working, copy.accepted.document]);
});

it('does nothing when what was dropped is not a file', () => {
  expect(drop()).toEqual([true, true]);
  expect(result.children).toEqual([]);
});

it('checks a chosen file, and the same one again', async () => {
  controls.file.files = [B];
  controls.file.value = 'C:\\fakepath\\b.md';
  controls.file.dispatchEvent(new Event('change'));
  expect(controls.file.value).toBe('');
  await settled(copy.accepted.document);
});

it('checks the pasted text exactly as it is', async () => {
  controls.text.value = 'TEST b';
  click('paste');
  await settled(copy.accepted.document);
  controls.text.value = 'TEST b\n';
  click('paste');
  await settled(copy.rejected);
});

it("checks the website, with fresh requests to the site's own address only", async () => {
  click('website');
  await settled(copy.accepted.website);
  expect(asked.map(({ address }) => address)).toEqual(
    ['chain.json', 'manifest.json', ...DOCUMENTS.map(({ path }) => path)].map(
      (path) => `https://site.example/base/${path}`,
    ),
  );
  for (const { options } of asked) {
    expect(options).toEqual({ mode: 'same-origin', redirect: 'error', cache: 'no-store' });
  }
});

it('checks a kept checkpoint', async () => {
  controls.height.value = '1';
  controls.hash.value = hashOf(ONE);
  click('checkpoint');
  await settled(copy.accepted.checkpoint);
  controls.hash.value = hashOf(OTHER_ONE);
  click('checkpoint');
  await settled(copy.rejected);
});

it('says when the checkpoint is not one, and asks the site nothing', async () => {
  controls.height.value = 'one';
  click('checkpoint');
  await settled(copy.unchecked);
  expect(result.textContent).toContain(copy.reasons.input);
  expect(asked).toEqual([]);
});

it('gives no verdict when the site answers with an error', async () => {
  answer = () => Promise.resolve(new Response('', { status: 503 }));
  click('website');
  await settled(copy.unchecked);
  expect(result.textContent).toContain(copy.reasons.load);
});

it('gives no verdict when a file cannot be read', async () => {
  const broken = Object.assign(new File([], 'b.md'), {
    arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')),
  });
  drop(broken);
  await settled(copy.unchecked);
});

it('shows only the last check started, however late an earlier one ends', async () => {
  let release: (response: Response) => void = () => {};
  answer = () => {
    answer = () => undefined;
    return new Promise((done) => {
      release = done;
    });
  };
  click('website');
  drop(B);
  await settled(copy.accepted.document);
  release(new Response('', { status: 404 }));
  await new Promise((done) => setTimeout(done, 20));
  expect(verdict()).toBe(copy.accepted.document);
});
