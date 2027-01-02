// The publication gate's entry point, and its run on the sample site (whitepaper §6.1, ADR-0152).

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests, loadSharedSteps } from '../run.mjs';
import { STOP_AT_FIRST_FAILURE } from '../scripts/playwright-gate.ts';
import {
  BROWSER_GATES,
  installTools,
  localOnly,
  type PublishIo,
  publishGate,
  runCommand,
} from '../scripts/publish-gate.ts';
import { gateIn, sampleGate } from '../scripts/publish-sample.ts';
import { gitRepo } from './git-repo.ts';
import { ROOT, testStore } from './publication-store.ts';

const manifests = loadManifests(join(ROOT, 'gates/gauntlet'));
const publishGates = manifests.filter((m) => m.profiles.includes('publish')).map((m) => m.id);

function setup(options: Partial<PublishIo> = {}, statuses: number[] = []) {
  const calls: { command: string[]; env: NodeJS.ProcessEnv }[] = [];
  const said: string[] = [];
  let clock = 0;
  const io: PublishIo = {
    root: '/code',
    env: {},
    platform: 'darwin',
    temp: '/private/tmp/x',
    sample: false,
    write: (text) => void said.push(text),
    install: async () => void said.push('[tools]'),
    run: (command, _root, env) => {
      calls.push({ command, env });
      return statuses[calls.length - 1] ?? 0;
    },
    now: () => (clock += 61_000),
    ...options,
  };
  return { io, calls, said: () => said.join('') };
}

describe('publishGate', () => {
  it('fetches its tools, then runs the publish profile with only this machine in reach', async () => {
    const { place } = testStore();
    const { io, calls, said } = setup();
    expect(await publishGate(place, io)).toBe(0);
    expect(said().startsWith('[tools]')).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toEqual([
      ...localOnly('darwin', '/private/tmp/x'),
      process.execPath,
      'gates/run.mjs',
      '--profile',
      'publish',
    ]);
    expect(calls[0]?.env.PUBLICATION).toBe(place);
    expect(said()).toContain(
      'publication gate: PASS. Block 1 may go to the owner for signing. It took 61 s',
    );
  });

  it('fails when a check fails', async () => {
    const { io, said } = setup({}, [1]);
    expect(await publishGate(testStore().place, io)).toBe(1);
    expect(said()).toContain('publication gate: FAIL. Block 1 goes no further.');
  });

  it('says so when the run passes its 5-minute budget, without failing', async () => {
    let t = 0;
    const { io, said } = setup({ now: () => (t += 301_000) });
    expect(await publishGate(testStore().place, io)).toBe(0);
    expect(said()).toContain('over its budget of 300 s (D-29)');
  });

  it('runs nothing for a folder that is not a rehearsed publication, or without its tools', async () => {
    const { io, calls, said } = setup();
    expect(await publishGate('/nowhere', io)).toBe(1);
    expect(said()).toMatch(/FAIL\. \/nowhere is not a rehearsed publication/);
    const broken = setup({ install: () => Promise.reject(new Error('no browser')) });
    expect(await publishGate(testStore().place, broken.io)).toBe(1);
    expect(broken.said()).toContain('FAIL. no browser');
    expect([...calls, ...broken.calls]).toEqual([]);
  });

  it('refuses a system where it cannot deny the network, except for the sample site', async () => {
    const { place } = testStore();
    const linux = setup({ platform: 'linux' });
    expect(await publishGate(place, linux.io)).toBe(1);
    expect(linux.said()).toContain('no way to deny the network on linux');
    expect(linux.calls).toEqual([]);
    const sample = setup({ platform: 'linux', sample: true });
    expect(await publishGate(place, sample.io)).toBe(0);
    expect(sample.calls[0]?.command[0]).toBe(process.execPath);
  });

  it("keeps the outer run's variables from the checks", async () => {
    const env = { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: 's', GATE_RESULT: 'r', HOME: '/h' };
    const { io, calls } = setup({ env });
    await publishGate(testStore().place, io);
    expect(calls[0]?.env).toEqual({ HOME: '/h', PUBLICATION: expect.any(String) });
  });

  it("stops before the browser checks in G-SELF's patch runs, once another check failed", async () => {
    const env = { [STOP_AT_FIRST_FAILURE]: '1' };
    const failing = setup({ env }, [1]);
    expect(await publishGate(testStore().place, failing.io)).toBe(1);
    expect(failing.calls.map((c) => c.command.slice(-2))).toEqual([['--except', BROWSER_GATES]]);
    const passing = setup({ env });
    expect(await publishGate(testStore().place, passing.io)).toBe(0);
    expect(passing.calls.map((c) => c.command.slice(-2))).toEqual([
      ['--except', BROWSER_GATES],
      ['--only', BROWSER_GATES],
    ]);
  });
});

