// Whether a commit's gauntlet is green (whitepaper §4.6.4, R-PUB-06, R-CRY-19, ADR-0154): half of
// being eligible. The other half, being reachable from master, is extract.ts's. It asks GitHub's
// public API, without credentials. Only a complete answer in which every run of the check succeeded
// passes: anything else is an error, and "not eligible" and "could not be checked" are told apart.

/** The public code repository (§2.5). */
const REPOSITORY = 'raeinlee/rae.rs';
export const CODE_REMOTE = `https://github.com/${REPOSITORY}.git`;
/** The one required check (§6.1), and the only app whose word counts: anyone's app can use the name. */
const CHECK = 'gauntlet';
const APP = 'github-actions';
/** GitHub's most for one page. A commit with more runs than this can't be judged. */
const PAGE = 100;
const TIMEOUT_MS = 15_000;

/** The commit was checked, and may not be adopted. */
export class NotEligible extends Error {}

const unchecked = (sha: string, why: string) =>
  new Error(`The gauntlet of ${sha} could not be checked: ${why}`);

interface Run {
  name: unknown;
  head_sha: unknown;
  status: unknown;
  conclusion: unknown;
  app: { slug: unknown } | null;
}

/** The runs in GitHub's answer, if it is whole and about this commit. */
function runsIn(sha: string, answer: unknown): Run[] {
  const { total_count, check_runs } = (answer ?? {}) as Record<string, unknown>;
  if (!Array.isArray(check_runs) || check_runs.length !== total_count) {
    throw unchecked(sha, "GitHub's answer is not the whole list of runs");
  }
  if (check_runs.some((run) => run?.head_sha !== sha)) {
    throw unchecked(sha, "GitHub's answer is about something else");
  }
  return check_runs;
}

/**
 * Throws unless GitHub's `answer` says that the check of `sha` succeeded. The same commit can have
 * several runs (a push, the daily run), each given as its latest rerun: all of them must be green.
 */
export function requireSuccess(sha: string, answer: unknown): void {
  const runs = runsIn(sha, answer).filter(({ name, app }) => name === CHECK && app?.slug === APP);
  if (runs.length === 0) throw new NotEligible(`${sha} is not eligible: it has no gauntlet check`);
  const bad = runs.find((run) => run.status !== 'completed' || run.conclusion !== 'success');
  if (bad) {
    const { status, conclusion } = bad;
    throw new NotEligible(
      `${sha} is not eligible: its gauntlet is ${status === 'completed' ? conclusion : status}`,
    );
  }
}

type Get = (url: string, init: RequestInit) => Promise<Response>;

/** GitHub's answer about the check of `sha`. */
export async function askGitHub(sha: string, get: Get = fetch): Promise<unknown> {
  const query = `check_name=${CHECK}&filter=latest&per_page=${PAGE}`;
  const url = `https://api.github.com/repos/${REPOSITORY}/commits/${sha}/check-runs?${query}`;
  try {
    const response = await get(url, {
      headers: { Accept: 'application/vnd.github+json' },
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status !== 200) throw new Error(`GitHub answered ${response.status}`);
    return await response.json();
  } catch (error) {
    throw unchecked(sha, (error as Error).message);
  }
}

/** Throws unless the gauntlet of `sha` is green on GitHub. */
export const requireGreen = async (sha: string, get?: Get): Promise<void> =>
  requireSuccess(sha, await askGitHub(sha, get));
