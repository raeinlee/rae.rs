// Linked images in the Markdown pipeline (whitepaper §4.8, R-NFR-01, R-NFR-06, ADR-0105): a build
// stops on an image whose address isn't allowed, naming the file and line; every other image is
// requested lazily, without a referrer, inside a box whose shape the layout sets.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { markdownConfigDefaults, unified } from '@astrojs/markdown-remark';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOCUMENTS_ROOT } from '../../../src/lib/content/collections.ts';
import { PLACEHOLDER_PATH } from '../../../src/lib/images/hosts.ts';
import {
  IMAGE_BOX,
  type ImagePolicy,
  rehypeLinkedImages,
} from '../../../src/lib/markdown/images.ts';
import { markdown } from '../../../src/lib/markdown/pipeline.ts';

const PREVIEW: ImagePolicy = { hosts: ['images.example.com'], production: false };
const PRODUCTION: ImagePolicy = { ...PREVIEW, production: true };

const renderWith = async (policy: ImagePolicy, source: string, fileURL?: URL) => {
  const read = vi.fn(() => policy);
  const processor = unified({ rehypePlugins: [[rehypeLinkedImages, read]] });
  const renderer = await processor.createRenderer({ ...markdownConfigDefaults });
  const html = (await renderer.render(source, fileURL ? { fileURL } : {})).code;
  return { html, read };
};

const render = async (policy: ImagePolicy, source: string, fileURL?: URL) =>
  (await renderWith(policy, source, fileURL)).html;

const BOXED = (src: string, alt: string) =>
  `<span class="${IMAGE_BOX}"><img src="${src}" alt="${alt}" loading="lazy" referrerpolicy="no-referrer"></span>`;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('allowed images', () => {
  it('sit in a box the layout sizes, load lazily and send no referrer', async () => {
    const html = await render(PREVIEW, '![A mock harbour](https://images.example.com/h.jpg)');
    expect(html).toBe(`<p>${BOXED('https://images.example.com/h.jpg', 'A mock harbour')}</p>`);
  });

  it('keep their link: a video is a thumbnail that links out, with nothing embedded', async () => {
    const html = await render(
      PREVIEW,
      '[![A mock talk](https://i.ytimg.com/vi/abc/hqdefault.jpg)](https://www.youtube.com/watch?v=abc)',
    );
    expect(html).toBe(
      `<p><a href="https://www.youtube.com/watch?v=abc">${BOXED('https://i.ytimg.com/vi/abc/hqdefault.jpg', 'A mock talk')}</a></p>`,
    );
    expect(html).not.toMatch(/<iframe|<script|<embed|<object/);
  });

  it('include the placeholder outside production, and image references', async () => {
    const html = await render(PREVIEW, `![a][p]\n\n[p]: ${PLACEHOLDER_PATH}\n`);
    expect(html).toBe(`<p>${BOXED(PLACEHOLDER_PATH, 'a')}</p>`);
  });

  it('box every image of a document', async () => {
    const html = await render(
      PREVIEW,
      `![a](${PLACEHOLDER_PATH}) and ![b](https://i.ytimg.com/b.jpg)\n\n# ![c](${PLACEHOLDER_PATH})`,
    );
    expect(html.match(/class="linked-image"/g)).toHaveLength(3);
    expect(html.match(/referrerpolicy="no-referrer"/g)).toHaveLength(3);
  });

  it('read the policy only for a document that has an image, once', async () => {
    expect((await renderWith(PREVIEW, 'No image here.')).read).not.toHaveBeenCalled();
    const { read } = await renderWith(
      PREVIEW,
      `![a](${PLACEHOLDER_PATH}) ![b](${PLACEHOLDER_PATH})`,
    );
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('refused images', () => {
  it('stop the build, naming each line and what is wrong', async () => {
    const source = [
      'First line.',
      '',
      '![a](http://images.example.com/a.png)',
      '',
      '![b](https://elsewhere.example.org/b.png) and ![c](https://images.example.com/c.png)',
    ].join('\n');
    await expect(render(PREVIEW, source)).rejects.toThrow(
      [
        'An image must be linked over https: from an allowed host (whitepaper §4.8, R-NFR-06).',
        'Allowed hosts are i.ytimg.com and the hosts site.yml lists under image_hosts:',
        '  - (text):3: its address is not https:',
        '  - (text):5: its host, elsewhere.example.org, is not one of the allowed image hosts (i.ytimg.com, images.example.com)',
      ].join('\n'),
    );
  });

  it('include the placeholder in production', async () => {
    await expect(render(PRODUCTION, `![a](${PLACEHOLDER_PATH})`)).rejects.toThrow(
      '  - (text):1: it is the mock placeholder, which a production build refuses',
    );
  });

  it('are named by file and by line in the file, below its frontmatter', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'linked-images-'));
    const path = join(dir, 'post.md');
    const body = 'Text.\n\n![a](https://unlisted.example.net/a.png)';
    writeFileSync(path, `---\ntitle: "x"\n---\n\n${body}\n`);
    await expect(render(PREVIEW, body, pathToFileURL(path))).rejects.toThrow(
      `  - ${path}:7: its host, unlisted.example.net, is not`,
    );
  });
});

describe("the site's Markdown pipeline", () => {
  const project = (site: string) => {
    const cwd = mkdtempSync(join(tmpdir(), 'linked-images-site-'));
    mkdirSync(join(cwd, DOCUMENTS_ROOT), { recursive: true });
    writeFileSync(join(cwd, DOCUMENTS_ROOT, 'site.json'), site);
    vi.spyOn(process, 'cwd').mockReturnValue(cwd);
  };
  const renderSite = async (source: string) => {
    const renderer = await markdown.processor.createRenderer({
      ...markdownConfigDefaults,
      shikiConfig: markdown.shikiConfig,
    });
    return (await renderer.render(source, {})).code;
  };

  it("checks images against the hosts the build's site.yml lists", async () => {
    vi.stubEnv('SITE_ENV', '');
    project('image_hosts: [images.example.com]\n');
    expect(await renderSite('![a](https://images.example.com/a.png)')).toContain(IMAGE_BOX);
    await expect(renderSite('![a](https://other.example.com/a.png)')).rejects.toThrow(
      'its host, other.example.com, is not one of the allowed image hosts (i.ytimg.com, images.example.com)',
    );
    expect(await renderSite(`![a](${PLACEHOLDER_PATH})`)).toContain(IMAGE_BOX);
    vi.unstubAllEnvs();
  });

  it('refuses the placeholder in a production build', async () => {
    vi.stubEnv('SITE_ENV', 'production');
    project('{}\n');
    await expect(renderSite(`![a](${PLACEHOLDER_PATH})`)).rejects.toThrow(
      'it is the mock placeholder, which a production build refuses',
    );
    vi.unstubAllEnvs();
  });

  it("fails on a site.yml whose image_hosts aren't bare hostnames", async () => {
    project('image_hosts: ["https://images.example.com"]\n');
    await expect(renderSite('![a](https://images.example.com/a.png)')).rejects.toThrow(
      'src/content/_mock/site.yml: "image_hosts" must hold bare lowercase hostnames',
    );
  });
});
