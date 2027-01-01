// Steps for features/publication/private-preview.feature (R-PUB-04). The store is fictional and
// lives inside the scenario's temporary copy of the repository: the sample site as its content
// folder, with one fictional draft post in drafts/. It adopted this code, so the owner's command,
// `pnpm preview:private`, started from the copy, hands over to the store's clean extract (ADR-0154),
// which builds that store in private mode and serves it; its base path is read from the file it keeps
// beside the content folder, as the owner would. Expected titles come from the draft's file and
// copy from the store's site.yml (§2.3).

import { type ChildProcess, spawn } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { parse } from 'yaml';
import { DOCUMENTS_ROOT, SITE_ENV_VARIABLE } from '../../../src/lib/content/collections.ts';
import { NETWORK_REFUSAL } from '../../../src/lib/content/network.ts';
import { BASE_FILE } from '../../../src/lib/preview/base.ts';
import { adoptCode } from './adopted-code.ts';
import { After, Given, Then, When } from './fixtures.ts';
import { copyDir, finishedBuild, frontmatter, runBuild, SAMPLE_SITE, state } from './site-build.ts';

/** The fictional store, relative to the copy: content/ and the base-path file beside it. */
const STORE = 'scenario-store';
const CONTENT = `${STORE}/content`;
const DRAFT_ID = 'scenario-unpublished-spring-tide';
const DRAFT_FILE = `posts/${DRAFT_ID}.md`;
const PUBLISHED_ID = 'sample-low-tide';
/** How long the preview may take to build and start listening. */
const START_TIMEOUT_MS = 120_000;

interface Preview {
  process: ChildProcess;
  output: string;
  port: number;
}

let preview: Preview | undefined;
/** The store's clean extract of the code it adopted. */
let home = '';

After(() => {
  if (preview?.process.pid) {
    try {
      process.kill(-preview.process.pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
  preview = undefined;
});

const storePath = (path = '') => join(copyDir(), STORE, path);
const draftTitle = () =>
  (
    parse(
      /^---\n([\s\S]*?)\n---/.exec(
        readFileSync(storePath(`content/drafts/${DRAFT_FILE}`), 'utf8'),
      )?.[1] ?? '',
    ) as { title: string }
  ).title;
const marker = () =>
  (
    parse(readFileSync(storePath('content/site.yml'), 'utf8')) as {
      private: { draftMarker: string };
    }
  ).private.draftMarker;
/** The base path the preview keeps beside the content folder, as the owner reads it. */
const basePath = () => readFileSync(storePath(BASE_FILE), 'utf8').trim();

function running(): Preview {
  if (!preview) throw new Error('The private preview was not started.');
  return preview;
}

Given('a fictional store holding the sample site and a draft post in drafts\\/', () => {
  cpSync(join(copyDir(), SAMPLE_SITE), storePath('content'), { recursive: true });
  const drafts = storePath('content/drafts/posts');
  mkdirSync(drafts, { recursive: true });
  writeFileSync(
    join(drafts, `${DRAFT_ID}.md`),
    frontmatter([
      'title: "Scenario draft: the spring tide a fictional keeper has not yet recorded"',
      'summary: "A fictional draft that only the private preview shows."',
      'date: 2026-04-02',
    ]),
  );
  state.contentRoot = CONTENT;
  ({ home } = adoptCode(storePath(), join(copyDir(), 'public-code')));
});

When('the owner starts the private preview of that store', async ({ $testInfo }) => {
  $testInfo.setTimeout(START_TIMEOUT_MS + 60_000);
  const child = spawn('pnpm', ['--silent', 'preview:private', storePath(), '--port', '0'], {
    cwd: copyDir(),
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const started: Preview = { process: child, output: '', port: 0 };
  preview = started;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`The preview did not start:\n${started.output}`)),
      START_TIMEOUT_MS,
    );
    const read = (chunk: Buffer) => {
      started.output += chunk.toString();
      const port = /http:\/\/127\.0\.0\.1:(\d+)/.exec(started.output)?.[1];
      if (port) {
        started.port = Number(port);
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout?.on('data', read);
    child.stderr?.on('data', read);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`The preview stopped with ${code}:\n${started.output}`));
    });
  });
  expect(existsSync(storePath(BASE_FILE))).toBe(true);
});

// --- The draft in a browser ---

const origin = () => `http://127.0.0.1:${running().port}`;
const draftAddress = `/posts/${DRAFT_ID}/`;
let lastBody = '';

When("I open the draft post's address under the base path", async ({ visitor }) => {
  await visitor.open(`${origin()}${basePath()}${draftAddress.slice(1)}`);
});

Then("it answers with status 200 and shows the draft's title", async ({ visitor }) => {
  expect(visitor.response.status()).toBe(200);
  const heading = visitor.page.getByRole('main').getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(draftTitle());
});

Then('the page shows the draft marker from the site copy', async ({ visitor }) => {
  await expect(visitor.page.getByText(marker(), { exact: true }).first()).toBeVisible();
});

Then(
  'everything the page loads, its styles and fonts included, answers from under the base path',
  ({ visitor }) => {
    const under = `${origin()}${basePath()}`;
    const requested = visitor.requested.map((r) => [r.url(), r.resourceType()] as const);
    expect(requested.filter(([, type]) => type === 'stylesheet').length).toBeGreaterThan(0);
    expect(requested.filter(([, type]) => type === 'font').length).toBeGreaterThan(0);
    expect(requested.map(([url]) => url).filter((url) => !url.startsWith(under))).toEqual([]);
    const answered = visitor.loaded.map((r) => `${r.status()} ${r.url()}`);
    expect(answered.length).toBe(requested.length);
    expect(answered.filter((line) => !line.startsWith('200 '))).toEqual([]);
  },
);

