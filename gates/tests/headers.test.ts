import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEPLOY_CONFIGS,
  deployConfigProblems,
  headerProblems,
  headersFor,
  headersGate,
  NOT_FOUND_PROBE,
  parseHeadersFile,
  REQUIRED_HEADERS,
  scriptPolicyProblems,
} from '../scripts/headers.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'";
const GOOD: Record<string, string> = {
  'content-security-policy': CSP,
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=()',
};

const HEADERS_FILE = [
  '# Every path',
  '/*',
  `  Content-Security-Policy: ${CSP}`,
  '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Permissions-Policy: camera=()',
  '',
].join('\n');

const WRANGLER = `// The deploy config
{
  "name": "personal",
  "compatibility_date": "2026-11-27",
  "assets": { "directory": "./dist", "not_found_handling": "404-page", },
}
`;

const without = (name: string) => {
  const copy = new Map(Object.entries(GOOD));
  copy.delete(name);
  return copy;
};
const withValue = (name: string, value: string) =>
  new Map(Object.entries({ ...GOOD, [name]: value }));

describe('parseHeadersFile', () => {
  it('reads rules, their headers and detached headers, skipping comments and blank lines', () => {
    const { rules, problems } = parseHeadersFile(
      '# comment\n/*\n  X-A: 1\n\n/posts/:slug\n  ! X-A\n  X-B: two: parts\n',
    );
    expect(problems).toEqual([]);
    expect(rules).toEqual([
      { pattern: '/*', line: 2, set: [['x-a', '1']], detach: [] },
      { pattern: '/posts/:slug', line: 5, set: [['x-b', 'two: parts']], detach: ['x-a'] },
    ]);
  });

  it('reports a header line before any rule, a line without a colon, and an absolute URL', () => {
    const { problems } = parseHeadersFile('  X-A: 1\n/*\n  nonsense\nhttps://example.com/*\n');
    expect(problems).toEqual([
      'line 1: a header comes before any path.',
      'line 3: not a "Name: value" header line.',
      'line 4: G-HEADERS reads path rules only, not "https://example.com/*".',
    ]);
  });

  it('accepts Windows line endings', () => {
    expect(parseHeadersFile('/*\r\n  X-A: 1\r\n').rules[0]?.set).toEqual([['x-a', '1']]);
  });
});

describe('headersFor', () => {
  const rules = parseHeadersFile(
    [
      '/*',
      '  X-All: a',
      '/posts/*',
      '  X-All: b',
      '/posts/:slug/raw',
      '  ! X-All',
      '/exact',
      '  X-Exact: yes',
    ].join('\n'),
  ).rules;

  it('applies a splat rule to every path, the root included', () => {
    expect(headersFor(rules, '/').get('x-all')).toBe('a');
    expect(headersFor(rules, '/deep/nested/file.txt').get('x-all')).toBe('a');
  });

  it('joins a header set by two matching rules with a comma, as Cloudflare does', () => {
    expect(headersFor(rules, '/posts/one/').get('x-all')).toBe('a, b');
  });

  it('removes a detached header, and a placeholder matches one segment only', () => {
    expect(headersFor(rules, '/posts/one/raw').has('x-all')).toBe(false);
    expect(headersFor(rules, '/posts/one/two/raw').get('x-all')).toBe('a, b');
  });

  it('matches an exact path only, ignoring a query string', () => {
    expect(headersFor(rules, '/exact?x=1').get('x-exact')).toBe('yes');
    expect(headersFor(rules, '/exactly').has('x-exact')).toBe(false);
  });

  it('treats regular-expression characters in a pattern literally', () => {
    const literal = parseHeadersFile('/a.b+(c)\n  X-L: 1\n').rules;
    expect(headersFor(literal, '/a.b+(c)').get('x-l')).toBe('1');
    expect(headersFor(literal, '/aXbb(c)').has('x-l')).toBe(false);
  });
});

