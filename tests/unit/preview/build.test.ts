// The private build (R-PUB-04, §2.5, §4.7): Astro runs under Node's permission model, which denies
// it the network and child processes, and lets it write only inside the working copy. It is told
// its mode and content folder, and nothing else: never the base path.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPrivate,
  privateBuildEnv,
  privateBuildFlags,
} from '../../../src/lib/preview/build.ts';

const CWD = '/TEST/extract';

describe('the private build command', () => {
  it('runs Node with the permission model: no network, no child processes, writes in the copy', () => {
    expect(privateBuildFlags(CWD)).toEqual([
      '--permission',
      '--allow-fs-read=*',
      '--allow-fs-write=/TEST/extract',
      '--allow-worker',
      '--allow-addons',
    ]);
  });

  it('really denies the network, child processes and writes outside the copy', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'private-build-'));
    const outside = mkdtempSync(join(tmpdir(), 'private-outside-'));
    const probe = `
      const results = [process.permission.has('net'), process.permission.has('child')];
      try { require('child_process').spawnSync('true'); results.push('spawned'); } catch (e) { results.push(e.code); }
      try { require('fs').writeFileSync(${JSON.stringify(join(outside, 'x'))}, 'x'); results.push('wrote'); } catch (e) { results.push(e.code); }
      require('fs').writeFileSync(${JSON.stringify(join(cwd, 'x'))}, 'x');
      const socket = require('net').connect(1, '127.0.0.1');
      socket.on('connect', () => console.log(JSON.stringify([...results, 'connected'])));
      socket.on('error', (e) => console.log(JSON.stringify([...results, e.code])));
    `;
    const out = spawnSync(process.execPath, [...privateBuildFlags(cwd), '-e', probe], {
      encoding: 'utf8',
    });
    expect(out.status, out.stderr).toBe(0);
    expect(JSON.parse(out.stdout)).toEqual([
      false,
      false,
      'ERR_ACCESS_DENIED',
      'ERR_ACCESS_DENIED',
      'ERR_ACCESS_DENIED',
    ]);
  });

  it('gives the build its mode and content folder, and turns telemetry off', () => {
    const env = privateBuildEnv({ PATH: '/bin', SITE_ENV: 'production' }, '/TEST/store/content');
    expect(env).toEqual({
      PATH: '/bin',
      SITE_ENV: 'private',
      CONTENT_ROOT: '/TEST/store/content',
      ASTRO_TELEMETRY_DISABLED: '1',
    });
  });

  it("runs Astro's build in the copy and returns its status", () => {
    const calls: unknown[][] = [];
    const run = (...args: unknown[]) => {
      calls.push(args);
      return { status: 3 };
    };
    // A temporary folder on macOS is reached through a symbolic link (/var is /private/var).
    const cwd = mkdtempSync(join(tmpdir(), 'private-build-'));
    expect(buildPrivate(cwd, '/TEST/store/content', { PATH: '/bin' }, run)).toBe(3);
    expect(calls).toEqual([
      [
        process.execPath,
        [
          ...privateBuildFlags(realpathSync(cwd)),
          join(cwd, 'node_modules/astro/bin/astro.mjs'),
          'build',
        ],
        {
          cwd,
          env: privateBuildEnv({ PATH: '/bin' }, '/TEST/store/content'),
          stdio: 'inherit',
        },
      ],
    ]);
  });

  it('counts a build that did not finish as failed', () => {
    expect(buildPrivate(tmpdir(), '/c', {}, () => ({ status: null }))).toBe(1);
  });
});