Then(
  'every link on the page to another page of the site leads under the base path to a page that answers',
  async ({ visitor }) => {
    const hrefs = await visitor.page
      .locator('a[href]')
      .evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));
    const own = hrefs.filter((href) => new URL(href).origin === origin());
    // The site's name, the navigation and the posts list at least.
    expect(own.length).toBeGreaterThan(1);
    const host = `127.0.0.1:${running().port}`;
    const wrong: string[] = [];
    for (const href of own) {
      const { pathname } = new URL(href);
      const status = pathname.startsWith(basePath()) ? (await ask(pathname, host)).status : 0;
      if (status !== 200) wrong.push(`${href}: ${status}`);
    }
    expect(wrong).toEqual([]);
  },
);

When("I open the draft post's address without the base path", async ({ visitor }) => {
  await visitor.open(`${origin()}${draftAddress}`);
  lastBody = await visitor.response.text();
});

Then('it answers with status 404 and an empty page', ({ visitor }) => {
  expect(visitor.response.status()).toBe(404);
  expect(lastBody).toBe('');
});

// --- Requests outside the base path, or for another host ---

interface Answer {
  status: number | undefined;
  body: string;
}

function ask(path: string, host: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port: running().port, path, headers: { host } },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** The base path with its first secret character changed: one character off. */
function oneOff(base: string): string {
  const swapped = base[1] === 'A' ? 'B' : 'A';
  return `/${swapped}${base.slice(2)}`;
}

const answers = new Map<string, Answer>();

When(
  'I ask for the home page, a published post, the draft and an address no page has, each without the base path, under a base path one character off, and under the base path for another host name',
  async () => {
    answers.clear();
    const base = basePath();
    const host = `127.0.0.1:${running().port}`;
    const pages = [
      '',
      `posts/${PUBLISHED_ID}/`,
      draftAddress.slice(1),
      'no-tide-was-ever-recorded-here/',
    ];
    // Under the right base path and host, each page but the last exists: the requests below
    // differ from those only in the path's prefix or the host.
    expect((await ask(`${base}posts/${PUBLISHED_ID}/`, host)).status).toBe(200);
    for (const page of pages) {
      answers.set(`/${page} for ${host}`, await ask(`/${page}`, host));
      answers.set(`one-off/${page} for ${host}`, await ask(`${oneOff(base)}${page}`, host));
      for (const other of [`localhost:${running().port}`, 'preview.example.com']) {
        answers.set(`base/${page} for ${other}`, await ask(`${base}${page}`, other));
      }
    }
  },
);

Then('every answer is the same: status 404 and an empty body', () => {
  expect(answers.size).toBe(16);
  expect([...answers].map(([what, a]) => `${what}: ${a.status} "${a.body}"`)).toEqual(
    [...answers.keys()].map((what) => `${what}: 404 ""`),
  );
});

Then('nothing the preview printed shows the base path', () => {
  const secret = basePath().slice(1, -1);
  expect(secret.length).toBeGreaterThan(0);
  expect(running().output).not.toContain(secret);
});

// --- The draft's document ---

let previewDocument: Buffer | undefined;

When('the draft is moved into the publishable tree and the site is built for production', () => {
  previewDocument = readFileSync(join(home, DOCUMENTS_ROOT, DRAFT_FILE));
  renameSync(storePath(`content/drafts/${DRAFT_FILE}`), storePath(`content/${DRAFT_FILE}`));
  runBuild(true);
  expect(finishedBuild().status, finishedBuild().output).toBe(0);
});

Then("the draft's document in the private preview equals the one the production build made", () => {
  const published = readFileSync(join(copyDir(), DOCUMENTS_ROOT, DRAFT_FILE));
  expect(previewDocument?.length).toBeGreaterThan(0);
  expect(published.equals(previewDocument as Buffer)).toBe(true);
});

// --- A private build that could reach the network ---

When('the site is built in private mode by a process allowed to use the network', () => {
  runBuild(false, { [SITE_ENV_VARIABLE]: 'private' });
});

Then('the error says a private build runs only with network access denied', () => {
  expect(finishedBuild().output).toContain(NETWORK_REFUSAL);
});

// --- Text a page doesn't show (features/publication/hidden-text-warnings.feature, ADR-0121) ---

const HIDDEN = 'scenario-hidden-words';
const HIDDEN_TEXT = [
  `[^scenario]: A footnote with ${HIDDEN}.`,
  `\`\`\`js ${HIDDEN}\nlet tide;\n\`\`\``,
  `[](https://example.com/${HIDDEN})`,
];

Given(
  "that draft ends with a footnote nothing refers to, words after a code block's language and a link with no text",
  () => {
    appendFileSync(storePath(`content/drafts/${DRAFT_FILE}`), `\n${HIDDEN_TEXT.join('\n\n')}\n`);
  },
);

const warnings = () =>
  running()
    .output.split('\n')
    .filter((line) => line.startsWith('Warning: '));

Then("the preview printed a warning for each, naming the draft's file and line", () => {
  const file = storePath(`content/drafts/${DRAFT_FILE}`);
  const lines = readFileSync(file, 'utf8').split('\n');
  const starts = HIDDEN_TEXT.map((text) => lines.indexOf(text.split('\n')[0] as string) + 1);
  const named = warnings().map((warning) => warning.split(': ')[1]);
  expect(named).toEqual(starts.map((line) => `${file}, line ${line}`));
});

Then('no warning repeats the hidden text', () => {
  expect(warnings().join('\n')).not.toContain(HIDDEN);
});
