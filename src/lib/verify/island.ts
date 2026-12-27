// /verify/'s island (R-CRY-12): its controls start a check, and the result replaces the last one.
// Nothing is fetched until a visitor asks, every request goes to the site itself, and what the
// visitor gives never leaves the page.

import {
  checkCheckpoint,
  checkDocument,
  checkWebsite,
  type Get,
  type Given,
  type Report,
} from './check.ts';
import type { VerifyCopy } from './copy.ts';
import { type Element as Described, readCheckpoint, reportView } from './view.ts';

/** Fetches a file of the site. The page is at <root>/verify/, so `../` is the site's root. */
const get: Get = async (path) => {
  const response = await fetch(new URL(`../${path}`, location.href), {
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

function build({ tag, class: name, text, children }: Described): HTMLElement {
  const element = document.createElement(tag);
  if (name !== undefined) element.className = name;
  if (text !== undefined) element.textContent = text;
  if (children) element.replaceChildren(...children.map(build));
  return element;
}

/** Shows each check's result in `place`: only the last one started, however long others take. */
function resultIn(place: HTMLElement, copy: VerifyCopy) {
  let last = 0;
  // The controls take more than a screen, so a result is brought to the visitor, not left below.
  const put = (...content: HTMLElement[]) => {
    place.replaceChildren(...content);
    place.scrollIntoView();
  };
  return async (mode: Report['mode'], check: () => Promise<Report>) => {
    last += 1;
    const turn = last;
    put(build({ tag: 'p', text: copy.working }));
    const report = await check().catch(
      (): Report => ({ mode, verdict: 'unchecked', reason: 'load', steps: [] }),
    );
    if (turn === last) put(...reportView(report, copy).map(build));
  };
}

const given = async (file: File): Promise<Given> => ({
  name: file.name,
  bytes: new Uint8Array(await file.arrayBuffer()),
});

export function startVerify(tool: HTMLElement): void {
  const copy = JSON.parse(tool.dataset.copy as string) as VerifyCopy;
  const control = (name: string) => tool.querySelector(`[name="${name}"]`) as HTMLInputElement;
  const show = resultIn(tool.querySelector('[role="status"]') as HTMLElement, copy);
  const showFile = (file: File | undefined) => {
    if (file) show('document', async () => checkDocument(get, await given(file)));
  };

  // A file dropped anywhere on the page is checked. Without this, the browser would open it.
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => {
    event.preventDefault();
    showFile(event.dataTransfer?.files[0]);
  });
  const file = control('file');
  file.addEventListener('change', () => {
    showFile(file.files?.[0]);
    // So that choosing the same file again, once changed, is another change.
    file.value = '';
  });
  control('paste').addEventListener('click', () => {
    const bytes = new TextEncoder().encode(control('text').value);
    show('document', () => checkDocument(get, { name: undefined, bytes }));
  });
  control('website').addEventListener('click', () => show('website', () => checkWebsite(get)));
  control('checkpoint').addEventListener('click', () => {
    const kept = readCheckpoint(control('height').value, control('hash').value);
    const unread: Report = { mode: 'checkpoint', verdict: 'unchecked', reason: 'input', steps: [] };
    show('checkpoint', async () => (kept ? checkCheckpoint(get, kept) : unread));
  });
}
