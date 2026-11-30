import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentSignature, humanGate, isHumanOwned } from '../scripts/human.ts';
import { gitRepo } from './git-repo.ts';

const OWNER = 'Repo Owner <owner@example.com>';
const CLAUDE_TRAILER = 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>';

describe('isHumanOwned', () => {
  it.each([
    'src/content/posts/hello.md',
    'src/content/site.yml',
    'src/content/work/a.md',
    'src/content/_mockery/a.md',
    'ledger/genesis.txt',
  ])('%s is human-owned', (path) => {
    expect(isHumanOwned(path)).toBe(true);
  });

  it.each([
    'src/content/_mock/site.yml',
    'src/content/_mock/posts/a.md',
    'src/contents/a.md',
    'src/lib/content/site.ts',
    'ledger/chain.json',
    'ledger/genesis.txt.bak',
    'docs/content/a.md',
  ])('%s is not human-owned', (path) => {
    expect(isHumanOwned(path)).toBe(false);
  });
});

describe('agentSignature', () => {
  const commit = (message: string, author = OWNER, committer = OWNER) => ({
    author,
    committer,
    message,
  });

  it('passes the owner’s own commit', () => {
    expect(agentSignature(commit('Write the first post\n'))).toBeNull();
  });

  it('passes a commit co-authored by another person', () => {
    expect(
      agentSignature(commit('Pair on a post\n\nCo-authored-by: A Friend <friend@example.com>\n')),
    ).toBeNull();
  });

  it.each([
    CLAUDE_TRAILER,
    'co-authored-by: claude <noreply@anthropic.com>',
    'CO-AUTHORED-BY: Someone <someone@anthropic.com>',
    'Co-authored-by: Copilot <175728472+Copilot@users.noreply.github.com>',
    'Co-authored-by: Cursor Agent <cursoragent@cursor.com>',
    'Co-authored-by: devin-ai-integration[bot] <158243242+devin-ai-integration[bot]@users.noreply.github.com>',
    'Co-authored-by: Codex <codex@openai.com>',
    'Co-authored-by: Gemini <gemini@google.com>',
    'Co-authored-by: aider (gpt) <noreply@aider.chat>',
  ])('flags the trailer %s', (trailer) => {
    const reason = agentSignature(commit(`Change\n\n${trailer}\n`));
    expect(reason).toContain(trailer.slice(trailer.indexOf(':') + 1).trim());
  });

  it('flags a "Generated with Claude Code" line', () => {
    const message = 'Change\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n';
    expect(agentSignature(commit(message))).toContain('Generated with');
  });

  it('flags an agent author', () => {
    expect(agentSignature(commit('Change\n', 'Claude <noreply@anthropic.com>'))).toContain(
      'author',
    );
  });

  it('flags a bot committer', () => {
    const bot = 'dependabot[bot] <49699333+dependabot[bot]@users.noreply.github.com>';
    expect(agentSignature(commit('Change\n', OWNER, bot))).toContain('committer');
  });

  it('does not flag the GitHub merge committer', () => {
    expect(
      agentSignature(commit('Merge abc into def\n', OWNER, 'GitHub <noreply@github.com>')),
    ).toBeNull();
  });
});

