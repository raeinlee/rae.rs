// How /verify/ shows a report (R-CRY-12): the verdict first, then why, then every step with its
// input and output, then the block to keep. Every sentence comes from site.yml.

import type { Checkpoint } from '../chain/verify.ts';
import type { Line, Report, StepShown } from './check.ts';
import type { VerifyCopy } from './copy.ts';

/** An element to make. Its text is always set as text, never read as markup. */
export interface Element {
  tag: string;
  class?: string;
  text?: string;
  children?: Element[];
}

export function reportView(report: Report, copy: VerifyCopy): Element[] {
  const { mode, verdict, reason, steps, keep } = report;
  const sentence = verdict === 'accepted' ? copy.accepted[mode] : copy[verdict];
  return [
    { tag: 'p', class: `verdict ${verdict}`, text: sentence },
    ...(reason ? [{ tag: 'p', class: 'reason', text: copy.reasons[reason] }] : []),
    { tag: 'ol', children: steps.map((step) => stepView(step, copy)) },
    ...(keep ? keepView(keep, copy) : []),
  ];
}

const stepView = ({ name, passed, input, output }: StepShown, copy: VerifyCopy): Element => ({
  tag: 'li',
  children: [
    { tag: 'p', class: 'step', text: copy.steps[name] },
    { tag: 'p', class: passed ? 'passed' : 'failed', text: passed ? copy.passed : copy.failed },
    ...side(copy.input, input),
    ...side(copy.output, output),
  ],
});

/** A step's input or output, when it has any. */
const side = (label: string, lines: readonly Line[]): Element[] =>
  lines.length === 0 ? [] : [{ tag: 'p', class: 'side', text: label }, values(lines)];

const values = (lines: readonly Line[]): Element => ({
  tag: 'dl',
  children: lines.flatMap(([name, value]) => [
    { tag: 'dt', text: name },
    { tag: 'dd', text: value },
  ]),
});

const keepView = ({ height, hash }: Checkpoint, copy: VerifyCopy): Element[] => [
  { tag: 'p', class: 'keep', text: copy.keep },
  values([
    ['height', String(height)],
    ['hash', hash],
  ]),
];

/** The checkpoint a visitor typed, or undefined when it isn't a height and a block hash. */
export function readCheckpoint(height: string, hash: string): Checkpoint | undefined {
  const [h, digits] = [height.trim(), hash.trim()];
  if (!/^[0-9]+$/.test(h) || !Number.isSafeInteger(Number(h))) return undefined;
  return /^[0-9a-f]{64}$/.test(digits) ? { height: Number(h), hash: digits } : undefined;
}