describe('localOnly', () => {
  // A refused connection is EPERM. Without a network it would be another error, or a timeout.
  const PROBE = `
    const { createServer, connect } = require('node:net');
    const tried = (port, host) => new Promise((done) => connect(port, host)
      .on('connect', () => done('reached')).on('error', (e) => done(e.code)));
    const sent = () => new Promise((done) => {
      const socket = require('node:dgram').createSocket('udp4').on('error', () => {});
      socket.send('x', 53, '192.0.2.1', (e) => { socket.close(); done(e ? e.code : 'sent'); });
    });
    const server = createServer((s) => s.end()).listen(0, '127.0.0.1', async () => {
      const own = await tried(server.address().port, '127.0.0.1');
      console.log(own, await tried(80, '192.0.2.1'), await tried(443, '192.0.2.1'), await sent());
      process.exit();
    });`;

  it('reaches this machine and nothing else, or refuses to run', () => {
    if (process.platform !== 'darwin') {
      expect(() => localOnly(process.platform, '/tmp')).toThrow('no way to deny the network');
      return;
    }
    const [command = '', ...args] = localOnly('darwin', realpathSync(tmpdir()));
    const out = spawnSync(command, [...args, process.execPath, '-e', PROBE], { encoding: 'utf8' });
    expect(out.stdout.trim()).toBe('reached EPERM EPERM EPERM');
  });
});

describe('installTools', () => {
  it('fetches Chromium alone, then gitleaks, and leaves no scratch folder', async () => {
    const calls: string[][] = [];
    let removed = 0;
    const gitleaks = async () => ({ binary: 'g', remove: () => void removed++ });
    const run = (_: string, __: string, args: string[]) => calls.push(args) * 0;
    await installTools(testStore().store, () => {}, run, gitleaks);
    expect(calls.map((args) => args.at(-1))).toEqual(['chromium']);
    expect(removed).toBe(1);
  });

  it('stops when Chromium cannot be fetched', async () => {
    const none = async () => ({ binary: 'g', remove: () => {} });
    await expect(
      installTools(
        testStore().store,
        () => {},
        () => 1,
        none,
      ),
    ).rejects.toThrow('Chromium could not be installed.');
  });
});

describe('the commands it starts', () => {
  it('give their exit status, and 1 when they never started', () => {
    expect(runCommand([process.execPath, '-e', 'process.exit(3)'], ROOT, process.env)).toBe(3);
    expect(runCommand(['no-such-command'], ROOT, process.env)).toBe(1);
  });

  it('gateIn runs publish-gate.ts in the copy', () => {
    expect(gateIn(ROOT, '/nowhere', process.env)).toBe(1);
  });
});

describe('the publish profile', () => {
  it('holds the checks of §6.1, and blocks on every one', () => {
    expect([...publishGates].sort()).toEqual(
      [
        'G-A11Y',
        'G-CANARY',
        'G-CANDIDATE',
        'G-FIT',
        'G-HTML',
        'G-JS',
        'G-LH',
        'G-LINK',
        'G-MOCK',
        'G-REDACT',
        'G-SECRETS',
      ].sort(),
    );
    for (const m of manifests.filter((x) => publishGates.includes(x.id)))
      expect(m.blocking).toBe(true);
  });

  it('plants the canary first, since that leaves another site in dist/', () => {
    const exclusive = manifests.filter((m) => m.exclusive && m.profiles.includes('publish'));
    expect(exclusive.map((m) => m.id)).toEqual(['G-CANARY', 'G-LH']);
    expect(exclusive[0]?.needs).toBeUndefined();
    for (const m of manifests.filter((x) => publishGates.includes(x.id) && x.id !== 'G-CANARY'))
      if (m.id !== 'G-MOCK' && m.id !== 'G-SECRETS') expect(m.needs, m.id).toEqual(['build']);
  });

  it('checks the rehearsed site where an engineering run builds one', () => {
    const step = loadSharedSteps(join(ROOT, 'gates/gauntlet/shared')).get('build');
    const run = (profile: string, place: string) => {
      const root = gitRepo({ 'dist/stale.html': 'x', 'package.json': '{}' });
      const env = {
        ...process.env,
        GAUNTLET_PROFILE: profile,
        PUBLICATION: place,
        PATH: '/bin:/usr/bin',
      };
      const out = spawnSync('sh', ['-c', String(step?.run[0])], {
        cwd: root,
        env,
        encoding: 'utf8',
      });
      return { root, out };
    };
    const { place } = testStore();
    const { root, out } = run('publish', place);
    expect(out.status, out.stderr).toBe(0);
    expect(existsSync(join(root, 'dist/stale.html'))).toBe(false);
    expect(readFileSync(join(root, 'dist/index.html'))).toEqual(
      readFileSync(join(place, 'rehearsal/index.html')),
    );
    // Without pnpm on the path, the engineering build can't start: it was asked for.
    expect(run('pr', place).out.stderr).toMatch(/pnpm/);
  });

  it('has a self-test patch for each check only it runs', () => {
    const own = manifests.filter((m) => m.profiles.every((p) => p === 'publish')).map((m) => m.id);
    expect(own).toEqual(['G-CANARY', 'G-CANDIDATE']);
    const patches = readdirSync(join(ROOT, 'gates/selftest'));
    for (const id of own) {
      const prefix = `G-PUBLISH--${id.slice(2).toLowerCase()}-`;
      expect(
        patches.some((p) => p.startsWith(prefix)),
        prefix,
      ).toBe(true);
    }
  });
});

