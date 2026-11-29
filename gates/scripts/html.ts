// G-HTML: HTML validity. Owner-controlled (whitepaper §2.4, §6.1; ADR-0011).
//
//   node gates/scripts/html.ts      writes $GATE_RESULT
//
// Validates every HTML file in dist/ with html-validate, using only gates/htmlvalidate.json:
// a static config loader never reads .htmlvalidate.json files elsewhere. Every message counts,
// warnings included. html-validate directives in a page (<!-- [html-validate-disable-next] -->
// and the like) would switch rules off, so the gate blanks them before validating and reports
// each one as a problem.

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ConfigData, HtmlValidate, StaticConfigLoader } from 'html-validate';
import { pageRoutes } from './routes.ts';

export const HTML_CONFIG = 'gates/htmlvalidate.json';

export interface Finding {
  /** Repo-relative, with forward slashes. */
  file: string;
  line: number;
  column: number;
  rule: string;
  message: string;
}

/** An html-validate directive comment, with or without brackets (ADR-0005 §3). */
const DIRECTIVE = /<!--\s*\[?\s*html-validate-[\s\S]*?-->/gi;

function lineAndColumn(text: string, index: number): { line: number; column: number } {
  const before = text.slice(0, index).split('\n');
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
}

/** Each html-validate directive in a page. */
export function directiveFindings(file: string, html: string): Finding[] {
  return [...html.matchAll(DIRECTIVE)].map((m) => ({
    file,
    ...lineAndColumn(html, m.index),
    rule: 'G-HTML',
    message: 'holds an html-validate directive, which would switch checks off. G-HTML allows none.',
  }));
}

/** The page with its directives replaced by spaces, so line and column numbers stay the same. */
const withoutDirectives = (html: string) =>
  html.replace(DIRECTIVE, (m) => m.replace(/[^\n]/g, ' '));

async function validate(root: string): Promise<{ pages: number; findings: Finding[] }> {
  const config = JSON.parse(readFileSync(join(root, HTML_CONFIG), 'utf8')) as ConfigData;
  const validator = new HtmlValidate(new StaticConfigLoader(config));
  const findings: Finding[] = [];
  const routes = pageRoutes(join(root, 'dist'));
  for (const route of routes) {
    const file = `dist/${route.file}`;
    const html = readFileSync(join(root, file), 'utf8');
    findings.push(...directiveFindings(file, html));
    const report = await validator.validateString(withoutDirectives(html), file);
    for (const message of report.results.flatMap((r) => r.messages)) {
      const { line, column, ruleId: rule } = message;
      findings.push({ file, line, column, rule, message: message.message });
    }
  }
  return { pages: routes.length, findings };
}

export interface HtmlIo {
  root: string;
  resultFile: string | undefined;
  write: (text: string) => void;
}

/** Runs G-HTML. Returns the exit code: 0 pass, 1 fail. */
export async function htmlGate(io: HtmlIo): Promise<number> {
  let pages = 0;
  let findings: Finding[] = [];
  const problems: string[] = [];
  try {
    ({ pages, findings } = await validate(io.root));
  } catch (err) {
    problems.push(err instanceof Error ? err.message : String(err));
  }
  problems.push(...findings.map((f) => `${f.file}:${f.line}:${f.column} ${f.rule}: ${f.message}`));
  const value = `${pages} page(s), ${findings.length} problems`;
  io.write(
    `\nhtml: ${problems.length === 0 ? 'PASS' : 'FAIL'}. ${value}.\n${problems.map((p) => `  - ${p}\n`).join('')}`,
  );
  if (io.resultFile) {
    const metrics = { pages, problems: findings.length };
    writeFileSync(io.resultFile, JSON.stringify({ value, metrics, findings, problems }, null, 2));
  }
  return problems.length === 0 ? 0 : 1;
}

// Not import.meta.main: Node versions without it would skip the gate and exit 0, a silent pass.
const entry = process.argv[1];
if (entry && realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await htmlGate({
    root: process.cwd(),
    resultFile: process.env.GATE_RESULT,
    write: (text) => process.stdout.write(text),
  });
}
