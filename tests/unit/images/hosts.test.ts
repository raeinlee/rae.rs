// Linked images (whitepaper §4.8, R-NFR-01, R-NFR-06, ADR-0105, ADR-0106): the host allowlist,
// the check every image's address passes, and the CSP's img-src the build writes from the lists.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  allowedHosts,
  imageProblem,
  imgSrc,
  isHostname,
  PLACEHOLDER_PATH,
  PLACEHOLDER_SVG,
  readImageHosts,
  withImgSrc,
  YOUTUBE_THUMBNAILS,
} from '../../../src/lib/images/hosts.ts';

const FILE = 'content/site.yml';

describe('isHostname', () => {
  it.each([
    'images.example.com',
    'example.com',
    'a.b',
    'xn--bcher-kva.example',
    'a-b.example.org',
    '0cdn.example.net',
    `${'a'.repeat(63)}.example`,
  ])('accepts the bare lowercase hostname %s', (host) => {
    expect(isHostname(host)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['one label', 'localhost'],
    ['upper case', 'Images.example.com'],
    ['a scheme', 'https://images.example.com'],
    ['a port', 'images.example.com:443'],
    ['a path', 'images.example.com/x'],
    ['a wildcard', '*.example.com'],
    ['a trailing dot', 'example.com.'],
    ['a leading dot', '.example.com'],
    ['an empty label', 'images..example.com'],
    ['a label starting with a hyphen', '-a.example.com'],
    ['a label ending with a hyphen', 'a-.example.com'],
    ['a label over 63 characters', `${'a'.repeat(64)}.example`],
    ['a name over 253 characters', `${'a.'.repeat(126)}example`],
    ['an IPv4 address', '203.0.113.5'],
    ['a numeric top label', 'example.123'],
    ['an underscore', 'a_b.example.com'],
    ['a space', 'a b.example.com'],
    ['surrounding space', ' example.com'],
    ['a new line', 'example.com\n'],
    ['user info', 'me@example.com'],
  ])('refuses %s', (_, host) => {
    expect(isHostname(host)).toBe(false);
  });

  it('refuses anything but a string, even one that reads as a hostname', () => {
    for (const value of [['a.example.com'], 7, null, undefined, { host: 'a.example.com' }]) {
      expect(isHostname(value)).toBe(false);
    }
  });

  it('accepts a name of exactly 253 characters', () => {
    const name = `${'a.'.repeat(125)}abc`;
    expect(name).toHaveLength(253);
    expect(isHostname(name)).toBe(true);
  });
});

describe('readImageHosts', () => {
  it('reads a missing, null or empty list as no hosts', () => {
    expect(readImageHosts(undefined, FILE)).toEqual([]);
    expect(readImageHosts(null, FILE)).toEqual([]);
    expect(readImageHosts([], FILE)).toEqual([]);
  });

  it('keeps the listed hosts in their order', () => {
    expect(readImageHosts(['b.example.com', 'a.example.com'], FILE)).toEqual([
      'b.example.com',
      'a.example.com',
    ]);
  });

  it('fails on anything but a list, naming the file and the field', () => {
    for (const value of ['images.example.com', { host: 'a.example.com' }, 1, true]) {
      expect(() => readImageHosts(value, FILE)).toThrow(
        `${FILE}: "image_hosts" must be a list of bare lowercase hostnames`,
      );
    }
  });

  it('fails on each entry that is not a bare lowercase hostname, naming the file and each one', () => {
    expect(() =>
      readImageHosts(
        ['ok.example.com', 'https://a.example.com', 7, '*.example.com', ['b.example.com']],
        FILE,
      ),
    ).toThrow(
      `${FILE}: "image_hosts" must hold bare lowercase hostnames, with no scheme, port, path or wildcard: "https://a.example.com", 7, "*.example.com", ["b.example.com"]`,
    );
  });
});

describe('allowedHosts', () => {
  it("is YouTube's thumbnail host, then the listed hosts, each once", () => {
    expect(YOUTUBE_THUMBNAILS).toBe('i.ytimg.com');
    expect(allowedHosts([])).toEqual(['i.ytimg.com']);
    expect(
      allowedHosts(['b.example.com', 'i.ytimg.com', 'a.example.com', 'b.example.com']),
    ).toEqual(['i.ytimg.com', 'b.example.com', 'a.example.com']);
  });
});

describe('imageProblem', () => {
  const preview = { hosts: ['images.example.com'], production: false };
  const production = { ...preview, production: true };

  it('accepts https: addresses on an allowed host, in every build', () => {
    for (const policy of [preview, production]) {
      expect(imageProblem('https://images.example.com/a/b.jpg?w=1#x', policy)).toBeNull();
      expect(imageProblem('https://i.ytimg.com/vi/abc/hqdefault.jpg', policy)).toBeNull();
    }
  });

  it("matches hosts whole, so a listed host's lookalike is refused", () => {
    for (const address of [
      'https://evil-images.example.com/x.png',
      'https://images.example.com.evil.test/x.png',
      'https://x.images.example.com/x.png',
      'https://ytimg.com/x.png',
    ]) {
      expect(imageProblem(address, preview)).toBe(
        `its host, ${new URL(address).hostname}, is not one of the allowed image hosts (i.ytimg.com, images.example.com)`,
      );
    }
  });

  it('refuses an address that is not https:', () => {
    for (const address of [
      'http://images.example.com/x.png',
      'data:image/png;base64,AAAA',
      'ftp://images.example.com/x.png',
      'javascript:alert(1)',
    ]) {
      expect(imageProblem(address, preview)).toBe('its address is not https:');
    }
  });

  it('refuses an address with a port or user info, which the CSP would not name', () => {
    expect(imageProblem('https://images.example.com:8443/x.png', preview)).toBe(
      'its address names a port or user, which the allowed image hosts never do',
    );
    for (const address of [
      'https://me@images.example.com/x.png',
      'https://:secret@images.example.com/x.png',
    ]) {
      expect(imageProblem(address, preview)).toBe(
        'its address names a port or user, which the allowed image hosts never do',
      );
    }
    expect(imageProblem('https://images.example.com:443/x.png', preview)).toBeNull();
  });

  it('accepts the same-origin placeholder outside production only', () => {
    expect(imageProblem(PLACEHOLDER_PATH, preview)).toBeNull();
    expect(imageProblem(PLACEHOLDER_PATH, production)).toBe(
      'it is the mock placeholder, which a production build refuses',
    );
  });

  it('refuses every other relative address, in every build', () => {
    for (const policy of [preview, production]) {
      for (const address of [
        '/other.svg',
        `${PLACEHOLDER_PATH}?x`,
        'mock-image.svg',
        '//images.example.com/x.png',
        '',
      ]) {
        expect(imageProblem(address, policy)).toBe('its address is not https:');
      }
    }
  });
});

describe('the placeholder', () => {
  it('is a small same-origin SVG whose shape is not 16:9, so the box test bites', () => {
    expect(PLACEHOLDER_PATH).toMatch(/^\/[a-z-]+\.svg$/);
    const size = PLACEHOLDER_SVG.match(/width="(\d+)" height="(\d+)"/);
    expect(size).not.toBeNull();
    const [, width, height] = size ?? [];
    expect(Number(width) / Number(height)).not.toBeCloseTo(16 / 9, 2);
    expect(PLACEHOLDER_SVG).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(PLACEHOLDER_SVG).not.toMatch(/<text|<script|href/);
    expect(PLACEHOLDER_SVG).toMatch(
      /<rect width="\d+" height="\d+" fill="#[0-9a-f]{6}"\/><\/svg>\n$/,
    );
    expect(PLACEHOLDER_SVG.length).toBeLessThan(512);
  });
});

describe('imgSrc', () => {
  it("names exactly 'self', data:, i.ytimg.com and the listed hosts", () => {
    expect(imgSrc([])).toBe("img-src 'self' data: i.ytimg.com");
    expect(imgSrc(['images.example.com', 'b.example.org'])).toBe(
      "img-src 'self' data: i.ytimg.com images.example.com b.example.org",
    );
    expect(imgSrc(['i.ytimg.com', 'a.example.com', 'a.example.com'])).toBe(
      "img-src 'self' data: i.ytimg.com a.example.com",
    );
  });
});

describe('withImgSrc', () => {
  const CSP =
    "  Content-Security-Policy: default-src 'none'; script-src 'self'; img-src 'self' data:; font-src 'self'";
  const file = (csp: string) => `/*\n${csp}\n  X-Content-Type-Options: nosniff\n`;

  it("replaces the policy's img-src with the one the two lists give, and nothing else", () => {
    expect(withImgSrc(file(CSP), ['images.example.com'])).toBe(
      file(
        "  Content-Security-Policy: default-src 'none'; script-src 'self'; img-src 'self' data: i.ytimg.com images.example.com; font-src 'self'",
      ),
    );
  });

  it('gives the same file for the same hosts, and is idempotent', () => {
    const once = withImgSrc(file(CSP), ['a.example.com']);
    expect(withImgSrc(once, ['a.example.com'])).toBe(once);
  });

  it('replaces img-src at the end of a policy, in every policy line', () => {
    const last = "  Content-Security-Policy: default-src 'none'; img-src 'self'";
    expect(withImgSrc(`/a\n${last}\n/b\n${last}\n`, [])).toBe(
      `/a\n${last} data: i.ytimg.com\n/b\n${last} data: i.ytimg.com\n`,
    );
  });

  it('replaces img-src written with no space after the semicolon, or with no sources', () => {
    expect(
      withImgSrc("/*\n  Content-Security-Policy: default-src 'none';img-src 'self'\n", []),
    ).toBe("/*\n  Content-Security-Policy: default-src 'none';img-src 'self' data: i.ytimg.com\n");
    expect(withImgSrc("/*\n  Content-Security-Policy: default-src 'none'; img-src\n", [])).toBe(
      "/*\n  Content-Security-Policy: default-src 'none'; img-src 'self' data: i.ytimg.com\n",
    );
  });

  it('reads a policy only on an indented Content-Security-Policy line', () => {
    const inValue = "/*\n  X-Note: content-security-policy: img-src 'self'\n";
    expect(() => withImgSrc(inValue, [])).toThrow('_headers has no Content-Security-Policy');
    const unindented = "Content-Security-Policy: img-src 'self'\n";
    expect(() => withImgSrc(unindented, [])).toThrow('_headers has no Content-Security-Policy');
    expect(withImgSrc("/*\n    content-security-policy: img-src 'self'\n", [])).toBe(
      "/*\n    content-security-policy: img-src 'self' data: i.ytimg.com\n",
    );
  });

  it('leaves alone a directive that only ends in img-src, and other headers', () => {
    const text = `/*\n  X-Note: img-src here\n${CSP.replace('img-src', 'xyz-img-src')}\n${CSP}\n`;
    const out = withImgSrc(text, []);
    expect(out).toContain('  X-Note: img-src here\n');
    expect(out).toContain("xyz-img-src 'self' data:;");
    expect(out).toContain("; img-src 'self' data: i.ytimg.com; font-src");
  });

  it('fails when no policy has an img-src to replace', () => {
    expect(() => withImgSrc("/*\n  Content-Security-Policy: default-src 'none'\n", [])).toThrow(
      '_headers has no Content-Security-Policy with an img-src for the build to complete',
    );
    expect(() => withImgSrc('', [])).toThrow('_headers has no Content-Security-Policy');
  });
});

describe('the mock site.yml', () => {
  it('lists only reserved example hosts (RFC 2606), as valid image hosts', () => {
    const site = parse(readFileSync('src/content/_mock/site.yml', 'utf8'));
    const hosts = readImageHosts(site.image_hosts, 'mock');
    expect(hosts.length).toBeGreaterThan(0);
    for (const host of hosts) expect(host).toMatch(/(^|\.)example\.(com|net|org)$/);
  });
});