describe('sampleGate', () => {
  function sample(status: number, build = 0) {
    const reports = {
      status: status === 0 ? 'pass' : 'fail',
      counts: { pass: 10, fail: status, skip: 0 },
    };
    const root = ROOT;
    const resultFile = join(testStore().store, 'result.json');
    const said: string[] = [];
    let seen: { copy: string; place: string; documents: string[] } | undefined;
    const code = sampleGate({
      root,
      resultFile,
      reports: join(resultFile, '..', 'reports'),
      env: {},
      write: (text) => void said.push(text),
      build: (_copy, place) => {
        mkdirSync(join(place, 'rehearsal'));
        return build;
      },
      gate: (copy, place) => {
        seen = { copy, place, documents: readdirSync(join(place, 'documents')) };
        mkdirSync(join(copy, 'reports/gates'), { recursive: true });
        writeFileSync(join(copy, 'reports/gauntlet.json'), JSON.stringify(reports));
        return status;
      },
    });
    return {
      code,
      seen,
      said: said.join(''),
      result: JSON.parse(readFileSync(resultFile, 'utf8')),
      resultFile,
    };
  }

  it('rehearses the sample site in a clean copy, runs the gate there and keeps its reports', () => {
    const { code, seen, result, resultFile } = sample(0);
    expect(code).toBe(0);
    expect(result).toMatchObject({
      value: '10 of 10 checks passed on the sample site',
      problems: [],
    });
    expect(seen?.documents).toEqual(['log', 'posts', 'site.json', 'work']);
    expect(seen?.copy).not.toBe(ROOT);
    expect(existsSync(seen?.copy as string)).toBe(false);
    expect(existsSync(seen?.place as string)).toBe(false);
    expect(existsSync(join(resultFile, '..', 'reports/gauntlet.json'))).toBe(true);
  });

  it('fails when a check fails, naming where its reports are', () => {
    const { code, result } = sample(1);
    expect(code).toBe(1);
    expect(result.value).toBe('10 of 11 checks passed on the sample site');
    expect(result.problems).toEqual(['The publication gate failed: see reports/publish/.']);
  });

  it('fails when the sample site cannot be rehearsed', () => {
    const { code, seen, result, said } = sample(0, 1);
    expect(code).toBe(1);
    expect(seen).toBeUndefined();
    expect(result.problems).toEqual(['The site did not build: block 1 goes no further']);
    expect(said).toContain('publish: FAIL.');
  });
});

describe('on the command line', () => {
  const run = (script: string, args: string[], cwd: string) =>
    spawnSync(process.execPath, [join(ROOT, 'gates/scripts', script), ...args], {
      cwd,
      env: { ...process.env, GATE_RESULT: '' },
      encoding: 'utf8',
    });

  it('publish-gate.ts exits 2 on a wrong command and 1 on a folder it cannot check', () => {
    for (const args of [[], ['a', 'b'], ['--sample'], ['--other', 'a']]) {
      const out = run('publish-gate.ts', args, ROOT);
      expect([out.status, out.stdout]).toEqual([2, expect.stringContaining('usage:')]);
    }
    for (const args of [['/nowhere'], ['/nowhere', '--sample']]) {
      const out = run('publish-gate.ts', args, ROOT);
      expect([out.status, out.stdout]).toEqual([1, expect.stringContaining('FAIL. /nowhere')]);
    }
  });

  it('publish-sample.ts fails where there is no repository to copy', () => {
    const out = run('publish-sample.ts', [], testStore().store);
    expect([out.status, out.stdout]).toEqual([1, expect.stringContaining('publish: FAIL.')]);
  });
});
