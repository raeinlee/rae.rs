// Whether a commit may be adopted (whitepaper §4.6.4, R-PUB-06, R-CRY-19, ADR-0154): its `gauntlet`
// check, as GitHub's public API gives it. Every answer here is made up: nothing contacts GitHub.

import { describe, expect, it } from 'vitest';
import {
  askGitHub,
  NotEligible,
  requireGreen,
  requireSuccess,
} from '../../../scripts/publish/eligibility.ts';

const SHA = 'c'.repeat(40);
const run = (change: object = {}) => ({
  name: 'gauntlet',
  head_sha: SHA,
  status: 'completed',
  conclusion: 'success',
  app: { slug: 'github-actions' },
  ...change,
});
const answer = (...runs: unknown[]) => ({ total_count: runs.length, check_runs: runs });

describe('a commit whose gauntlet is green', () => {
  it.each([
    ['once', answer(run())],
    ['in every run, a daily one included', answer(run(), run())],
    ["beside another app's check of the same name", answer(run(), run({ app: { slug: 'x' } }))],
  ])('passes: %s', (_, given) => {
    expect(() => requireSuccess(SHA, given)).not.toThrow();
  });
});

describe('a commit that is not eligible', () => {
  it.each<[string, object]>([
    ['it has no check', answer()],
    ['the check is another one', answer(run({ name: 'gauntlet-2' }))],
    ['the check is not from GitHub Actions', answer(run({ app: { slug: 'x' } }))],
    ['the check names no app', answer(run({ app: null }))],
    ['it is still running', answer(run({ status: 'in_progress', conclusion: null }))],
    ['a rerun is waiting', answer(run(), run({ status: 'queued', conclusion: null }))],
    ['it failed', answer(run({ conclusion: 'failure' }))],
    ['one run of two failed', answer(run(), run({ conclusion: 'failure' }))],
    ['it was skipped', answer(run({ conclusion: 'skipped' }))],
    ['it was neutral', answer(run({ conclusion: 'neutral' }))],
    ['it was cancelled', answer(run({ conclusion: 'cancelled' }))],
    ['it is unfinished yet says success', answer(run({ status: 'in_progress' }))],
  ])('%s', (_, given) => {
    expect(() => requireSuccess(SHA, given)).toThrow(NotEligible);
  });
});

describe('an answer that settles nothing', () => {
  it.each<[string, unknown]>([
    ['is not an object', null],
    ['has no list', { total_count: 0 }],
    ['has no count', { check_runs: [run()] }],
    ['leaves some runs out', { total_count: 2, check_runs: [run()] }],
    ['is about another commit', answer(run({ head_sha: 'd'.repeat(40) }))],
    ['holds something else than runs', answer(null)],
  ])('is never a pass: it %s', (_, given) => {
    let error: unknown;
    try {
      requireSuccess(SHA, given);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NotEligible);
    expect((error as Error).message).toContain('could not be checked');
  });
});

describe('asking GitHub', () => {
  const answering = (status: number, body: string) => {
    const asked: { url: string; init: RequestInit }[] = [];
    const get = async (url: string, init: RequestInit) => {
      asked.push({ url, init });
      return new Response(body, { status });
    };
    return { get, asked };
  };

  it("asks the public API for that commit's check, without credentials or redirects", async () => {
    const { get, asked } = answering(200, JSON.stringify(answer(run())));
    await requireGreen(SHA, get);
    expect(asked).toHaveLength(1);
    const [{ url, init } = { url: '', init: {} as RequestInit }] = asked;
    expect(url).toBe(
      `https://api.github.com/repos/raeinlee/rae.rs/commits/${SHA}/check-runs?check_name=gauntlet&filter=latest&per_page=100`,
    );
    expect(Object.keys(init.headers as object)).toEqual(['Accept']);
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ['a rate limit', 403, '{}'],
    ['too many requests', 429, '{}'],
    ['an unknown commit', 422, '{}'],
    ['a server error that says success', 500, JSON.stringify(answer(run()))],
    ['an answer that is not JSON', 200, '<html>'],
  ])('could not check on %s', async (_, status, body) => {
    await expect(requireGreen(SHA, answering(status, body).get)).rejects.toThrow(
      /could not be checked/,
    );
  });

  it('could not check when GitHub is unreachable', async () => {
    const unreachable = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(askGitHub(SHA, unreachable)).rejects.toThrow(/could not be checked.*fetch failed/);
  });

  it('passes on the verdict', async () => {
    const { get } = answering(200, JSON.stringify(answer(run({ conclusion: 'failure' }))));
    await expect(requireGreen(SHA, get)).rejects.toThrow(NotEligible);
  });
});
