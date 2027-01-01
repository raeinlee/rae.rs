// What publishing says about newer versions (whitepaper §4.6.4, R-PUB-06, ADR-0154): the newest
// eligible commit of master after the adopted one. For information only: nothing here adopts it, and
// a failure is a line of text, never an error. It may use the network and never opens the content.

import { NotEligible } from './eligibility.ts';
import { commitsSince, fetchMaster } from './extract.ts';

/** How many commits are looked at: GitHub answers 60 questions an hour without a login. */
const MOST = 10;
const FETCH_TIMEOUT_MS = 30_000;

/** The line to print for the adopted `code`, in the extract `home`, or undefined with no news. */
export async function newerVersion(
  home: string,
  code: string,
  green: (sha: string) => Promise<void>,
): Promise<string | undefined> {
  try {
    fetchMaster(home, FETCH_TIMEOUT_MS);
    const commits = commitsSince(home, code).slice(0, MOST);
    if (commits.length === 0) return undefined;
    const sha = await newestGreen(commits, green);
    return sha === undefined
      ? `master has newer commits, but none of the ${commits.length} newest is eligible.`
      : `A newer eligible version: ${sha}. It is not used until you adopt it.`;
  } catch (error) {
    return `Newer versions could not be looked for: ${(error as Error).message.trim()}`;
  }
}

async function newestGreen(
  commits: string[],
  green: (sha: string) => Promise<void>,
): Promise<string | undefined> {
  for (const sha of commits) {
    try {
      await green(sha);
      return sha;
    } catch (error) {
      if (!(error instanceof NotEligible)) throw error;
    }
  }
  return undefined;
}
