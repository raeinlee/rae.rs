// Linked images in the Markdown pipeline (whitepaper §4.8, R-NFR-01, R-NFR-06, ADR-0105).
//
// - A build stops on any image whose address the site doesn't accept (hosts.ts), naming the file
//   and each line, as math-digits.ts does for prices.
// - Every other image is requested lazily and without a referrer, inside a box whose shape the
//   layout sets (the stylesheet draws it 16:9, with a still placeholder until the image arrives),
//   so the image's own size never moves the page. A linked image keeps its link: a video is a
//   thumbnail that links out, and nothing is embedded.

import { isProduction } from '../content/collections.ts';
import { imageHosts } from '../content/site.ts';
import { type ImagePolicy, imageProblem } from '../images/hosts.ts';
import { linesBefore, shownPath } from './math-digits.ts';

export type { ImagePolicy } from '../images/hosts.ts';

/** The class of the box every image sits in. */
export const IMAGE_BOX = 'linked-image';

interface Element {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  position?: { start: { line: number } } | undefined;
  children?: Element[];
}

/** An image the Markdown gave: it always has its properties and its place in the source. */
interface Image extends Element {
  properties: Record<string, unknown>;
  position: { start: { line: number } };
}

interface File {
  path?: string | undefined;
  value: unknown;
}

/** The policy of the build that is running: its site.yml's hosts, and its mode. */
export const sitePolicy = (): ImagePolicy => ({
  hosts: imageHosts(),
  production: isProduction(process.env),
});

/** Every img element in the tree, with the list of nodes it is one of. */
function images(tree: Element): [Image, Element[]][] {
  const found: [Image, Element[]][] = [];
  const walk = (node: Element) => {
    const children = node.children ?? [];
    for (const child of children) {
      if (child.tagName === 'img') found.push([child as Image, children]);
      else walk(child);
    }
  };
  walk(tree);
  return found;
}

function refuse(problems: [number, string][], file: File): never {
  const text = String(file.value);
  const [name, shift] =
    file.path === undefined ? ['(text)', 0] : [shownPath(file.path), linesBefore(file.path, text)];
  throw new Error(
    [
      'An image must be linked over https: from an allowed host (whitepaper §4.8, R-NFR-06).',
      'Allowed hosts are i.ytimg.com and the hosts site.yml lists under image_hosts:',
      ...problems.map(([line, problem]) => `  - ${name}:${line + shift}: ${problem}`),
    ].join('\n'),
  );
}

/** Puts an image in its box, in its place among its siblings: lazy, with no referrer. */
function box(image: Image, siblings: Element[]): void {
  image.properties = { ...image.properties, loading: 'lazy', referrerPolicy: 'no-referrer' };
  const wrapper: Element = {
    type: 'element',
    tagName: 'span',
    properties: { className: [IMAGE_BOX] },
    children: [image],
  };
  siblings[siblings.indexOf(image)] = wrapper;
}

/** The rehype plugin: refuses images the site doesn't accept, and boxes the others. */
export function rehypeLinkedImages(policy: () => ImagePolicy = sitePolicy) {
  return (tree: Element, file: File) => {
    const found = images(tree);
    if (found.length === 0) return;
    const rules = policy();
    const problems = found.flatMap(([image]): [number, string][] => {
      const problem = imageProblem(String(image.properties.src), rules);
      return problem === null ? [] : [[image.position.start.line, problem]];
    });
    if (problems.length > 0) refuse(problems, file);
    for (const [image, siblings] of found) box(image, siblings);
  };
}
