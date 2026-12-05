// The one-time refresh of G-VIS's baselines (ADR-0066): the gate-change PR that brings ADR-0066
// may replace them, and no PR after it can.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BASELINES, REFRESH_ADR, refreshAllowed } from '../scripts/baseline-refresh.ts';
import { labelGate } from '../scripts/labels.ts';
import { snapshotGate } from '../scripts/snapshots.ts';
import { gitRepo } from './git-repo.ts';

const OLD = `${BASELINES}index-light-375-e2e-chromium-linux.png`;
const NEW = `${BASELINES}index-dark-375-e2e-chromium-linux.png`;

/**
 * A PR whose base holds one baseline, and ADR-0066 when `adrInBase`; the PR replaces the baseline
 * and, unless `bringsAdr` is false, adds ADR-0066.
 */
function pr(
  labels: string[],
  adrInBase: boolean,
  extra: Record<string, string> = {},
  bringsAdr = true,
) {
  const root = gitRepo({ [OLD]: 'old', ...(adrInBase ? { [REFRESH_ADR]: 'adr' } : {}) });
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  rmSync(join(root, OLD));
  const adr = bringsAdr || adrInBase ? { [REFRESH_ADR]: 'adr' } : {};
  for (const [path, text] of Object.entries({ [NEW]: 'new', ...adr, ...extra })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git('add', '-A');
  git('commit', '-qm', 'change');
  const event = join(root, '.event.json');
  const pull_request = { labels: labels.map((name) => ({ name })), body: '', base: { sha: base } };
  writeFileSync(event, JSON.stringify({ pull_request }));
  const io = (resultFile: string) => ({
    root,
    env: { GITHUB_EVENT_PATH: event },
    resultFile: join(root, resultFile),
    write: () => {},
  });
  const read = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'));
  return {
    root,
    base,
    labels: () => ({ code: labelGate(io('.labels.json')), result: read('.labels.json') }),
    visual: () => ({
      code: snapshotGate('visual', io('.visual.json')),
      result: read('.visual.json'),
    }),
  };
}

describe('refreshAllowed', () => {
  it('allows the refresh only in the change that brings ADR-0066: its base lacks it, HEAD has it', () => {
    const before = pr(['gate-change'], false);
    expect(refreshAllowed(before.root, before.base)).toBe(true);
    expect(refreshAllowed(before.root, null)).toBe(false);
    expect(refreshAllowed(before.root, 'f'.repeat(40))).toBe(false);
    const after = pr(['gate-change'], true);
    expect(refreshAllowed(after.root, after.base)).toBe(false);
    const other = pr(['gate-change'], false, {}, false);
    expect(refreshAllowed(other.root, other.base)).toBe(false);
  });
});

describe('the one-time refresh, in the label and snapshot rules', () => {
  it('lets the gate-change PR that brings ADR-0066 replace the G-VIS baselines', () => {
    const p = pr(['gate-change'], false);
    expect(p.labels().code).toBe(0);
    const visual = p.visual();
    expect(visual.code).toBe(0);
    expect(visual.result.value).toBe(
      '1 visual baseline replaced in the one-time refresh (ADR-0066)',
    );
  });

  it('still fails anything else outside the gate-change scope in that PR', () => {
    const p = pr(['gate-change'], false, { 'tests/e2e/visual.spec.ts': 'x' });
    expect(p.labels().result.problems).toEqual([
      expect.stringMatching(/^tests\/e2e\/visual\.spec\.ts: a "gate-change" PR may only change/),
    ]);
  });

  it('is gone once ADR-0066 is on the base: a later gate-change PR may not touch baselines', () => {
    const p = pr(['gate-change'], true);
    expect(p.labels().code).toBe(1);
    expect(p.visual().code).toBe(1);
  });

  it('applies in G-SELF runs too, which see no labels, so its control run of G-VIS passes', () => {
    expect(pr([], false).visual().code).toBe(0);
  });

  it('never applies to a change that does not bring ADR-0066', () => {
    expect(pr(['gate-change'], false, {}, false).visual().code).toBe(1);
    expect(pr(['gate-change'], false, {}, false).labels().code).toBe(1);
  });
});
