// The words of /verify/ (R-CRY-12, §2.3), which site.yml holds under `verify`. Names of values,
// such as `root` or `proof`, are the protocol's and are written by code.

import type { Mode, Reason, StepName } from './check.ts';

export interface VerifyCopy {
  title: string;
  heading: string;
  intro: string;
  document: { heading: string; intro: string; file: string; text: string; check: string };
  website: { heading: string; intro: string; check: string };
  checkpoint: { heading: string; intro: string; height: string; hash: string; check: string };
  /** While a check runs. */
  working: string;
  /** The verdicts. What was accepted depends on the mode. */
  accepted: Record<Mode, string>;
  rejected: string;
  unchecked: string;
  /** Before the block to keep as a checkpoint. */
  keep: string;
  steps: Record<StepName, string>;
  passed: string;
  failed: string;
  input: string;
  output: string;
  /** Why a check was rejected, or could not be made. */
  reasons: Record<Reason, string>;
  /** Without JavaScript: the prose around each command. */
  commands: { intro: string; document: string; proof: string; chain: string };
}

const under = (group: string, names: readonly string[]) => names.map((name) => `${group}.${name}`);

const MODES: Mode[] = ['document', 'website', 'checkpoint'];
const STEPS: StepName[] = ['document', 'chain', 'proof', 'manifest', 'documents', 'checkpoint'];
const REASONS: Reason[] = [
  'format',
  'height',
  'work',
  'signature',
  'genesis',
  'key',
  'pin',
  'prev',
  'time',
  'no-content',
  'tip',
  'paths',
  'root',
  'proof',
  'document',
  'checkpoint',
  'unlisted',
  'load',
  'input',
];

/** Every string above, as dotted paths in site.yml. */
export const VERIFY_STRINGS: string[] = under('verify', [
  ...['title', 'heading', 'intro', 'working', 'rejected', 'unchecked', 'keep'],
  ...['passed', 'failed', 'input', 'output'],
  ...under('document', ['heading', 'intro', 'file', 'text', 'check']),
  ...under('website', ['heading', 'intro', 'check']),
  ...under('checkpoint', ['heading', 'intro', 'height', 'hash', 'check']),
  ...under('accepted', MODES),
  ...under('steps', STEPS),
  ...under('reasons', REASONS),
  ...under('commands', ['intro', 'document', 'proof', 'chain']),
]);