describe('scriptPolicyProblems', () => {
  it('passes a policy that allows scripts from the site itself or by hash only', () => {
    expect(scriptPolicyProblems(CSP)).toEqual([]);
    expect(scriptPolicyProblems("script-src 'self' 'sha256-abc='")).toEqual([]);
    expect(scriptPolicyProblems("default-src 'self'")).toEqual([]);
    expect(scriptPolicyProblems("default-src 'none'")).toEqual([]);
  });

  it("fails 'unsafe-inline' in any directive that governs scripts", () => {
    for (const directive of ['script-src', 'default-src']) {
      expect(scriptPolicyProblems(`${directive} 'self' 'unsafe-inline'`)).toEqual([
        `${directive} allows inline scripts ('unsafe-inline').`,
      ]);
    }
    for (const directive of ['script-src-elem', 'script-src-attr']) {
      expect(scriptPolicyProblems(`script-src 'self'; ${directive} 'unsafe-inline'`)).toEqual([
        `${directive} allows inline scripts ('unsafe-inline').`,
      ]);
    }
  });

  it('ignores default-src for scripts when script-src is set', () => {
    expect(scriptPolicyProblems("default-src 'unsafe-inline'; script-src 'self'")).toEqual([]);
  });

  it('reads directive names and keywords in any letter case', () => {
    expect(scriptPolicyProblems("SCRIPT-SRC 'SELF' 'Unsafe-Inline'")).toEqual([
      "script-src allows inline scripts ('unsafe-inline').",
    ]);
  });

  it('fails scripts from other origins (R-NFR-06: no third-party scripts)', () => {
    expect(scriptPolicyProblems("script-src 'self' https://cdn.example.com *")).toEqual([
      'script-src allows scripts from https://cdn.example.com.',
      'script-src allows scripts from *.',
    ]);
  });

  it('uses the first of a repeated directive, as browsers do, and skips empty parts', () => {
    expect(scriptPolicyProblems("script-src 'self'; script-src 'unsafe-inline';")).toEqual([]);
  });

  it('fails any other keyword, such as eval', () => {
    expect(scriptPolicyProblems("script-src 'self' 'unsafe-eval'")).toEqual([
      "script-src allows 'unsafe-eval'.",
    ]);
  });

  it('fails a policy that never restricts scripts', () => {
    expect(scriptPolicyProblems("style-src 'self'")).toEqual([
      'the policy has neither script-src nor default-src, so it allows every script.',
    ]);
  });

  it('checks every policy when several are joined with a comma', () => {
    expect(scriptPolicyProblems("script-src 'self', script-src 'unsafe-inline'")).toEqual([
      "script-src allows inline scripts ('unsafe-inline').",
    ]);
  });
});

describe('headerProblems', () => {
  it('passes the full set', () => {
    expect(headerProblems(new Map(Object.entries(GOOD)))).toEqual([]);
  });

  it('names every required header that is missing', () => {
    for (const name of REQUIRED_HEADERS) {
      expect(headerProblems(without(name))).toEqual([`${name} is missing.`]);
    }
  });

  it('fails HSTS that lasts less than a year or has no max-age', () => {
    expect(headerProblems(withValue('strict-transport-security', 'max-age=300'))).toEqual([
      'strict-transport-security: max-age must be at least 31536000 (one year).',
    ]);
    expect(headerProblems(withValue('strict-transport-security', 'includeSubDomains'))).toEqual([
      'strict-transport-security: max-age must be at least 31536000 (one year).',
    ]);
  });

  it('fails X-Content-Type-Options other than nosniff', () => {
    expect(headerProblems(withValue('x-content-type-options', 'sniff'))).toEqual([
      'x-content-type-options must be "nosniff".',
    ]);
  });

  it('fails a Referrer-Policy that sends full addresses to other sites', () => {
    expect(headerProblems(withValue('referrer-policy', 'unsafe-url'))).toEqual([
      'referrer-policy "unsafe-url" is not one of: no-referrer, same-origin, strict-origin, strict-origin-when-cross-origin.',
    ]);
    expect(headerProblems(withValue('referrer-policy', 'No-Referrer'))).toEqual([]);
  });

  it('fails an empty Permissions-Policy', () => {
    expect(headerProblems(withValue('permissions-policy', '  '))).toEqual([
      'permissions-policy is empty.',
    ]);
  });

  it('passes on the content security policy problems', () => {
    expect(headerProblems(withValue('content-security-policy', 'script-src *'))).toEqual([
      'content-security-policy: script-src allows scripts from *.',
    ]);
  });
});

