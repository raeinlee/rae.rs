// The real terminal (ADR-0153): approvals are typed at one, never piped in.

import { spawnSync } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import { run, terminalIo } from '../src/terminal.ts';
import { ACCEPTED_0, AUTHORIZED_0, putCandidate, signerHome, temporaryFolder } from './support.ts';

/** Streams that pass for a terminal, or for a pipe. */
function terminal(input = true, output = true) {
  const stdin = Object.assign(new PassThrough(), { isTTY: input });
  const stdout = Object.assign(new PassThrough(), { isTTY: output });
  let screen = '';
  stdout.on('data', (chunk) => {
    screen += chunk;
  });
  return { proc: { stdin, stdout, argv: ['node', 'vpw-sign'], exitCode: 9 }, screen: () => screen };
}

describe('asking', () => {
  it('shows the question and gives back the line typed', async () => {
    const { proc, screen } = terminal();
    const answer = terminalIo(proc).ask('Height? ');
    proc.stdin.write('12 \n');
    expect(await answer).toBe('12 ');
    // Nothing keeps waiting for input, so the program can end.
    expect(proc.stdin.isPaused()).toBe(true);
    expect(screen()).toContain('Height? ');
    const next = terminalIo(proc).ask('Again? ');
    proc.stdin.write('x\n');
    expect(await next).toBe('x');
  });

  it('refuses when either side is not a terminal', async () => {
    for (const sides of [
      [false, true],
      [true, false],
    ] as const) {
      const { proc, screen } = terminal(...sides);
      proc.stdin.write('12\n');
      await expect(terminalIo(proc).ask('Height? ')).rejects.toThrow(
        new Error('An approval is typed at a terminal, never piped'),
      );
      expect(screen()).toBe('');
    }
  });

  it('takes a closed terminal as no answer', async () => {
    const { proc } = terminal();
    const answer = terminalIo(proc).ask('Height? ');
    proc.stdin.end();
    await expect(answer).rejects.toThrow(new Error('The terminal closed before an answer'));
  });
});

describe('the rest of the world', () => {
  it('prints lines, tells the time in seconds and makes seeds with @noble', () => {
    const { proc, screen } = terminal();
    const io = terminalIo(proc);
    io.print('one');
    io.print('two');
    expect(screen()).toBe('one\ntwo\n');
    const now = Date.now() / 1000;
    expect(Number.isInteger(io.now())).toBe(true);
    expect(Math.abs(io.now() - now)).toBeLessThan(5);
    // Named, never called: no test makes a key (whitepaper §2.4).
    expect(io.newSeed).toBe(ed25519.utils.randomSecretKey);
  });

  it('runs the command it is given and sets the exit status', async () => {
    const { proc, screen } = terminal();
    await run(proc);
    expect(proc.exitCode).toBe(2);
    expect(screen()).toContain('Usage:');
    proc.argv.push('init', '--home', '/nowhere');
    await run(proc);
    expect(proc.exitCode).toBe(1);
    expect(screen()).toContain('Stopped. /nowhere: is missing');
  });
});

describe('the program', () => {
  it('runs, and signs nothing that is approved through a pipe', () => {
    const home = signerHome(AUTHORIZED_0, ACCEPTED_0);
    const exchange = temporaryFolder();
    putCandidate(exchange);
    const program = fileURLToPath(new URL('../vpw-sign.ts', import.meta.url));
    const args = [program, 'authorize', '--home', home, '--exchange', exchange];
    const out = spawnSync(process.execPath, args, { input: '1\n', encoding: 'utf8' });
    expect(out.stdout).toContain('Block      1\n');
    expect(out.stdout).toContain('Stopped. An approval is typed at a terminal, never piped');
    expect(out.status).toBe(1);
  });
});
