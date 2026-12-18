// Linked images (whitepaper §4.8, R-NFR-06, ADR-0105, ADR-0106). Images are hosted elsewhere and
// linked with plain Markdown. The site accepts them only from YouTube's thumbnail host, fixed
// here, and the hosts the owner lists in site.yml under image_hosts, which the repository never
// names. The CSP's img-src names exactly those, beside 'self' and data:. Mock builds may also use
// one same-origin placeholder, which production builds refuse.

/** YouTube's thumbnail host: a video is a thumbnail from here that links out (§4.8). */
export const YOUTUBE_THUMBNAILS = 'i.ytimg.com';

/** The same-origin placeholder image, which only builds outside production serve and accept. */
export const PLACEHOLDER_PATH = '/mock-image.svg';

/** The placeholder: a plain 4:3 block, so a 16:9 box shows it letterboxed, as a real image would. */
export const PLACEHOLDER_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">' +
  '<rect width="400" height="300" fill="#8f8f88"/></svg>\n';

const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const TOP_LABEL = '[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?';
const HOSTNAME = new RegExp(`^(?:${LABEL}\\.)+${TOP_LABEL}$`);
const MAX_HOSTNAME = 253;

/**
 * A bare lowercase hostname: two labels or more, no scheme, port, path, wildcard or trailing dot.
 * The top label starts with a letter, so an IP address is not one.
 */
export function isHostname(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_HOSTNAME && HOSTNAME.test(value);
}

/** site.yml's image_hosts: a missing or empty list is no hosts; anything else must be valid. */
export function readImageHosts(value: unknown, file: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error(`${file}: "image_hosts" must be a list of bare lowercase hostnames`);
  }
  const bad = value.filter((host) => !isHostname(host));
  if (bad.length > 0) {
    throw new Error(
      `${file}: "image_hosts" must hold bare lowercase hostnames, with no scheme, port, path or wildcard: ${bad.map((host) => JSON.stringify(host)).join(', ')}`,
    );
  }
  return value as string[];
}

/** The hosts an image may come from: YouTube's thumbnail host, then the listed hosts, each once. */
export function allowedHosts(listed: readonly string[]): string[] {
  return [...new Set([YOUTUBE_THUMBNAILS, ...listed])];
}

/** What a build checks an image against: the listed hosts, and whether it is a production build. */
export interface ImagePolicy {
  hosts: readonly string[];
  production: boolean;
}

const NOT_HTTPS = 'its address is not https:';

/** Why an image's address is refused, or null when the build accepts it. */
export function imageProblem(address: string, policy: ImagePolicy): string | null {
  if (address === PLACEHOLDER_PATH) {
    return policy.production
      ? 'it is the mock placeholder, which a production build refuses'
      : null;
  }
  const url = URL.parse(address);
  if (url?.protocol !== 'https:') return NOT_HTTPS;
  if (url.port !== '' || url.username !== '' || url.password !== '') {
    return 'its address names a port or user, which the allowed image hosts never do';
  }
  const hosts = allowedHosts(policy.hosts);
  if (hosts.includes(url.hostname)) return null;
  return `its host, ${url.hostname}, is not one of the allowed image hosts (${hosts.join(', ')})`;
}

/** The CSP's img-src directive: exactly 'self', data:, i.ytimg.com and the listed hosts. */
export function imgSrc(listed: readonly string[]): string {
  return ['img-src', "'self'", 'data:', ...allowedHosts(listed)].join(' ');
}

const CSP_LINE = /^\s+content-security-policy:/i;
const IMG_SRC = /([:;]\s*)img-src(?=[\s;]|$)[^;]*/;

const hasImgSrc = (line: string) => CSP_LINE.test(line) && IMG_SRC.test(line);

/**
 * A _headers file with every Content-Security-Policy's img-src replaced by the one the two lists
 * give. Fails when no policy has an img-src to replace.
 */
export function withImgSrc(headers: string, listed: readonly string[]): string {
  const directive = imgSrc(listed);
  const lines = headers.split('\n');
  if (!lines.some(hasImgSrc)) {
    throw new Error(
      '_headers has no Content-Security-Policy with an img-src for the build to complete',
    );
  }
  return lines
    .map((line) =>
      hasImgSrc(line)
        ? line.replace(IMG_SRC, (_, before: string) => `${before}${directive}`)
        : line,
    )
    .join('\n');
}