describe('deployConfigProblems', () => {
  it('passes static assets from ./dist with the 404 page and no Worker script', () => {
    expect(deployConfigProblems(WRANGLER)).toEqual([]);
    expect(
      deployConfigProblems('{"assets":{"directory":"dist","not_found_handling":"404-page"}}'),
    ).toEqual([]);
  });

  it('fails a Worker script, at the top level or in an environment', () => {
    const top =
      '{"main":"src/worker.ts","assets":{"directory":"./dist","not_found_handling":"404-page"}}';
    expect(deployConfigProblems(top)).toEqual([
      'wrangler.jsonc sets "main": Cloudflare does not apply _headers to responses a Worker script makes.',
    ]);
    const env =
      '{"assets":{"directory":"./dist","not_found_handling":"404-page"},"env":{"staging":{"main":"w.ts"}}}';
    expect(deployConfigProblems(env)).toEqual([
      'wrangler.jsonc sets "main" in env.staging: Cloudflare does not apply _headers to responses a Worker script makes.',
    ]);
  });

  it('passes an environment that sets no Worker script', () => {
    const env =
      '{"assets":{"directory":"./dist","not_found_handling":"404-page"},"env":{"staging":{"name":"x"}}}';
    expect(deployConfigProblems(env)).toEqual([]);
  });

  it('fails assets served from elsewhere, or without the 404 page', () => {
    expect(deployConfigProblems('{"assets":{"directory":"./public"}}')).toEqual([
      'wrangler.jsonc must serve assets from ./dist, not "./public".',
      'wrangler.jsonc must set assets.not_found_handling to "404-page" (R-CNT-02).',
    ]);
    expect(deployConfigProblems('{}')).toEqual([
      'wrangler.jsonc must serve assets from ./dist, not nothing.',
      'wrangler.jsonc must set assets.not_found_handling to "404-page" (R-CNT-02).',
    ]);
  });

  it('fails a config that runs a Worker before the assets', () => {
    const first =
      '{"assets":{"directory":"./dist","not_found_handling":"404-page","run_worker_first":true}}';
    expect(deployConfigProblems(first)).toEqual([
      'wrangler.jsonc sets assets.run_worker_first: every response must be a static asset.',
    ]);
  });

  it('fails a file that is not a JSON object', () => {
    for (const text of ['{ "name": ', '[]', '"dist"']) {
      expect(deployConfigProblems(text)).toEqual([
        'wrangler.jsonc is not a JSON object (JSON with comments allowed).',
      ]);
    }
  });
});

/** A repository root holding these files. */
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'g-headers-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const SITE = {
  'wrangler.jsonc': WRANGLER,
  'wrangler.production.jsonc': WRANGLER,
  'dist/_headers': HEADERS_FILE,
  'dist/index.html': '<!doctype html>',
  'dist/404.html': '<!doctype html>',
  'dist/posts/one/index.html': '<!doctype html>',
  'dist/rss.xml': '<rss/>',
};

function run(root: string) {
  const out: string[] = [];
  const resultFile = join(root, 'result.json');
  const code = headersGate({ root, resultFile, write: (t) => out.push(t) });
  return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
}

