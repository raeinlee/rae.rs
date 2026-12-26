// How the private preview answers a request (R-PUB-04, §4.6.1, ADR-0113). Only GET and HEAD for
// the expected host, under the whole base path, reach the build: a file, or a folder's
// index.html, or else the build's not-found page with 404, as production answers. Everything
// else gets the same empty 404, so an answer never says whether a page exists. No path ever
// leaves the build.

/** What the server read from a request. */
export interface PreviewRequest {
  method: string | undefined;
  url: string | undefined;
  host: string | undefined;
}

/** The base path and the one Host header the preview answers. */
export interface PreviewSite {
  base: string;
  host: string;
}

/** A status, and the build's file to send, if any: none means an empty body. */
export interface Answer {
  status: 200 | 404;
  file: string | undefined;
}

const NOT_FOUND_PAGE = '404.html';
const OUTSIDE: Answer = { status: 404, file: undefined };

/** The build-relative file a path names, or undefined when it names nothing inside the build. */
function fileOf(path: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return undefined;
  }
  if (/[\\\0]/.test(decoded)) return undefined;
  const file = decoded === '' || decoded.endsWith('/') ? `${decoded}index.html` : decoded;
  const segments = file.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return undefined;
  }
  return file === NOT_FOUND_PAGE ? undefined : file;
}

/** The answer to `request`; `isFile` says whether the build has a regular file at a path. */
export function answer(
  request: PreviewRequest,
  site: PreviewSite,
  isFile: (path: string) => boolean,
): Answer {
  const { method, url, host } = request;
  if (!(method === 'GET' || method === 'HEAD') || host !== site.host) return OUTSIDE;
  if (url === undefined || !url.startsWith(site.base)) return OUTSIDE;
  const file = fileOf(url.slice(site.base.length).replace(/[?#].*/s, ''));
  if (file !== undefined && isFile(file)) return { status: 200, file };
  return isFile(NOT_FOUND_PAGE) ? { status: 404, file: NOT_FOUND_PAGE } : OUTSIDE;
}

const TYPES = new Map([
  ['html', 'text/html; charset=utf-8'],
  ['css', 'text/css; charset=utf-8'],
  ['js', 'text/javascript; charset=utf-8'],
  ['xml', 'application/xml; charset=utf-8'],
  ['txt', 'text/plain; charset=utf-8'],
  ['json', 'application/json; charset=utf-8'],
  ['md', 'text/plain; charset=utf-8'],
  ['svg', 'image/svg+xml'],
  ['woff2', 'font/woff2'],
  ['png', 'image/png'],
  ['ico', 'image/x-icon'],
]);

/** The Content-Type of a build's file, by its extension; bytes for anything else. */
export function contentType(file: string): string {
  const name = file.slice(file.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const type = dot > 0 ? TYPES.get(name.slice(dot + 1)) : undefined;
  return type ?? 'application/octet-stream';
}