/** A repo whose master has one owner commit, with a branch `pr` checked out on top of it. */
function prRepo(files: Record<string, string> = {}) {
  const root = gitRepo({
    'src/content/_mock/site.yml': 'mock: true\n',
    'src/content/site.yml': 'owner copy\n',
    'ledger/genesis.txt': 'genesis\n',
    'src/lib/a.ts': 'export const a = 1;\n',
    ...files,
  });
  const git = (args: string[], identity = OWNER) => {
    const [name, email] = identity.replace('>', '').split(' <');
    return execFileSync('git', ['-c', `user.name=${name}`, '-c', `user.email=${email}`, ...args], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
  };
  git(['commit', '-qm', 'base']);
  git(['branch', '-M', 'master']);
  git(['checkout', '-qb', 'pr']);
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  /** Writes the files (null deletes) and commits them, by the owner or signed by an agent. */
  const commit = (change: Record<string, string | null>, signed: boolean) => {
    for (const [path, text] of Object.entries(change)) {
      if (text === null) rmSync(join(root, path));
      else put(path, text);
    }
    git(['add', '-A']);
    git(['commit', '-qm', signed ? `Agent change\n\n${CLAUDE_TRAILER}` : 'Owner change']);
    return git(['rev-parse', 'HEAD']);
  };
  const run = (env: NodeJS.ProcessEnv = {}) => {
    const out: string[] = [];
    const resultFile = join(root, '.git', 'result.json');
    const code = humanGate({ root, env, resultFile, write: (t) => out.push(t) });
    return { code, out: out.join(''), result: JSON.parse(readFileSync(resultFile, 'utf8')) };
  };
  return { root, git, put, commit, run };
}

describe('humanGate', () => {
  it('fails an agent-signed commit that adds a post, naming the commit and the file', () => {
    const repo = prRepo();
    const sha = repo.commit({ 'src/content/posts/hello.md': '---\nmock: true\n---\n' }, true);
    const { code, out, result } = repo.run();
    expect(code).toBe(1);
    expect(out).toContain('human: FAIL.');
    expect(out).toContain(sha.slice(0, 7));
    expect(out).toContain('src/content/posts/hello.md');
    expect(result.problems).toHaveLength(1);
    expect(result.flagged).toEqual([sha]);
  });

  it.each([
    ['edits the owner’s site copy', { 'src/content/site.yml': 'rewritten\n' }],
    ['deletes the owner’s site copy', { 'src/content/site.yml': null }],
    ['edits the genesis message', { 'ledger/genesis.txt': 'polished\n' }],
  ])('fails an agent-signed commit that %s', (_name, change) => {
    const repo = prRepo();
    repo.commit(change, true);
    expect(repo.run().code).toBe(1);
  });

  it('fails an agent-signed rename into real content, and one out of it', () => {
    const into = prRepo({ 'src/content/_mock/a.md': 'mock: true\n' });
    mkdirSync(join(into.root, 'src/content/posts'));
    into.git(['mv', 'src/content/_mock/a.md', 'src/content/posts/a.md']);
    into.git(['commit', '-qm', `Move\n\n${CLAUDE_TRAILER}`]);
    expect(into.run().result.problems.join()).toContain('src/content/posts/a.md');

    const out = prRepo({ 'src/content/posts/a.md': 'owner post\n' });
    mkdirSync(join(out.root, 'src/content/_mock'), { recursive: true });
    out.git(['mv', 'src/content/posts/a.md', 'src/content/_mock/a.md']);
    out.git(['commit', '-qm', `Move\n\n${CLAUDE_TRAILER}`]);
    expect(out.run().code).toBe(1);
  });

  it('passes the owner’s commits to real content', () => {
    const repo = prRepo();
    repo.commit(
      { 'src/content/posts/hello.md': 'my post\n', 'ledger/genesis.txt': 'mine\n' },
      false,
    );
    const { code, out, result } = repo.run();
    expect(code).toBe(0);
    expect(out).toContain('human: PASS.');
    expect(result.problems).toEqual([]);
    expect(result.value).toBe('1 commit checked, 0 agent-signed');
  });

  it('passes agent-signed commits to mock content and code', () => {
    const repo = prRepo();
    repo.commit({ 'src/content/_mock/posts/a.md': 'mock: true\n' }, true);
    repo.commit({ 'src/lib/a.ts': 'export const a = 2;\n' }, true);
    const { code, result } = repo.run();
    expect(code).toBe(0);
    expect(result.value).toBe('2 commits checked, 2 agent-signed');
  });

  it('ignores commits that are already on the base', () => {
    const repo = prRepo();
    repo.git(['checkout', '-q', 'master']);
    repo.commit({ 'src/content/site.yml': 'old agent edit\n' }, true);
    repo.git(['checkout', '-q', 'pr']);
    repo.git(['rebase', '-q', 'master']);
    repo.commit({ 'src/lib/a.ts': 'export const a = 3;\n' }, true);
    expect(repo.run().code).toBe(0);
  });

  it('uses the base commit from the pull request event', () => {
    const repo = prRepo();
    repo.commit({ 'src/content/posts/a.md': 'agent\n' }, true);
    const base = repo.commit({ 'src/lib/a.ts': 'export const a = 4;\n' }, false);
    repo.commit({ 'src/lib/a.ts': 'export const a = 5;\n' }, true);
    const event = join(repo.root, '.git', 'event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { labels: [], base: { sha: base } } }));
    expect(repo.run({ GITHUB_EVENT_PATH: event }).code).toBe(0);
    expect(repo.run().code).toBe(1);
  });

  it('passes an agent-signed merge that only brings in the owner’s content', () => {
    const repo = prRepo();
    repo.commit({ 'src/lib/a.ts': 'export const a = 6;\n' }, true);
    repo.git(['checkout', '-q', 'master']);
    repo.commit({ 'src/content/posts/owner.md': 'owner post\n' }, false);
    repo.git(['checkout', '-q', 'pr']);
    repo.git(['merge', '-q', '-m', `Merge master\n\n${CLAUDE_TRAILER}`, 'master']);
    const base = repo.git(['rev-parse', 'pr~1']);
    const event = join(repo.root, '.git', 'event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { base: { sha: base } } }));
    expect(repo.run({ GITHUB_EVENT_PATH: event }).code).toBe(0);
  });

  it('fails an agent-signed merge that changes real content while merging', () => {
    const repo = prRepo();
    repo.git(['checkout', '-q', 'master']);
    repo.commit({ 'src/lib/a.ts': 'export const a = 7;\n' }, false);
    repo.git(['checkout', '-q', 'pr']);
    repo.git(['merge', '-q', '--no-commit', 'master']);
    repo.put('src/content/site.yml', 'slipped in\n');
    repo.git(['add', '-A']);
    repo.git(['commit', '-qm', `Merge master\n\n${CLAUDE_TRAILER}`]);
    const event = join(repo.root, '.git', 'event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { base: { sha: 'HEAD~1' } } }));
    const { code, out } = repo.run({ GITHUB_EVENT_PATH: event });
    expect(code).toBe(1);
    expect(out).toContain('src/content/site.yml');
  });

  it('passes on master itself, where there are no new commits', () => {
    const repo = prRepo();
    repo.git(['checkout', '-q', 'master']);
    const { code, result } = repo.run();
    expect(code).toBe(0);
    expect(result.value).toBe('0 commits checked, 0 agent-signed');
  });

  it('fails when there is no base to compare with', () => {
    const root = gitRepo({ 'a.txt': 'a' });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'a'], {
      cwd: root,
    });
    execFileSync('git', ['branch', '-M', 'not-master'], { cwd: root });
    const out: string[] = [];
    const code = humanGate({ root, env: {}, resultFile: undefined, write: (t) => out.push(t) });
    expect(code).toBe(1);
    expect(out.join('')).toContain('no base');
  });

  it('fails when the base from the event does not exist', () => {
    const repo = prRepo();
    const event = join(repo.root, '.git', 'event.json');
    writeFileSync(event, JSON.stringify({ pull_request: { base: { sha: 'f'.repeat(40) } } }));
    expect(repo.run({ GITHUB_EVENT_PATH: event }).code).toBe(1);
  });
});

describe('human.ts, run directly', () => {
  const script = join(import.meta.dirname, '..', 'scripts', 'human.ts');

  it('fails outside a git repository, and writes its result', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'gate-cli-'));
    const resultFile = join(cwd, 'result.json');
    const run = spawnSync(process.execPath, [script], {
      cwd,
      env: { ...process.env, GATE_RESULT: resultFile, GITHUB_EVENT_PATH: '' },
      encoding: 'utf8',
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('human: FAIL.');
    expect(JSON.parse(readFileSync(resultFile, 'utf8')).problems.length).toBeGreaterThan(0);
  });
});