describe('headersGate', () => {
  it('passes when every path, files and the not-found probe included, has every header', () => {
    const { code, out, result } = run(project(SITE));
    expect(code).toBe(0);
    expect(out).toContain('headers: PASS. 5 path(s), 5 required headers each, 0 problems.');
    expect(result.paths).toEqual(['/', '/404.html', '/posts/one/', '/rss.xml', NOT_FOUND_PROBE]);
    expect(result.problems).toEqual([]);
  });

  it('fails, naming each path, when a rule removes a header from some paths', () => {
    const root = project({
      ...SITE,
      'dist/_headers': `${HEADERS_FILE}/posts/*\n  ! Strict-Transport-Security\n`,
    });
    const { code, out, result } = run(root);
    expect(code).toBe(1);
    expect(result.problems).toEqual(['/posts/one/: strict-transport-security is missing.']);
    expect(out).toContain('headers: FAIL.');
  });

  it('fails when the headers file is missing from dist/', () => {
    const { 'dist/_headers': _, ...rest } = SITE;
    expect(run(project(rest)).result.problems).toEqual([
      'dist/_headers is missing: put the headers in public/_headers, which the build copies.',
    ]);
  });

  it('reports problems in the headers file and the deploy config', () => {
    const root = project({
      ...SITE,
      'wrangler.jsonc':
        '{"main":"w.ts","assets":{"directory":"./dist","not_found_handling":"404-page"}}',
      'dist/_headers': `${HEADERS_FILE}  oops\n`,
    });
    expect(run(root).result.problems).toEqual([
      'wrangler.jsonc sets "main": Cloudflare does not apply _headers to responses a Worker script makes.',
      'dist/_headers line 8: not a "Name: value" header line.',
    ]);
  });

  it('fails when wrangler.jsonc or dist/ is missing', () => {
    const { 'wrangler.jsonc': _, ...noConfig } = SITE;
    expect(run(project(noConfig)).result.problems).toContain('wrangler.jsonc is missing.');
    expect(run(project({ 'wrangler.jsonc': WRANGLER })).result.problems[0]).toMatch(
      /dist\/ is missing at .*: run pnpm build first\./,
    );
  });

  it('checks the production configuration too, naming it (§4.6.5)', () => {
    const worker =
      '{"main":"w.ts","assets":{"directory":"./dist","not_found_handling":"404-page"}}';
    const { code, result } = run(project({ ...SITE, 'wrangler.production.jsonc': worker }));
    expect(code).toBe(1);
    expect(result.problems).toEqual([
      'wrangler.production.jsonc sets "main": Cloudflare does not apply _headers to responses a Worker script makes.',
    ]);
    const { 'wrangler.production.jsonc': _, ...none } = SITE;
    expect(run(project(none)).result.problems).toEqual(['wrangler.production.jsonc is missing.']);
  });

  it("passes on the repository's own deploy configs and headers", () => {
    for (const file of DEPLOY_CONFIGS) {
      expect(deployConfigProblems(readFileSync(join(ROOT, file), 'utf8'), file)).toEqual([]);
    }
    const own = parseHeadersFile(readFileSync(join(ROOT, 'public', '_headers'), 'utf8'));
    expect(own.problems).toEqual([]);
    expect(headerProblems(headersFor(own.rules, NOT_FOUND_PROBE))).toEqual([]);
  });
});

describe('headers.ts on the command line', () => {
  const cli = (cwd: string, env: Record<string, string>) =>
    spawnSync(process.execPath, [join(ROOT, 'gates', 'scripts', 'headers.ts')], {
      cwd,
      env: { ...process.env, GATE_RESULT: '', ...env },
      encoding: 'utf8',
    });

  it('fails with nothing to check, and writes its result', () => {
    const dir = mkdtempSync(join(tmpdir(), 'g-headers-cli-'));
    const resultFile = join(dir, 'result.json');
    const out = cli(dir, { GATE_RESULT: resultFile });
    expect(out.status).toBe(1);
    expect(out.stdout).toContain('headers: FAIL.');
    expect(JSON.parse(readFileSync(resultFile, 'utf8')).problems).toContain(
      'wrangler.jsonc is missing.',
    );
  });

  it('passes on a good site, and runs without a result file', () => {
    const root = project(SITE);
    const out = cli(root, {});
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('headers: PASS.');
    expect(existsSync(join(root, 'result.json'))).toBe(false);
  });
});
